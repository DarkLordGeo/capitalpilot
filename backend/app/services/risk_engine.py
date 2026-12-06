"""Risk Engine: unusual amounts, concentration, liquidity, data quality. Deterministic scoring."""
from __future__ import annotations

from decimal import Decimal

from app.core.money import D, fmt, q
from app.services.core import AppContext

WEIGHT = {"high": 30, "medium": 15, "low": 5, "info": 0}


class RiskEngine:
    def __init__(self, ctx: AppContext):
        self.ctx = ctx

    def assess_payment(self, *, payment: dict, beneficiary: dict | None, account: dict, projection: dict, missing: list[str], bank: dict) -> dict:
        findings = []
        amt = D(payment["amount"])
        if beneficiary:
            hist = [D(t["amount"]) for t in self.ctx.repo.list("transactions") if t["beneficiary_id"] == beneficiary["id"]]
            if hist:
                avg = sum(hist, Decimal(0)) / len(hist)
                ratio = amt / avg
                if ratio >= 2:
                    findings.append({"severity": "high", "category": "Unusual amount",
                                     "text": f"{fmt(amt, payment['currency'])} is {ratio:.1f}× the average of {len(hist)} prior payments to this beneficiary ({fmt(avg, payment['currency'])}). Confirm against the invoice."})
            else:
                findings.append({"severity": "medium", "category": "New beneficiary", "text": "No payment history with this beneficiary."})
        share = amt / D(account["available"]) if D(account["available"]) > 0 else Decimal(1)
        if share >= D("0.5"):
            findings.append({"severity": "medium", "category": "Concentration",
                             "text": f"Payment uses {share * 100:.0f}% of available balance in {account['name']}."})
        buffer = D(self.ctx.company["liquidity_buffer"]["amount"])
        acc_id = account["id"]
        neg = next((s for s in projection["shortfalls"] if s["account_id"] == acc_id), None)
        if neg:
            findings.append({"severity": "high", "category": "Liquidity",
                             "text": f"{account['name']} is projected to go negative on {neg['date']} ({fmt(neg['amount'], neg['currency'])}) once this payment and scheduled obligations are included. Fund the account before execution."})
        else:
            low = min(projection["series"], key=lambda p: D(p[acc_id]))
            if account["currency"] == "EUR" and D(low[acc_id]) < buffer:
                findings.append({"severity": "medium", "category": "Liquidity buffer",
                                 "text": f"{account['name']} falls to {fmt(low[acc_id], 'EUR')} on {low['date']}, below the {fmt(buffer, 'EUR')} policy buffer."})
        if missing:
            findings.append({"severity": "medium", "category": "Missing information", "text": "Unconfirmed: " + ", ".join(missing) + "."})
        if bank.get("status") != "connected":
            findings.append({"severity": "low", "category": "Bank connectivity", "text": bank.get("status_note", "Bank connection degraded.")})
        return self._score(findings)

    def _score(self, findings: list[dict]) -> dict:
        score = min(100, sum(WEIGHT[f["severity"]] for f in findings))
        level = "high" if score >= 60 else "medium" if score >= 25 else "low"
        order = {"high": 0, "medium": 1, "low": 2, "info": 3}
        return {"score": score, "level": level, "findings": sorted(findings, key=lambda f: order[f["severity"]]), "simulated": True}

    def assess_liquidity(self, projection: dict, positions: list[dict]) -> dict:
        f = []
        for s in projection["shortfalls"]:
            acc = self.ctx.account(s["account_id"])
            f.append({"severity": "high", "category": "Shortfall", "text": f"{acc['name']} projected negative on {s['date']} ({fmt(s['amount'], s['currency'])})."})
        buffer = D(self.ctx.company["liquidity_buffer"]["amount"])
        m = projection["min_point"]
        if D(m["total_eur"]) < buffer:
            f.append({"severity": "high", "category": "Buffer", "text": f"Group liquidity falls to {fmt(m['total_eur'], 'EUR')} on {m['date']}, below the {fmt(buffer, 'EUR')} buffer."})
        for p in positions:
            if p["stale"]:
                f.append({"severity": "medium", "category": "Data freshness", "text": f"{p['name']}: {p.get('note') or 'balance may be stale'}"})
        return self._score(f)
