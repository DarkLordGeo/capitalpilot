import { Decimal, round2, fmt, type Currency } from "../core/money";
import { ACCOUNTS, INSTITUTIONS, ORGANIZATION, APPROVAL_POLICY, WATCHLIST, JURISDICTION_TIER, type Account, type InstitutionProfile } from "../core/fixtures";
import { splitByLimit } from "../core/calc";
import { buildPain001 } from "../core/pain001";
import { isValidIban, isValidBic } from "../core/iban";
import type { Skill, Finding, PaymentRequest } from "../core/types";
import { midRate, toEur } from "./fx";

const ALL = ["Initiator", "Finance Manager", "Treasurer", "CFO"] as const;

/* ---------------- Payment planning ---------------- */
export interface PaymentPlan {
  debitAccount: Account;
  institution: InstitutionProfile;
  fundingGap: Decimal; // in payment currency
  splits: Decimal[];
  eurEquivalent: Decimal;
  executionDate: string;
  crossBorder: boolean;
}

export const paymentPlanning: Skill<Required<Pick<PaymentRequest, "amount" | "currency" | "beneficiaryCountry" | "executionDate">> & PaymentRequest, PaymentPlan> = {
  id: "payment.plan",
  name: "Payment Planning",
  domain: "payments",
  description: "Chooses the debit account, checks balance, bank limits and cut-off, and splits the payment if needed.",
  permissions: [...ALL],
  validate: (r) => [...(r.amount?.gt(0) ? [] : ["amount must be positive"]), ...(r.currency ? [] : ["currency required"])],
  run(r) {
    const findings: Finding[] = [];
    const assumptions: string[] = [];
    const ccy = r.currency as Currency;
    const debitAccount =
      ACCOUNTS.find((a) => a.id === r.debitAccountId) ??
      ACCOUNTS.find((a) => a.currency === ccy) ??
      ACCOUNTS[0];
    if (!r.debitAccountId) assumptions.push(`Debit account not specified: using ${debitAccount.name} (${debitAccount.currency}).`);
    const institution = INSTITUTIONS.find((i) => i.id === debitAccount.institutionId)!;

    if (!institution.currencies.includes(ccy)) findings.push({ level: "blocker", message: `${institution.name} cannot send ${ccy}.` });

    const available = debitAccount.currency === ccy ? debitAccount.balance : new Decimal(0);
    const fundingGap = Decimal.max(0, r.amount.minus(available));
    if (fundingGap.gt(0))
      findings.push({ level: "warning", message: `Balance in ${debitAccount.name} covers ${fmt({ amount: available, currency: ccy })}; a gap of ${fmt({ amount: fundingGap, currency: ccy })} needs funding.` });

    const perTx = round2(institution.perTxLimit.amount.mul(midRate(institution.perTxLimit.currency, ccy)));
    const splits = splitByLimit(r.amount, perTx);
    if (splits.length > 1)
      findings.push({ level: "warning", message: `${institution.name} per-transaction limit is ${fmt({ amount: perTx, currency: ccy })}: payment split into ${splits.length} instructions.` });

    const daily = institution.dailyLimit.amount.mul(midRate(institution.dailyLimit.currency, ccy));
    if (r.amount.gt(daily)) findings.push({ level: "blocker", message: `Exceeds ${institution.name} daily limit (${fmt({ amount: daily, currency: ccy })}). Schedule across days.` });

    findings.push({ level: "info", message: `Cut-off at ${institution.name}: ${institution.cutoffLocal} (${institution.timezone}).` });

    const crossBorder = r.beneficiaryCountry !== institution.country;
    return {
      output: { debitAccount, institution, fundingGap, splits, eurEquivalent: toEur(r.amount, ccy), executionDate: r.executionDate, crossBorder },
      findings,
      assumptions,
    };
  },
};

/* ---------------- Compliance screening (simulated) ---------------- */
export interface ScreeningResult {
  status: "clear" | "review" | "blocked";
  matches: { name: string; list: string; score: number }[];
  jurisdiction: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(gmbh|llc|ltd|fze|srl|s r l|uab|a s|inc|sa)\b/g, "").split(/\s+/).filter(Boolean);
function similarity(a: string, b: string): number {
  const A = new Set(norm(a));
  const B = new Set(norm(b));
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / Math.max(1, Math.min(A.size, B.size));
}

export const complianceScreening: Skill<{ name: string; country: string }, ScreeningResult> = {
  id: "compliance.screen",
  name: "Compliance Screening",
  domain: "risk",
  description: "Screens the counterparty against a watchlist and rates jurisdiction risk. Simulated provider.",
  permissions: [...ALL],
  validate: (i) => (i.name ? [] : ["name required"]),
  run(i) {
    const matches = WATCHLIST.map((w) => ({ name: w.name, list: w.list, score: similarity(i.name, w.name) })).filter((m) => m.score >= 0.6);
    const tier = JURISDICTION_TIER[i.country] ?? "enhanced";
    const findings: Finding[] = [];
    let status: ScreeningResult["status"] = "clear";
    if (matches.length) {
      status = "blocked";
      findings.push({ level: "blocker", message: `Potential match on ${matches[0].list}: "${matches[0].name}". Payment held for compliance review.` });
    }
    if (tier === "prohibited") {
      status = "blocked";
      findings.push({ level: "blocker", message: `Jurisdiction ${i.country} is prohibited under the demo policy.` });
    } else if (tier === "enhanced" && status === "clear") {
      status = "review";
      findings.push({ level: "warning", message: `Jurisdiction ${i.country} requires enhanced due diligence under the demo policy.` });
    }
    if (status === "clear") findings.push({ level: "info", message: "No watchlist matches; standard-risk jurisdiction." });
    return {
      output: { status, matches, jurisdiction: tier },
      findings,
      assumptions: ["Screening uses a simulated list and demo policy. A real deployment calls a licensed screening provider."],
    };
  },
};

/* ---------------- Document requirements ---------------- */
export interface DocCheck {
  items: { doc: string; status: "provided" | "missing" | "not required"; why: string }[];
}

export const documentIntelligence: Skill<{ request: PaymentRequest; eurEquivalent: Decimal; crossBorder: boolean }, DocCheck> = {
  id: "docs.check",
  name: "Document Intelligence",
  domain: "documents",
  description: "Determines which supporting documents the operation needs and which are missing.",
  permissions: [...ALL],
  validate: () => [],
  run({ request, eurEquivalent, crossBorder }) {
    const big = eurEquivalent.gte(1_000_000);
    const items: DocCheck["items"] = [
      { doc: "Commercial invoice", status: request.reference ? "provided" : "missing", why: request.reference ? `Reference ${request.reference}` : "Needed to match the payment to an obligation" },
      { doc: "Underlying contract / PO", status: big ? "missing" : "not required", why: big ? "Demo policy: required at or above €1M" : "Below €1M threshold" },
      { doc: "Payment purpose statement", status: crossBorder ? (request.purpose ? "provided" : "missing") : "not required", why: crossBorder ? "Cross-border transfer" : "Domestic transfer" },
      { doc: "Beneficiary bank details verified", status: request.beneficiaryIban && isValidIban(request.beneficiaryIban) && request.beneficiaryBic && isValidBic(request.beneficiaryBic) ? "provided" : "missing", why: "IBAN checksum + BIC format" },
    ];
    const missing = items.filter((x) => x.status === "missing");
    return {
      output: { items },
      findings: missing.map((m) => ({ level: m.doc.startsWith("Beneficiary") ? ("blocker" as const) : ("warning" as const), message: `Missing: ${m.doc}` })),
      assumptions: ["Document thresholds follow the demo policy, not a regulator's rule."],
    };
  },
};

/* ---------------- Approval routing ---------------- */
export const approvalWorkflow: Skill<{ eurEquivalent: Decimal; initiator: string }, { roles: string[]; rule: string }> = {
  id: "approval.route",
  name: "Approval Workflow",
  domain: "workflow",
  description: "Determines the approval chain from the organization's policy. Enforces dual control.",
  permissions: [...ALL],
  validate: () => [],
  run({ eurEquivalent, initiator }) {
    const tier = APPROVAL_POLICY.find((p) => eurEquivalent.lte(p.upToEur))!;
    const rule = Number.isFinite(tier.upToEur.toNumber()) ? `≤ €${tier.upToEur.toNumber().toLocaleString("en-US")}` : "> €1,000,000";
    return {
      output: { roles: [...tier.roles], rule },
      findings: [{ level: "info", message: `${tier.roles.length} approval(s) required (${rule}). The initiator (${initiator}) cannot approve their own payment.` }],
      assumptions: [],
    };
  },
};

/* ---------------- Payment file generation ---------------- */
export interface PaymentFileInput {
  request: PaymentRequest;
  plan: PaymentPlan;
  operationId: string;
}

export const paymentFileGeneration: Skill<PaymentFileInput, { xml: string; version: string; filename: string }> = {
  id: "payment.file",
  name: "Payment File Generation",
  domain: "payments",
  description: "Builds an ISO 20022 pain.001 file in the version the debit bank expects.",
  permissions: ["Finance Manager", "Treasurer", "CFO"],
  validate: ({ request }) => [
    ...(request.beneficiaryIban && isValidIban(request.beneficiaryIban) ? [] : ["valid beneficiary IBAN required"]),
    ...(request.beneficiaryBic && isValidBic(request.beneficiaryBic) ? [] : ["valid beneficiary BIC required"]),
  ],
  run({ request, plan, operationId }) {
    const version = plan.institution.painVersion;
    const xml = buildPain001({
      version,
      messageId: operationId,
      createdAt: new Date().toISOString().slice(0, 19),
      initiatingParty: ORGANIZATION.name,
      debtorName: ORGANIZATION.name,
      debtorCountry: ORGANIZATION.country,
      debtorIban: plan.debitAccount.iban,
      debtorBic: plan.institution.bic,
      executionDate: plan.executionDate,
      transactions: plan.splits.map((amt, k) => ({
        endToEndId: `${operationId}-${k + 1}`,
        amount: amt,
        currency: request.currency!,
        creditorName: request.beneficiaryName!,
        creditorIban: request.beneficiaryIban!,
        creditorBic: request.beneficiaryBic!,
        creditorCountry: request.beneficiaryCountry!,
        remittance: [request.reference, request.purpose].filter(Boolean).join(" / ") || "Supplier payment",
      })),
    });
    return {
      output: { xml, version, filename: `${operationId}.${version}.xml` },
      findings: [{ level: "info", message: `${plan.splits.length} transaction(s), ${version} for ${plan.institution.name}.` }],
      assumptions: ["File is generated for a simulated bank and is not schema-certified by any institution."],
    };
  },
};
