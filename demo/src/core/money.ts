import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

export { Decimal };

export type Currency = "EUR" | "USD" | "GBP" | "GEL" | "CHF";
export const CURRENCIES: Currency[] = ["EUR", "USD", "GBP", "GEL", "CHF"];

export interface Money {
  amount: Decimal;
  currency: Currency;
}

export const money = (amount: Decimal.Value, currency: Currency): Money => ({
  amount: new Decimal(amount),
  currency,
});

/** Round to minor units (2 dp) using banker's rounding. */
export const round2 = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);

const SYMBOL: Record<Currency, string> = { EUR: "€", USD: "$", GBP: "£", GEL: "₾", CHF: "CHF " };

export function fmt(m: Money, dp = 2): string {
  const n = m.amount.toDecimalPlaces(dp).toNumber();
  const s = n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return `${SYMBOL[m.currency]}${s}`;
}

export function fmtCompact(m: Money): string {
  const n = m.amount.toNumber();
  const abs = Math.abs(n);
  const v =
    abs >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : abs >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : abs >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toFixed(2);
  return `${SYMBOL[m.currency]}${v}`;
}

export const pct = (d: Decimal, dp = 2) => `${d.mul(100).toDecimalPlaces(dp).toFixed(dp)}%`;
