import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

const SYM: Record<string, string> = { EUR: "€", USD: "$", GBP: "£" };

/** Display only. Values arrive as decimal strings from the backend. */
export function money(amount: string | number, ccy: string, compact = false) {
  const n = Number(amount);
  const s = SYM[ccy] ?? `${ccy} `;
  if (compact && Math.abs(n) >= 1e6) return `${n < 0 ? "-" : ""}${s}${(Math.abs(n) / 1e6).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (compact && Math.abs(n) >= 1e4) return `${n < 0 ? "-" : ""}${s}${(Math.abs(n) / 1e3).toFixed(0)}k`;
  return `${n < 0 ? "-" : ""}${s}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

export const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "accent" | "muted" }> = {
  needs_input: { label: "Needs input", tone: "warn" },
  ready: { label: "Ready for approval", tone: "accent" },
  pending_approval: { label: "Pending approval", tone: "warn" },
  approved: { label: "Approved (simulated)", tone: "ok" },
  rejected: { label: "Rejected", tone: "bad" },
  completed: { label: "Completed", tone: "ok" },
  failed: { label: "Failed", tone: "bad" },
  pending: { label: "Pending", tone: "warn" },
  accepted_simulated: { label: "Bank ack (simulated)", tone: "ok" },
  draft: { label: "Draft", tone: "muted" },
};

export const KIND: Record<string, string> = {
  payment: "Payment", loan_comparison: "Loan comparison", treasury_analysis: "Treasury", fx_analysis: "FX", document_analysis: "Documents",
};
