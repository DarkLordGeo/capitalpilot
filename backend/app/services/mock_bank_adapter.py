"""Mock Banking Adapter. Every institution is reached through this one interface.
A real connector (bank API, open-banking, file channel) would implement the same methods."""
from __future__ import annotations

from app.core.money import D
from app.services.core import AppContext


class BankAdapterError(Exception):
    pass


class MockBankAdapter:
    def __init__(self, ctx: AppContext):
        self.ctx = ctx

    def capabilities(self, bank_id: str) -> dict:
        b = self.ctx.bank(bank_id)
        if not b:
            raise BankAdapterError(f"Unknown institution {bank_id}")
        return {k: b.get(k) for k in ("id", "name", "status", "connection", "formats", "cutoff", "limits", "limit_exception", "high_value_channel", "status_note")}

    def get_balance(self, account_id: str) -> dict:
        a = self.ctx.account(account_id)
        if not a:
            raise BankAdapterError(f"Unknown account {account_id}")
        b = self.ctx.bank(a["bank_id"])
        stale = b["status"] != "connected"
        return {"account_id": a["id"], "currency": a["currency"], "balance": a["balance"], "available": a["available"],
                "as_of": a["as_of"], "stale": stale, "source": f"{b['name']} ({b['connection']})", "note": b.get("status_note")}

    def submit_payment(self, payment: dict) -> dict:
        """Never moves money. Records a simulated acknowledgement only after approval."""
        if payment.get("status") != "approved":
            raise BankAdapterError("Payment is not approved")
        return {"bank_reference": f"SIM-{payment['id']}", "status": "accepted_simulated",
                "message": "Simulated acknowledgement. No real transfer was executed."}
