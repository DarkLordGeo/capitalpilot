/**
 * Rule-based interpreter (mock AI). Turns plain language into a typed request.
 * In production this is replaced by an LLM tool-call producing the same types; the rest of the system is unchanged.
 */
import { Decimal, type Currency } from "./money";
import { COUNTERPARTIES, LOAN_OFFERS } from "./fixtures";
import type { FinancialRequest, PaymentRequest, LoanComparisonRequest, FxRequest } from "./types";

export type Intent = "payment" | "loan_comparison" | "fx" | "help";

export interface Extracted<T> {
  value: T;
  /** where each field came from: stated by user, looked up, or assumed */
  sources: Record<string, "stated" | "lookup" | "assumed">;
  notes: string[];
}

const CCY_WORDS: [RegExp, Currency][] = [
  [/^(€|eur|euros?)$/i, "EUR"],
  [/^(\$|usd|dollars?|us dollars?)$/i, "USD"],
  [/^(£|gbp|pounds?)$/i, "GBP"],
  [/^(₾|gel|lari)$/i, "GEL"],
  [/^(chf|francs?)$/i, "CHF"],
];
const toCcy = (s?: string): Currency | undefined => (s ? CCY_WORDS.find(([re]) => re.test(s.trim()))?.[1] : undefined);
const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mm: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

const AMOUNT_RE =
  /(€|\$|£|₾|\b(?:eur|usd|gbp|gel|chf)\b)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(million|thousand|billion|mn|mm|bn|m|k)?\b\s*(eur|euros?|usd|dollars?|gbp|pounds?|gel|lari|chf)?\b/gi;

export function findAmounts(text: string): { amount: Decimal; currency?: Currency; index: number }[] {
  const out: { amount: Decimal; currency?: Currency; index: number }[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const [, pre, num, mult, post] = m;
    const after = text.slice((m.index ?? 0) + m[0].length).trimStart();
    if (after.startsWith("%")) continue;
    if (!pre && !post && !mult) continue;
    let d = new Decimal(num.replace(/,/g, ""));
    if (mult) d = d.mul(MULT[mult.toLowerCase()]);
    out.push({ amount: d, currency: toCcy(pre) ?? toCcy(post), index: m.index ?? 0 });
  }
  return out;
}

const COUNTRY: Record<string, string> = {
  germany: "DE", italy: "IT", turkey: "TR", turkiye: "TR", lithuania: "LT", georgia: "GE", france: "FR", netherlands: "NL",
  "united kingdom": "GB", uk: "GB", "united states": "US", usa: "US", uae: "AE", "united arab emirates": "AE", dubai: "AE",
  iran: "IR", syria: "SY", "north korea": "KP",
};

export function detectIntent(text: string): Intent {
  const t = text.toLowerCase();
  if (/\b(loan|loans|financing|facility|borrow|refinanc\w*|credit line|offers?)\b/.test(t) && !/\b(pay|transfer|wire)\b/.test(t)) return "loan_comparison";
  if (/\b(pay|payment|transfer|send|wire|remit|settle|supplier)\b/.test(t)) return "payment";
  if (/\b(convert|exchange|fx|in (eur|usd|gel|gbp|chf))\b/.test(t)) return "fx";
  return "help";
}

function nextBusinessDay(from = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  do d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

function parseDate(text: string, now = new Date()): string | undefined {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const t = text.toLowerCase();
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (/\btoday\b/.test(t)) return base.toISOString().slice(0, 10);
  if (/\btomorrow\b/.test(t)) {
    base.setUTCDate(base.getUTCDate() + 1);
    return base.toISOString().slice(0, 10);
  }
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const i = days.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (i >= 0) {
    const diff = (i - base.getUTCDay() + 7) % 7 || 7;
    base.setUTCDate(base.getUTCDate() + diff);
    return base.toISOString().slice(0, 10);
  }
  return undefined;
}

export function extractPayment(text: string, prev?: PaymentRequest, now = new Date()): Extracted<PaymentRequest> {
  const r: PaymentRequest = { kind: "payment", ...(prev ?? {}) };
  const sources: Extracted<PaymentRequest>["sources"] = {};
  const notes: string[] = [];
  const set = <K extends keyof PaymentRequest>(k: K, v: PaymentRequest[K] | undefined, src: "stated" | "lookup" | "assumed") => {
    if (v === undefined || v === "") return;
    (r as any)[k] = v;
    sources[k as string] = src;
  };

  const amt = findAmounts(text)[0];
  if (amt) {
    set("amount", amt.amount, "stated");
    if (amt.currency) set("currency", amt.currency, "stated");
  }

  const lower = text.toLowerCase();
  const cp = COUNTERPARTIES.find((c) => [c.name.toLowerCase(), ...c.aliases].some((a) => lower.includes(a)));
  if (cp) {
    set("beneficiaryName", cp.name, "stated");
    if (!r.beneficiaryIban) set("beneficiaryIban", cp.iban, "lookup");
    if (!r.beneficiaryBic) set("beneficiaryBic", cp.bic, "lookup");
    if (!r.beneficiaryCountry) set("beneficiaryCountry", cp.country, "lookup");
  } else {
    const to = text.match(/\bto\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,5})/);
    if (to) set("beneficiaryName", to[1].replace(/[.,]$/, ""), "stated");
  }

  const iban = text.match(/\b([A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?)\b/);
  if (iban) set("beneficiaryIban", iban[1].replace(/\s+/g, ""), "stated");
  const bic = text.match(/\bBIC[:\s]+([A-Z0-9]{8}(?:[A-Z0-9]{3})?)\b/i);
  if (bic) set("beneficiaryBic", bic[1].toUpperCase(), "stated");

  const ctry = Object.keys(COUNTRY)
    .sort((a, b) => b.length - a.length)
    .find((k) => new RegExp(`\\b(in|to|from)\\s+${k}\\b`, "i").test(text));
  if (ctry) set("beneficiaryCountry", COUNTRY[ctry], "stated");

  const ref = text.match(/\b((?:INV|PO|CTR)[-_#]?\s?\d[A-Z0-9-]*)\b/i) ?? text.match(/\binvoice\s*(?:no\.?|number|#)?\s*([A-Z0-9-]*\d[A-Z0-9-]*)\b/i);
  if (ref) set("reference", ref[1].toUpperCase().replace(/\s+/g, ""), "stated");

  const date = parseDate(text, now);
  if (date) set("executionDate", date, "stated");

  const purpose = text.match(/\bpurpose[:\s]+([^.;\n]+)/i);
  if (purpose) set("purpose", purpose[1].trim(), "stated");
  else if (!r.purpose && /\b(supplier|goods|components|materials|invoice)\b/i.test(text)) set("purpose", "Payment for goods", "assumed");

  const acct = lower.match(/\b(?:from|use)\s+(?:the\s+)?(eur|usd|gel)\b/);
  if (acct) set("debitAccountId", `acc_${acct[1]}`, "stated");

  if (!r.executionDate) {
    set("executionDate", nextBusinessDay(now), "assumed");
    notes.push("No date given: next business day assumed.");
  }
  return { value: r, sources, notes };
}

export function missingPaymentFields(r: PaymentRequest): { field: keyof PaymentRequest; question: string }[] {
  const m: { field: keyof PaymentRequest; question: string }[] = [];
  if (!r.amount) m.push({ field: "amount", question: "How much should be paid?" });
  if (!r.currency) m.push({ field: "currency", question: "In which currency (EUR, USD, GEL, GBP, CHF)?" });
  if (!r.beneficiaryName) m.push({ field: "beneficiaryName", question: "Who is the beneficiary?" });
  if (r.beneficiaryName && !r.beneficiaryIban) m.push({ field: "beneficiaryIban", question: `What is ${r.beneficiaryName}'s IBAN?` });
  if (r.beneficiaryName && !r.beneficiaryBic) m.push({ field: "beneficiaryBic", question: `What is the beneficiary bank's BIC?` });
  if (r.beneficiaryName && !r.beneficiaryCountry) m.push({ field: "beneficiaryCountry", question: "Which country is the beneficiary in?" });
  return m;
}

export function extractLoans(text: string): Extracted<Required<LoanComparisonRequest>> {
  const sources: Extracted<any>["sources"] = {};
  const notes: string[] = [];
  const amt = findAmounts(text)[0];
  const principal = amt?.amount ?? new Decimal(10_000_000);
  sources.principal = amt ? "stated" : "assumed";
  const currency = amt?.currency ?? "EUR";
  sources.currency = amt?.currency ? "stated" : "assumed";
  const term = text.match(/(\d+(?:\.\d+)?)[-\s]*(years?|yrs?|y|months?|mos?)\b/i);
  const months = term ? Math.round(Number(term[1]) * (/^m/i.test(term[2]) ? 1 : 12)) : 60;
  sources.months = term ? "stated" : "assumed";

  // Offers: segments with "<Lender> ... x% ... fee y%"
  const offers: Required<LoanComparisonRequest>["offers"] = [];
  const segs = text.split(/;|\n|\bvs\.?\b|\bversus\b/i);
  for (const s of segs) {
    const pcts = [...s.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => ({ v: m[1], i: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
    if (!pcts.length) continue;
    const isFee = (p: { i: number; end: number }) =>
      /(fee|arrangement|upfront|commission)[^\d%]{0,12}$/i.test(s.slice(Math.max(0, p.i - 20), p.i)) || /^\s*(arrangement|upfront)?\s*fee/i.test(s.slice(p.end));
    const feeP = pcts.find((p, k) => k > 0 && isFee(p)) ?? pcts.find((p) => /(fee|arrangement|upfront|commission)[^\d%]{0,12}$/i.test(s.slice(Math.max(0, p.i - 20), p.i)));
    const rateP = pcts.find((p) => p !== feeP);
    if (!rateP) continue;
    const rate = [, rateP.v];
    const fee = feeP ? [, feeP.v] : null;
    const lender = s.match(/([A-Z][\w&-]*(?:\s+[A-Z][\w&-]*)*)\s*(?::|offers?|at|with|\()/)?.[1] ?? `Offer ${offers.length + 1}`;
    offers.push({
      lender: lender.trim(),
      annualRate: new Decimal(rate[1]!).div(100),
      feePct: new Decimal(fee ? fee[1]! : 0).div(100),
      monthlyFee: new Decimal(0),
    });
  }
  if (offers.length < 2) {
    offers.length = 0;
    for (const o of LOAN_OFFERS) offers.push({ lender: o.lender, annualRate: o.annualRate, feePct: o.arrangementFeePct, monthlyFee: o.monthlyFee, covenants: o.covenants });
    sources.offers = "lookup";
    notes.push("Using the three offers on file (simulated).");
  } else sources.offers = "stated";
  if (sources.principal === "assumed") notes.push("No amount given: €10M assumed.");
  if (sources.months === "assumed") notes.push("No term given: 5 years assumed.");
  return { value: { kind: "loan_comparison", principal, currency, months, offers }, sources, notes };
}

export function extractFx(text: string): Extracted<FxRequest> {
  const amt = findAmounts(text)[0];
  const target = text.match(/\b(?:in|to|into)\s+(eur|usd|gel|gbp|chf|euros?|dollars?|lari|pounds?)\b/i);
  return {
    value: { kind: "fx", amount: amt?.amount, from: amt?.currency, to: toCcy(target?.[1]) },
    sources: { amount: "stated", from: "stated", to: "stated" },
    notes: [],
  };
}

export type AnyExtracted = Extracted<FinancialRequest>;
