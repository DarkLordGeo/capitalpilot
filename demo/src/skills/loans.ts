import { Decimal, round2 } from "../core/money";
import { amortize, type LoanResult } from "../core/calc";
import type { Skill, LoanComparisonRequest, Finding } from "../core/types";

export interface LoanRow {
  lender: string;
  annualRate: Decimal;
  feePct: Decimal;
  monthlyFee: Decimal;
  covenants: string[];
  result: LoanResult;
}

export interface LoanComparison {
  rows: LoanRow[]; // sorted by effective annual rate
  cheapest: string;
  savingVsWorst: Decimal;
}

export const loanComparison: Skill<Required<LoanComparisonRequest>, LoanComparison> = {
  id: "loan.compare",
  name: "Loan Comparison",
  domain: "loans",
  description: "Amortizes each offer, includes all fees, and ranks by true annual cost (IRR-based effective rate).",
  permissions: ["Initiator", "Finance Manager", "Treasurer", "CFO", "Viewer"],
  validate: (r) => [
    ...(r.principal?.gt(0) ? [] : ["principal must be positive"]),
    ...(r.months > 0 ? [] : ["term required"]),
    ...(r.offers?.length >= 2 ? [] : ["at least two offers required"]),
  ],
  run(r) {
    const rows: LoanRow[] = r.offers.map((o) => {
      const upfrontFee = round2(r.principal.mul(o.feePct));
      return {
        lender: o.lender,
        annualRate: o.annualRate,
        feePct: o.feePct,
        monthlyFee: o.monthlyFee,
        covenants: o.covenants ?? [],
        result: amortize({ principal: r.principal, annualRate: o.annualRate, months: r.months, upfrontFee, monthlyFee: o.monthlyFee }),
      };
    });
    rows.sort((a, b) => a.result.effectiveAnnualRate.cmp(b.result.effectiveAnnualRate));
    const lowestNominal = [...rows].sort((a, b) => a.annualRate.cmp(b.annualRate))[0];
    const best = rows[0];
    const worst = rows[rows.length - 1];
    const findings: Finding[] = [{ level: "info", message: `${best.lender} has the lowest true cost once fees are included.` }];
    if (lowestNominal.lender !== best.lender)
      findings.push({ level: "warning" as const, message: `${lowestNominal.lender} has the lowest headline rate but is more expensive after fees.` });
    const covenantFlags = rows.flatMap((x) => x.covenants.filter((c) => /early repayment|pledge|minimum cash/i.test(c)).map((c) => `${x.lender}: ${c}`));
    for (const c of covenantFlags) findings.push({ level: "warning" as const, message: `Check obligation — ${c}` });
    return {
      output: { rows, cheapest: best.lender, savingVsWorst: worst.result.totalCost.minus(best.result.totalCost) },
      findings,
      assumptions: [
        "Fixed rate, monthly annuity repayment, fees as stated in the offers.",
        "Effective annual rate = (1 + monthly IRR of borrower cash flows)^12 − 1.",
      ],
    };
  },
};
