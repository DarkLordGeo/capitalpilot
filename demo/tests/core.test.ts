import { describe, it, expect } from "vitest";
import { Decimal } from "../src/core/money";
import { amortize, annuityPayment, irr, splitByLimit, fxSourceNeeded } from "../src/core/calc";
import { isValidIban, makeIban } from "../src/core/iban";
import { AuditLog, sha256 } from "../src/core/audit";
import { findAmounts, extractPayment, detectIntent, extractLoans } from "../src/core/extract";
import { Orchestrator } from "../src/core/orchestrator";
import { ACCOUNTS, COUNTERPARTIES } from "../src/core/fixtures";

describe("calculation engine", () => {
  it("annuity payment matches closed form (100k, 6%, 12m)", () => {
    expect(annuityPayment(100000, new Decimal("0.005"), 12).toDecimalPlaces(2).toString()).toBe("8606.64");
  });
  it("amortizes to exactly zero and principal sums to loan", () => {
    const r = amortize({ principal: 1_000_000, annualRate: "0.05", months: 60 });
    const last = r.schedule[r.schedule.length - 1];
    expect(last.balance.isZero()).toBe(true);
    const sumP = r.schedule.reduce((a, s) => a.plus(s.principal), new Decimal(0));
    expect(sumP.toString()).toBe("1000000");
  });
  it("effective rate without fees equals (1+r/12)^12-1", () => {
    const r = amortize({ principal: 1_000_000, annualRate: "0.06", months: 36 });
    const expected = new Decimal(1.005).pow(12).minus(1);
    expect(r.effectiveAnnualRate.minus(expected).abs().lt("1e-6")).toBe(true);
  });
  it("fees raise the effective rate", () => {
    const a = amortize({ principal: 1_000_000, annualRate: "0.05", months: 60 });
    const b = amortize({ principal: 1_000_000, annualRate: "0.05", months: 60, upfrontFee: 10000 });
    expect(b.effectiveAnnualRate.gt(a.effectiveAnnualRate)).toBe(true);
  });
  it("zero-rate loan", () => {
    expect(annuityPayment(1200, 0, 12).toString()).toBe("100");
  });
  it("irr of simple flows", () => {
    const r = irr([new Decimal(-100), new Decimal(110)]);
    expect(r.toDecimalPlaces(8).toString()).toBe("0.1");
  });
  it("splits by limit", () => {
    expect(splitByLimit(12, 5).map(String)).toEqual(["5", "5", "2"]);
    expect(splitByLimit(5, 5).map(String)).toEqual(["5"]);
  });
  it("fx source includes spread", () => {
    const r = fxSourceNeeded(1000, { from: "USD", to: "EUR", mid: new Decimal("0.9"), spreadBps: 100 });
    expect(r.spreadCost.gt(0)).toBe(true);
  });
});

describe("iban + audit", () => {
  it("validates known IBAN and generated fixtures", () => {
    expect(isValidIban("DE89370400440532013000")).toBe(true);
    expect(isValidIban("DE89370400440532013001")).toBe(false);
    for (const a of ACCOUNTS) expect(isValidIban(a.iban)).toBe(true);
    for (const c of COUNTERPARTIES) expect(isValidIban(c.iban)).toBe(true);
    expect(isValidIban(makeIban("GB", "WEST12345698765432"))).toBe(true);
  });
  it("sha256 known vector", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("detects tampering", () => {
    const log = new AuditLog();
    log.append("a", "x", { v: 1 });
    log.append("b", "x", { v: 2 });
    expect(log.verify().ok).toBe(true);
    (log.all()[0] as any).data.v = 999;
    expect(log.verify()).toEqual({ ok: false, brokenAt: 1 });
  });
});

describe("extraction", () => {
  it("parses amounts", () => {
    expect(findAmounts("pay €4.2M now")[0].amount.toString()).toBe("4200000");
    expect(findAmounts("4,200,000 EUR")[0].currency).toBe("EUR");
    expect(findAmounts("$250k")[0].amount.toString()).toBe("250000");
    expect(findAmounts("5.2% over 5 months")).toHaveLength(0);
  });
  it("intent", () => {
    expect(detectIntent("Pay €4.2M to Hanseatic")).toBe("payment");
    expect(detectIntent("Compare these loan offers")).toBe("loan_comparison");
  });
  it("payment fields with counterparty lookup", () => {
    const r = extractPayment("Pay €4.2M to Hanseatic Components in Germany for invoice INV-2291 on Friday", undefined, new Date("2026-12-06T10:00:00Z"));
    expect(r.value.beneficiaryName).toBe("Hanseatic Components GmbH");
    expect(r.value.reference).toBe("INV-2291");
    expect(r.value.executionDate).toBe("2026-12-11");
    expect(r.sources.beneficiaryIban).toBe("lookup");
  });
  it("parses user loan offers", () => {
    const r = extractLoans("Compare €5M over 3 years: Alpha Bank 5.1% fee 0.5%; Beta Bank 4.8% fee 1.5%");
    expect(r.value.offers).toHaveLength(2);
    expect(r.value.months).toBe(36);
    expect(r.value.offers[1].feePct.toString()).toBe("0.015");
  });
});

describe("orchestrator end-to-end", () => {
  const initiator = { name: "Nino", role: "Initiator" as const };
  it("€4.2M supplier payment: plan, FX gap, approvals, file, submit", () => {
    const o = new Orchestrator(undefined, () => new Date("2026-12-06T10:00:00Z"));
    const res = o.handle("Pay €4.2M to Hanseatic Components in Germany for invoice INV-2291 on Friday", initiator);
    expect(res.operationId).toBeTruthy();
    const op = o.operations.get(res.operationId!)!;
    expect(op.status).toBe("awaiting_approval");
    expect(op.plan.fundingGap.toString()).toBe("1300000");
    expect(op.fx?.fundingAccount?.id).toBe("acc_usd");
    expect(op.requiredRoles).toEqual(["Finance Manager", "Treasurer", "CFO"]);
    expect(() => o.generateFile(op.id, { name: "A", role: "CFO" })).toThrow();
    expect(() => o.approve(op.id, initiator)).toThrow(/Dual control/);
    expect(() => o.approve(op.id, { name: "C", role: "CFO" })).toThrow(/Waiting for Finance Manager/);
    o.approve(op.id, { name: "A", role: "Finance Manager" });
    o.approve(op.id, { name: "B", role: "Treasurer" });
    o.approve(op.id, { name: "C", role: "CFO" });
    expect(op.status).toBe("approved");
    o.submit(op.id, { name: "C", role: "CFO" });
    expect(op.status).toBe("submitted");
    expect(op.file!.xml).toContain("<CtrlSum>4200000.00</CtrlSum>");
    expect(op.file!.xml).toContain("pain.001.001.09");
    expect(o.audit.verify().ok).toBe(true);
  });
  it("blocks a watchlisted beneficiary", () => {
    const o = new Orchestrator();
    const res = o.handle("Send $300k to Northwind Maritime in UAE", initiator);
    const op = o.operations.get(res.operationId!)!;
    expect(op.status).toBe("blocked");
  });
  it("asks for missing details and continues", () => {
    const o = new Orchestrator();
    const r1 = o.handle("Pay $250k to Acme Robotics Inc", initiator);
    expect(r1.questions.length).toBeGreaterThan(0);
    const r2 = o.handle("IBAN DE89 3704 0044 0532 0130 00, BIC COBADEFF, in Germany", initiator);
    expect(r2.operationId).toBeTruthy();
  });
  it("loan comparison ranks by effective rate", () => {
    const o = new Orchestrator();
    const r = o.handle("Compare the loan offers for €10M over 5 years", initiator);
    expect(r.intent).toBe("loan_comparison");
    expect(r.summary).toMatch(/cheapest/);
  });
});
