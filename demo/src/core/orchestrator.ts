/**
 * Central orchestrator: understand → classify → extract → plan → find gaps → run skills → calculate → check risk → approve → respond.
 * It decides WHAT to run. Skills and the calculation engine decide the numbers.
 */
import { Decimal, fmt, fmtCompact, pct, type Currency } from "./money";
import { ORGANIZATION, ACCOUNTS, SIMULATED, type Role } from "./fixtures";
import { AuditLog } from "./audit";
import { adapterFor, type SubmissionResult } from "./adapters";
import { detectIntent, extractPayment, extractLoans, extractFx, missingPaymentFields, type Intent } from "./extract";
import { formatIban } from "./iban";
import type { Finding, PaymentRequest, SkillContext, SkillResult } from "./types";
import { createRegistry, type SkillRegistry } from "../skills";
import type { PaymentPlan } from "../skills/payments";
import type { FxOutput } from "../skills/fx";
import type { LoanComparison } from "../skills/loans";
import { midRate } from "../skills/fx";

export type StepStatus = "done" | "skipped" | "waiting" | "blocked";
export interface TraceStep { n: number; label: string; status: StepStatus; detail: string }

export type Section =
  | { type: "kv"; title: string; rows: { k: string; v: string; tag?: "stated" | "lookup" | "assumed" }[] }
  | { type: "table"; title: string; head: string[]; rows: string[][]; highlight?: number; note?: string }
  | { type: "findings"; title: string; items: Finding[] }
  | { type: "skills"; title: string; items: { id: string; name: string; status: "ran" | "skipped" }[] }
  | { type: "approval"; operationId: string }
  | { type: "list"; title: string; items: string[] };

export interface AgentResponse {
  id: string;
  intent: Intent;
  summary: string;
  trace: TraceStep[];
  sections: Section[];
  questions: string[];
  nextSteps: string[];
  assumptions: string[];
  operationId?: string;
}

export interface Approval { role: Role; name: string; at: string }
export interface Operation {
  id: string;
  createdAt: string;
  title: string;
  request: PaymentRequest;
  plan: PaymentPlan;
  fx?: FxOutput;
  initiator: { name: string; role: Role };
  requiredRoles: Role[];
  approvals: Approval[];
  status: "awaiting_approval" | "approved" | "submitted" | "file_ready" | "blocked";
  blockers: string[];
  file?: { xml: string; filename: string; version: string };
  submission?: SubmissionResult;
}

const STEPS = ["Understand", "Classify", "Extract", "Plan", "Find gaps", "Run skills", "Calculate", "Check risk", "Approve", "Respond"];
const uid = (p: string) => `${p}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export class Orchestrator {
  readonly registry: SkillRegistry = createRegistry();
  readonly audit: AuditLog;
  readonly operations = new Map<string, Operation>();
  private pending?: PaymentRequest;

  constructor(audit = new AuditLog(), private now: () => Date = () => new Date()) {
    this.audit = audit;
  }

  private ctx(actor: { name: string; role: Role }): SkillContext {
    return { orgId: ORGANIZATION.id, actor, simulated: SIMULATED, audit: (type, data) => this.audit.append(type, `${actor.name} (${actor.role})`, data) };
  }

  handle(text: string, actor: { name: string; role: Role }): AgentResponse {
    const ctx = this.ctx(actor);
    ctx.audit("request.received", { text });
    const trace: TraceStep[] = STEPS.map((label, i) => ({ n: i + 1, label, status: "skipped", detail: "" }));
    const step = (n: number, status: StepStatus, detail: string) => Object.assign(trace[n - 1], { status, detail });

    // A reply to an open clarifying question continues the pending payment.
    let intent = detectIntent(text);
    if (this.pending && (intent === "help" || intent === "payment")) intent = "payment";
    step(1, "done", `“${text.length > 90 ? text.slice(0, 87) + "…" : text}”`);
    step(2, "done", { payment: "Payments", loan_comparison: "Loans & financing", fx: "FX", help: "General" }[intent]);

    let res: AgentResponse;
    if (intent === "payment") res = this.payment(text, ctx, trace, step);
    else if (intent === "loan_comparison") res = this.loans(text, ctx, trace, step);
    else if (intent === "fx") res = this.fx(text, ctx, trace, step);
    else res = this.help(trace, step);
    ctx.audit("response.sent", { intent: res.intent, summary: res.summary });
    return res;
  }

  /* ---------------- Payments ---------------- */
  private payment(text: string, ctx: SkillContext, trace: TraceStep[], step: (n: number, s: StepStatus, d: string) => void): AgentResponse {
    const ex = extractPayment(text, this.pending, this.now());
    const r = ex.value;
    step(3, "done", `${Object.keys(ex.sources).length} field(s) extracted`);
    step(4, "done", "payment.plan → fx.analyze? → compliance.screen → docs.check → approval.route");

    const missing = missingPaymentFields(r);
    const extractedSection: Section = {
      type: "kv",
      title: "What I understood",
      rows: [
        r.amount && r.currency ? { k: "Amount", v: fmt({ amount: r.amount, currency: r.currency }), tag: ex.sources.amount } : null,
        r.beneficiaryName ? { k: "Beneficiary", v: r.beneficiaryName, tag: ex.sources.beneficiaryName } : null,
        r.beneficiaryCountry ? { k: "Country", v: r.beneficiaryCountry, tag: ex.sources.beneficiaryCountry } : null,
        r.beneficiaryIban ? { k: "IBAN", v: formatIban(r.beneficiaryIban), tag: ex.sources.beneficiaryIban } : null,
        r.beneficiaryBic ? { k: "BIC", v: r.beneficiaryBic, tag: ex.sources.beneficiaryBic } : null,
        r.reference ? { k: "Reference", v: r.reference, tag: ex.sources.reference } : null,
        r.executionDate ? { k: "Execution date", v: r.executionDate, tag: ex.sources.executionDate } : null,
        r.purpose ? { k: "Purpose", v: r.purpose, tag: ex.sources.purpose } : null,
      ].filter(Boolean) as any,
    };

    if (missing.length) {
      this.pending = r;
      step(5, "waiting", `Missing: ${missing.map((m) => m.field).join(", ")}`);
      ctx.audit("clarification.requested", { missing: missing.map((m) => m.field) });
      return {
        id: uid("R"), intent: "payment", trace,
        summary: "I need a few details before I can plan this payment.",
        sections: [extractedSection],
        questions: missing.map((m) => m.question),
        nextSteps: ["Reply with the missing details; I'll keep what you already gave me."],
        assumptions: ex.notes,
      };
    }
    this.pending = undefined;
    step(5, "done", "No missing fields");

    const req = r as Required<Pick<PaymentRequest, "amount" | "currency" | "beneficiaryCountry" | "executionDate">> & PaymentRequest;
    const plan = this.registry.run<typeof req, PaymentPlan>("payment.plan", req, ctx);
    const ran = ["payment.plan"];
    let fx: SkillResult<FxOutput> | undefined;
    if (plan.output.fundingGap.gt(0)) {
      fx = this.registry.run<any, FxOutput>("fx.analyze", { targetAmount: plan.output.fundingGap, targetCurrency: req.currency, excludeAccountId: plan.output.debitAccount.id }, ctx);
      ran.push("fx.analyze");
    }
    const screen = this.registry.run<any, any>("compliance.screen", { name: req.beneficiaryName, country: req.beneficiaryCountry }, ctx);
    const docs = this.registry.run<any, any>("docs.check", { request: req, eurEquivalent: plan.output.eurEquivalent, crossBorder: plan.output.crossBorder }, ctx);
    const appr = this.registry.run<any, { roles: Role[]; rule: string }>("approval.route", { eurEquivalent: plan.output.eurEquivalent, initiator: ctx.actor.name }, ctx);
    ran.push("compliance.screen", "docs.check", "approval.route");
    step(6, "done", `${ran.length} skills: ${ran.join(", ")}`);
    step(7, "done", `EUR equivalent ${fmtCompact({ amount: plan.output.eurEquivalent, currency: "EUR" })}; ${plan.output.splits.length} instruction(s)`);

    const findings = [...plan.findings, ...(fx?.findings ?? []), ...screen.findings, ...docs.findings, ...appr.findings];
    const blockers = findings.filter((f) => f.level === "blocker").map((f) => f.message);
    step(8, blockers.length ? "blocked" : "done", blockers.length ? `${blockers.length} blocker(s)` : `Screening ${screen.output.status}`);

    const op: Operation = {
      id: uid("OP"),
      createdAt: this.now().toISOString(),
      title: `${fmtCompact({ amount: req.amount, currency: req.currency })} → ${req.beneficiaryName}`,
      request: req,
      plan: plan.output,
      fx: fx?.output,
      initiator: ctx.actor,
      requiredRoles: appr.output.roles,
      approvals: [],
      status: blockers.length ? "blocked" : "awaiting_approval",
      blockers,
    };
    this.operations.set(op.id, op);
    ctx.audit("operation.created", { operationId: op.id, status: op.status, amount: req.amount.toFixed(2), currency: req.currency, beneficiary: req.beneficiaryName });
    step(9, blockers.length ? "blocked" : "waiting", blockers.length ? "Cannot proceed until blockers are resolved" : `Waiting for ${appr.output.roles.join(" → ")}`);
    step(10, "done", "Plan, risks and approval chain returned");

    const p = plan.output;
    const sections: Section[] = [
      extractedSection,
      {
        type: "kv",
        title: "Execution plan",
        rows: [
          { k: "Debit account", v: `${p.debitAccount.name} · ${formatIban(p.debitAccount.iban)}` },
          { k: "Bank", v: `${p.institution.name} · ${p.institution.adapter === "mock-api" ? "API (simulated)" : "File upload (ISO 20022)"}` },
          { k: "Available balance", v: fmt({ amount: p.debitAccount.balance, currency: p.debitAccount.currency }) },
          { k: "EUR equivalent", v: fmt({ amount: p.eurEquivalent, currency: "EUR" }) },
          { k: "Instructions", v: p.splits.map((s) => fmt({ amount: s, currency: req.currency })).join(" + ") },
          { k: "Cross-border", v: p.crossBorder ? "Yes" : "No" },
          { k: "File format", v: p.institution.painVersion },
        ],
      },
    ];
    if (fx?.output.fundingAccount) {
      const f = fx.output;
      sections.push({
        type: "table",
        title: `Funding the ${fmt({ amount: p.fundingGap, currency: req.currency })} gap`,
        head: ["Source account", "Needed", "Spread cost", "Balance", "Covers gap"],
        rows: f.alternatives.map((a) => [
          a.account.name,
          fmt({ amount: a.sourceAmount, currency: a.account.currency }),
          fmt({ amount: a.spreadCost, currency: a.account.currency }),
          fmt({ amount: a.account.balance, currency: a.account.currency }),
          a.sufficient ? "Yes" : "No",
        ]),
        highlight: 0,
        note: `Simulated mid ${f.quote ? `${f.quote.from}/${f.quote.to} ${f.quote.mid.toDecimalPlaces(4).toString()}` : ""}, spread 35 bp.`,
      });
    }
    sections.push({
      type: "table",
      title: "Compliance & documents",
      head: ["Check", "Status", "Detail"],
      rows: [
        ["Watchlist screening", screen.output.status.toUpperCase(), screen.output.matches.length ? `Match: ${screen.output.matches[0].name}` : "No matches (simulated list)"],
        ["Jurisdiction", screen.output.jurisdiction, req.beneficiaryCountry!],
        ...docs.output.items.map((i: any) => [i.doc, i.status, i.why]),
      ],
    });
    sections.push({ type: "findings", title: "Risks & constraints", items: findings.filter((f) => f.level !== "info" || /cut-off|approval/i.test(f.message)) });
    sections.push({ type: "skills", title: "Skills used", items: this.registry.list().map((s) => ({ id: s.id, name: s.name, status: ran.includes(s.id) ? "ran" : "skipped" })) });
    sections.push({ type: "approval", operationId: op.id });

    const nextSteps = blockers.length
      ? ["Resolve the blockers above; the payment is on hold and nothing can be sent.", "Compliance can clear a false positive with documented evidence."]
      : [
          ...(fx?.output.fundingAccount ? [`Book the FX conversion from ${fx.output.fundingAccount.name} before ${p.institution.cutoffLocal} on ${p.executionDate}.`] : []),
          ...docs.output.items.filter((i: any) => i.status === "missing").map((i: any) => `Attach: ${i.doc}.`),
          `Collect approvals: ${appr.output.roles.join(" → ")}.`,
          `Then generate the ${p.institution.painVersion} file and ${p.institution.adapter === "mock-api" ? "submit via the (simulated) API" : "upload it in the bank portal"}.`,
        ];

    return {
      id: uid("R"),
      intent: "payment",
      summary: blockers.length
        ? `I planned the ${fmt({ amount: req.amount, currency: req.currency })} payment to ${req.beneficiaryName}, but it is blocked: ${blockers[0]}`
        : `Plan ready: ${fmt({ amount: req.amount, currency: req.currency })} to ${req.beneficiaryName} from ${p.debitAccount.name}${p.splits.length > 1 ? ` in ${p.splits.length} instructions` : ""}${fx?.output.fundingAccount ? `, with an FX top-up from ${fx.output.fundingAccount.name}` : ""}. It needs ${appr.output.roles.length} approval(s) before anything is sent.`,
      trace,
      sections,
      questions: [],
      nextSteps,
      assumptions: [...ex.notes, ...plan.assumptions, ...(fx?.assumptions ?? []), ...screen.assumptions, ...docs.assumptions],
      operationId: op.id,
    };
  }

  /* ---------------- Approvals & execution ---------------- */
  approve(operationId: string, actor: { name: string; role: Role }): Operation {
    const op = this.mustOp(operationId);
    if (op.status !== "awaiting_approval") throw new Error(`Operation is ${op.status}`);
    if (actor.role === "Initiator" || actor.role === op.initiator.role) throw new Error("Dual control: the initiator cannot approve.");
    if (!op.requiredRoles.includes(actor.role)) throw new Error(`${actor.role} is not in the approval chain.`);
    if (op.approvals.some((a) => a.role === actor.role)) throw new Error(`${actor.role} already approved.`);
    const nextRole = op.requiredRoles.find((r) => !op.approvals.some((a) => a.role === r));
    if (nextRole !== actor.role) throw new Error(`Waiting for ${nextRole} first.`);
    op.approvals.push({ role: actor.role, name: actor.name, at: this.now().toISOString() });
    if (op.approvals.length === op.requiredRoles.length) op.status = "approved";
    this.audit.append("operation.approved", `${actor.name} (${actor.role})`, { operationId, approvals: op.approvals.length, of: op.requiredRoles.length });
    return op;
  }

  generateFile(operationId: string, actor: { name: string; role: Role }): Operation {
    const op = this.mustOp(operationId);
    if (op.status !== "approved" && op.status !== "file_ready" && op.status !== "submitted") throw new Error("All approvals are required before the payment file can be generated.");
    const res = this.registry.run<any, { xml: string; filename: string; version: string }>("payment.file", { request: op.request, plan: op.plan, operationId: op.id }, this.ctx(actor));
    op.file = res.output;
    return op;
  }

  submit(operationId: string, actor: { name: string; role: Role }): Operation {
    const op = this.mustOp(operationId);
    if (!op.file) this.generateFile(operationId, actor);
    const adapter = adapterFor(op.plan.institution.id);
    const result = adapter.submit(op.file!.xml, { operationId: op.id, approvedBy: op.approvals, requiredRoles: op.requiredRoles });
    op.submission = result;
    op.status = result.status === "FILE_READY" ? "file_ready" : "submitted";
    this.audit.append("operation.submitted", `${actor.name} (${actor.role})`, { operationId, adapter: adapter.mode, result: result.status, reference: result.reference ?? null });
    return op;
  }

  private mustOp(id: string): Operation {
    const op = this.operations.get(id);
    if (!op) throw new Error("Unknown operation");
    return op;
  }

  /* ---------------- Loans ---------------- */
  private loans(text: string, ctx: SkillContext, trace: TraceStep[], step: (n: number, s: StepStatus, d: string) => void): AgentResponse {
    const ex = extractLoans(text);
    const r = ex.value;
    step(3, "done", `${fmtCompact({ amount: r.principal, currency: r.currency })}, ${r.months} months, ${r.offers.length} offers`);
    step(4, "done", "loan.compare");
    step(5, ex.notes.length ? "done" : "done", ex.notes.length ? "Defaults applied (see assumptions)" : "No missing fields");
    const res = this.registry.run<typeof r, LoanComparison>("loan.compare", r, ctx);
    step(6, "done", "1 skill: loan.compare");
    step(7, "done", `${r.offers.length} amortization schedules, IRR-based effective rates`);
    step(8, "done", `${res.findings.filter((f) => f.level === "warning").length} obligation(s) flagged`);
    step(9, "skipped", "Analysis only, no transaction");
    step(10, "done", "Comparison returned");
    const c = res.output;
    const m = (d: Decimal) => fmt({ amount: d, currency: r.currency as Currency }, 0);
    const best = c.rows[0];
    const preview = [...best.result.schedule.slice(0, 3), best.result.schedule[best.result.schedule.length - 1]];
    return {
      id: uid("R"),
      intent: "loan_comparison",
      summary: `${c.cheapest} is the cheapest option at an effective ${pct(best.result.effectiveAnnualRate)} per year. It saves ${m(c.savingVsWorst)} in total cost against the most expensive offer.`,
      trace,
      sections: [
        {
          type: "table",
          title: `${m(r.principal)} over ${r.months} months`,
          head: ["Lender", "Headline rate", "Upfront fee", "Monthly payment", "Total interest", "Total fees", "Total cost", "Effective rate"],
          rows: c.rows.map((x) => [
            x.lender, pct(x.annualRate), pct(x.feePct), m(x.result.monthlyPayment), m(x.result.totalInterest), m(x.result.totalFees), m(x.result.totalCost), pct(x.result.effectiveAnnualRate),
          ]),
          highlight: 0,
          note: "Ranked by effective annual rate (fees included).",
        },
        { type: "findings", title: "What to watch", items: res.findings },
        {
          type: "table",
          title: `Repayment schedule — ${best.lender} (excerpt)`,
          head: ["Month", "Payment", "Interest", "Principal", "Balance"],
          rows: preview.map((s) => [String(s.period), m(s.payment), m(s.interest), m(s.principal), m(s.balance)]),
        },
        { type: "skills", title: "Skills used", items: this.registry.list().map((s) => ({ id: s.id, name: s.name, status: s.id === "loan.compare" ? "ran" : "skipped" })) },
      ],
      questions: [],
      nextSteps: [
        `Ask ${c.cheapest} to confirm the fee and covenant terms in writing.`,
        "Check early-repayment terms if refinancing within the term is likely.",
        "Paste your own offers (e.g. “Bank X 5.1% fee 0.5%; Bank Y 4.9% fee 1%”) to compare them instead.",
      ],
      assumptions: [...ex.notes, ...res.assumptions],
    };
  }

  /* ---------------- FX ---------------- */
  private fx(text: string, _ctx: SkillContext, trace: TraceStep[], step: (n: number, s: StepStatus, d: string) => void): AgentResponse {
    const ex = extractFx(text);
    const { amount, from, to } = ex.value;
    step(3, "done", "Amount and currencies");
    if (!amount || !from || !to) {
      step(5, "waiting", "Amount, source or target currency missing");
      return { id: uid("R"), intent: "fx", summary: "Tell me the amount and both currencies, e.g. “convert $1.2M to EUR”.", trace, sections: [], questions: ["Which amount and currencies?"], nextSteps: [], assumptions: [] };
    }
    step(4, "done", "fx calculation");
    step(5, "done", "No missing fields");
    const mid = midRate(from, to);
    const atMid = amount.mul(mid);
    const allIn = atMid.mul(new Decimal("0.9965"));
    step(6, "done", "Calculation engine");
    step(7, "done", "Mid and all-in conversion");
    step(8, "done", "No transaction risk");
    step(10, "done", "Quote returned");
    return {
      id: uid("R"),
      intent: "fx",
      summary: `${fmt({ amount, currency: from })} is about ${fmt({ amount: allIn, currency: to })} after a 35 bp spread (simulated rates).`,
      trace,
      sections: [{
        type: "kv", title: "Conversion",
        rows: [
          { k: "Mid rate", v: `1 ${from} = ${mid.toDecimalPlaces(6).toString()} ${to}` },
          { k: "At mid", v: fmt({ amount: atMid, currency: to }) },
          { k: "All-in (35 bp)", v: fmt({ amount: allIn, currency: to }) },
          { k: "Spread cost", v: fmt({ amount: atMid.minus(allIn), currency: to }) },
        ],
      }],
      questions: [],
      nextSteps: ["Ask me to pay a supplier and I'll work out whether you need this conversion."],
      assumptions: ["FX rates are simulated fixtures, not market data."],
    };
  }

  /* ---------------- Help ---------------- */
  private help(trace: TraceStep[], step: (n: number, s: StepStatus, d: string) => void): AgentResponse {
    step(10, "done", "Capabilities listed");
    return {
      id: uid("R"),
      intent: "help",
      summary: "Describe a financial operation in plain language. I'll extract the details, run the right skills, show the risks, and route anything sensitive for approval.",
      trace,
      sections: [
        { type: "skills", title: "Available skills", items: this.registry.list().map((s) => ({ id: s.id, name: s.name, status: "skipped" })) },
        {
          type: "table", title: "Accounts (simulated)", head: ["Account", "Bank", "IBAN", "Balance"],
          rows: ACCOUNTS.map((a) => [a.name, a.institutionId, formatIban(a.iban), fmt({ amount: a.balance, currency: a.currency })]),
        },
      ],
      questions: [],
      nextSteps: [],
      assumptions: [],
    };
  }
}
