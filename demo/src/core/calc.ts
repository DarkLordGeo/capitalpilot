/**
 * Deterministic financial calculation engine.
 * Pure functions, Decimal arithmetic only. The AI layer never computes money; it calls these.
 */
import { Decimal, round2 } from "./money";

export interface AmortizationRow {
  period: number;
  payment: Decimal;
  interest: Decimal;
  principal: Decimal;
  balance: Decimal;
}

export interface LoanTerms {
  principal: Decimal.Value;
  /** Nominal annual rate, e.g. 0.052 for 5.2% */
  annualRate: Decimal.Value;
  months: number;
  /** Upfront fees as an absolute amount, deducted at drawdown */
  upfrontFee?: Decimal.Value;
  /** Fixed monthly fee (account/servicing) */
  monthlyFee?: Decimal.Value;
}

export interface LoanResult {
  monthlyPayment: Decimal;
  totalInterest: Decimal;
  totalFees: Decimal;
  totalCost: Decimal; // interest + fees
  totalRepaid: Decimal;
  effectiveAnnualRate: Decimal; // true annual cost incl. fees (IRR-based)
  schedule: AmortizationRow[];
}

/** Annuity payment: P * r / (1 - (1+r)^-n). Zero-rate safe. */
export function annuityPayment(principal: Decimal.Value, monthlyRate: Decimal.Value, n: number): Decimal {
  const P = new Decimal(principal);
  const r = new Decimal(monthlyRate);
  if (n <= 0) throw new Error("Term must be at least 1 month");
  if (r.isZero()) return P.div(n);
  return P.mul(r).div(new Decimal(1).minus(r.plus(1).pow(-n)));
}

export function amortize(t: LoanTerms): LoanResult {
  const P = new Decimal(t.principal);
  if (P.lte(0)) throw new Error("Principal must be positive");
  const r = new Decimal(t.annualRate).div(12);
  const pay = round2(annuityPayment(P, r, t.months));
  const monthlyFee = new Decimal(t.monthlyFee ?? 0);
  const upfront = new Decimal(t.upfrontFee ?? 0);

  const schedule: AmortizationRow[] = [];
  let bal = P;
  let totalInterest = new Decimal(0);
  for (let k = 1; k <= t.months; k++) {
    const interest = round2(bal.mul(r));
    // last period absorbs rounding residue
    const principal = k === t.months ? bal : pay.minus(interest);
    const payment = principal.plus(interest);
    bal = bal.minus(principal);
    totalInterest = totalInterest.plus(interest);
    schedule.push({ period: k, payment, interest, principal, balance: bal });
  }

  const totalFees = upfront.plus(monthlyFee.mul(t.months));
  // Borrower cash flows: receives P - upfront at t0, pays (payment + monthlyFee) each month.
  const flows = [P.minus(upfront).neg(), ...schedule.map((s) => s.payment.plus(monthlyFee))];
  const monthlyIrr = irr(flows);
  const ear = monthlyIrr.plus(1).pow(12).minus(1);

  return {
    monthlyPayment: pay,
    totalInterest,
    totalFees,
    totalCost: totalInterest.plus(totalFees),
    totalRepaid: P.plus(totalInterest).plus(totalFees),
    effectiveAnnualRate: ear,
    schedule,
  };
}

/** Net present value of periodic cash flows at rate r (flows[0] at t=0). */
export function npv(rate: Decimal.Value, flows: Decimal[]): Decimal {
  const r = new Decimal(rate).plus(1);
  return flows.reduce((acc, cf, i) => acc.plus(cf.div(r.pow(i))), new Decimal(0));
}

/** Periodic IRR by bisection. Deterministic, bounded, no floating point. */
export function irr(flows: Decimal[], lo = -0.99, hi = 1, tol = "1e-14", maxIter = 300): Decimal {
  let a = new Decimal(lo);
  let b = new Decimal(hi);
  let fa = npv(a, flows);
  const fb = npv(b, flows);
  if (fa.mul(fb).gt(0)) throw new Error("IRR not bracketed");
  for (let i = 0; i < maxIter; i++) {
    const m = a.plus(b).div(2);
    const fm = npv(m, flows);
    if (fm.abs().lt(tol) || b.minus(a).abs().lt(tol)) return m;
    if (fa.mul(fm).lt(0)) b = m;
    else {
      a = m;
      fa = fm;
    }
  }
  return a.plus(b).div(2);
}

export interface FxQuote {
  from: string;
  to: string;
  mid: Decimal; // units of `to` per 1 `from`
  spreadBps: number;
}

/** Amount of `from` currency needed to deliver `targetAmount` of `to`, including bank spread. */
export function fxSourceNeeded(targetAmount: Decimal.Value, q: FxQuote) {
  const target = new Decimal(targetAmount);
  const allIn = q.mid.mul(new Decimal(1).minus(new Decimal(q.spreadBps).div(10000))); // worse rate for client
  const source = round2(target.div(allIn));
  const atMid = round2(target.div(q.mid));
  return { source, allInRate: allIn, spreadCost: source.minus(atMid) };
}

/** Split an amount into chunks no larger than `limit` (e.g. per-transaction bank limit). */
export function splitByLimit(amount: Decimal.Value, limit: Decimal.Value): Decimal[] {
  let rest = new Decimal(amount);
  const L = new Decimal(limit);
  if (L.lte(0)) throw new Error("Limit must be positive");
  const out: Decimal[] = [];
  while (rest.gt(L)) {
    out.push(L);
    rest = rest.minus(L);
  }
  if (rest.gt(0)) out.push(rest);
  return out;
}
