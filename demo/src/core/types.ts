import type { Decimal, Currency } from "./money";
import type { Role } from "./fixtures";

export type Domain = "payments" | "loans" | "fx" | "treasury" | "risk" | "documents" | "workflow";

/** Canonical, provider-independent payment request. Same shape for every bank. */
export interface PaymentRequest {
  kind: "payment";
  amount?: Decimal;
  currency?: Currency;
  beneficiaryName?: string;
  beneficiaryIban?: string;
  beneficiaryBic?: string;
  beneficiaryCountry?: string;
  reference?: string;
  executionDate?: string; // YYYY-MM-DD
  debitAccountId?: string;
  purpose?: string;
}

export interface LoanComparisonRequest {
  kind: "loan_comparison";
  principal?: Decimal;
  currency?: Currency;
  months?: number;
  offers?: { lender: string; annualRate: Decimal; feePct: Decimal; monthlyFee: Decimal; covenants?: string[] }[];
}

export interface FxRequest {
  kind: "fx";
  amount?: Decimal;
  from?: Currency;
  to?: Currency;
}

export type FinancialRequest = PaymentRequest | LoanComparisonRequest | FxRequest;

export interface SkillContext {
  orgId: string;
  actor: { name: string; role: Role };
  simulated: boolean;
  audit: (type: string, data: Record<string, unknown>) => void;
}

export interface Finding {
  level: "info" | "warning" | "blocker";
  message: string;
}

export interface SkillResult<O> {
  output: O;
  findings: Finding[];
  assumptions: string[];
}

/** Every skill implements this contract. New skill = register it; the orchestrator does not change. */
export interface Skill<I = unknown, O = unknown> {
  id: string;
  name: string;
  domain: Domain;
  description: string;
  permissions: Role[];
  /** Returns a list of problems; empty means valid. */
  validate(input: I): string[];
  run(input: I, ctx: SkillContext): SkillResult<O>;
}
