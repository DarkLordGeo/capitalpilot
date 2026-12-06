"""Compliance Simulator. Returns SIMULATED screening results from seeded fixtures; never a real determination."""
from __future__ import annotations

from app.core.money import D
from app.services.core import AppContext

HIGH_RISK_DEMO = {"IR", "KP", "SY", "RU", "BY", "MM"}  # fictional org policy list for the demo
EDD_THRESHOLD_EUR = D("1000000")


class ComplianceSimulator:
    def __init__(self, ctx: AppContext):
        self.ctx = ctx

    def screen_beneficiary(self, beneficiary: dict | None, amount_eur=None) -> dict:
        flags, docs = [], []
        if not beneficiary:
            return {"result": "not_screened", "simulated": True, "flags": [{"severity": "high", "text": "Beneficiary not identified — cannot screen."}],
                    "documents_required": [], "lists": []}
        s = self.ctx.repo.get("screening", beneficiary["id"]) or {"result": "not_screened", "lists": [], "score": None}
        if s["result"] == "review":
            flags.append({"severity": "high", "text": s.get("note", "Potential match requires manual review.")})
        if s.get("note") and s["result"] != "review":
            flags.append({"severity": "medium", "text": s["note"]})
        if beneficiary.get("country") in HIGH_RISK_DEMO:
            flags.append({"severity": "high", "text": f"{beneficiary['country']} is on Meridian's high-risk jurisdiction list (demo policy)."})
        if amount_eur is not None and D(amount_eur) >= EDD_THRESHOLD_EUR:
            flags.append({"severity": "medium", "text": "Amount ≥ €1,000,000: enhanced due-diligence documentation required (demo policy)."})
            docs += ["Underlying invoice or contract", "Purchase order / goods receipt", "Confirmation that beneficiary bank details match master data"]
        if not beneficiary.get("verified"):
            flags.append({"severity": "medium", "text": "Beneficiary bank details not verified by call-back."})
            docs.append("Call-back verification record")
        return {"result": s["result"], "score": s.get("score"), "lists": s.get("lists", []), "checked": s.get("checked"),
                "simulated": True, "flags": flags, "documents_required": docs,
                "disclaimer": "Simulated screening against fictional demo lists. Not a compliance verification."}
