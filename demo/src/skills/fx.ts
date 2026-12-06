import { Decimal, type Currency } from "../core/money";
import { FX_USD, FX_SPREAD_BPS, ACCOUNTS, type Account } from "../core/fixtures";
import { fxSourceNeeded, type FxQuote } from "../core/calc";
import type { Skill } from "../core/types";

/** Units of `to` per 1 unit of `from` (simulated mid). */
export const midRate = (from: Currency, to: Currency) => FX_USD[from].div(FX_USD[to]);
export const toEur = (amount: Decimal, ccy: Currency) => amount.mul(midRate(ccy, "EUR"));

export interface FxInput {
  targetAmount: Decimal;
  targetCurrency: Currency;
  excludeAccountId?: string;
}
export interface FxOutput {
  fundingAccount: Account | null;
  quote: FxQuote | null;
  sourceAmount: Decimal | null;
  spreadCost: Decimal | null;
  alternatives: { account: Account; sourceAmount: Decimal; spreadCost: Decimal; sufficient: boolean }[];
}

export const fxAnalysis: Skill<FxInput, FxOutput> = {
  id: "fx.analyze",
  name: "FX Analysis",
  domain: "fx",
  description: "Finds the cheapest funding account and computes the conversion cost including spread.",
  permissions: ["Initiator", "Finance Manager", "Treasurer", "CFO"],
  validate: (i) => (i.targetAmount?.gt(0) ? [] : ["targetAmount must be positive"]),
  run(i) {
    const alternatives = ACCOUNTS.filter((a) => a.currency !== i.targetCurrency && a.id !== i.excludeAccountId).map((account) => {
      const quote: FxQuote = { from: account.currency, to: i.targetCurrency, mid: midRate(account.currency, i.targetCurrency), spreadBps: FX_SPREAD_BPS };
      const r = fxSourceNeeded(i.targetAmount, quote);
      return { account, sourceAmount: r.source, spreadCost: r.spreadCost, sufficient: account.balance.gte(r.source), quote };
    });
    // Prefer an account that covers the gap, then the lowest spread cost in EUR terms.
    const ranked = [...alternatives].sort((a, b) => {
      if (a.sufficient !== b.sufficient) return a.sufficient ? -1 : 1;
      const byCost = toEur(a.spreadCost, a.account.currency).round().cmp(toEur(b.spreadCost, b.account.currency).round());
      if (byCost !== 0) return byCost;
      // tie: keep the most headroom after conversion
      return toEur(b.account.balance.minus(b.sourceAmount), b.account.currency).cmp(toEur(a.account.balance.minus(a.sourceAmount), a.account.currency));
    });
    const best = ranked.find((r) => r.sufficient) ?? null;
    const findings = best
      ? [{ level: "info" as const, message: `Fund the gap from ${best.account.name}: convert ${best.account.currency} → ${i.targetCurrency} at a simulated rate with a ${FX_SPREAD_BPS} bp spread.` }]
      : [{ level: "blocker" as const, message: "No single account can fund the gap after conversion." }];
    return {
      output: {
        fundingAccount: best?.account ?? null,
        quote: best?.quote ?? null,
        sourceAmount: best?.sourceAmount ?? null,
        spreadCost: best?.spreadCost ?? null,
        alternatives: ranked.map(({ quote: _q, ...rest }) => rest),
      },
      findings,
      assumptions: [`FX rates are simulated fixtures, not market data; spread ${FX_SPREAD_BPS} bp.`],
    };
  },
};
