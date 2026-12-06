"""Treasury Service: cash positions, liquidity and projected cash by currency/account."""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from app.core.money import D, q
from app.services.core import AppContext
from app.services.fx_service import FxService
from app.services.mock_bank_adapter import MockBankAdapter


class TreasuryService:
    def __init__(self, ctx: AppContext, fx: FxService, bank: MockBankAdapter):
        self.ctx, self.fx, self.bank = ctx, fx, bank

    def positions(self) -> list[dict]:
        out = []
        for a in self.ctx.repo.list("accounts"):
            b = self.bank.get_balance(a["id"])
            out.append({**b, "name": a["name"], "bank": self.ctx.bank(a["bank_id"])["name"],
                        "balance_eur": str(self.fx.to_eur(b["balance"], a["currency"])),
                        "available_eur": str(self.fx.to_eur(b["available"], a["currency"]))})
        return out

    def outflows(self, horizon_days: int = 45, extra: list[dict] | None = None) -> list[dict]:
        end = self.ctx.today + timedelta(days=horizon_days)
        rows = []
        for o in self.ctx.repo.list("obligations"):
            if date.fromisoformat(o["due"]) <= end:
                rows.append({**o, "date": o["due"], "kind": "obligation"})
        for p in self.ctx.repo.list("payments"):
            if p["status"] in ("pending_approval", "approved", "draft"):
                rows.append({"id": p["id"], "date": p["execution_date"], "due": p["execution_date"], "description": f"Planned payment to {p['beneficiary']['name']}",
                             "amount": p["amount"], "currency": p["currency"], "account_id": p["account_id"], "type": "planned_payment", "kind": "planned"})
        rows += extra or []
        return sorted(rows, key=lambda r: r["date"])

    def inflows(self, horizon_days: int = 45) -> list[dict]:
        end = self.ctx.today + timedelta(days=horizon_days)
        return [i for i in self.ctx.repo.list("inflows") if date.fromisoformat(i["date"]) <= end]

    def projection(self, horizon_days: int = 45, extra: list[dict] | None = None) -> dict:
        """Day-by-day projected balance per account (own currency) and total in EUR."""
        pos = {p["account_id"]: D(p["available"]) for p in self.positions()}
        ccy = {a["id"]: a["currency"] for a in self.ctx.repo.list("accounts")}
        events: dict[str, list[tuple[str, Decimal]]] = {}
        for o in self.outflows(horizon_days, extra):
            events.setdefault(o["date"], []).append((o["account_id"], -D(o["amount"])))
        for i in self.inflows(horizon_days):
            events.setdefault(i["date"], []).append((i["account_id"], D(i["amount"])))
        series, shortfalls = [], []
        bal = dict(pos)
        min_total = None
        for d in range(horizon_days + 1):
            day = (self.ctx.today + timedelta(days=d)).isoformat()
            for acc, amt in events.get(day, []):
                bal[acc] += amt
            total = sum((self.fx.to_eur(v, ccy[k]) for k, v in bal.items()), Decimal(0))
            point = {"date": day, "total_eur": str(q(total)), **{k: str(q(v, ccy[k])) for k, v in bal.items()}}
            series.append(point)
            if min_total is None or total < D(min_total["total_eur"]):
                min_total = point
            for k, v in bal.items():
                if v < 0 and not any(s["account_id"] == k for s in shortfalls):
                    shortfalls.append({"account_id": k, "date": day, "amount": str(q(v, ccy[k])), "currency": ccy[k]})
        return {"series": series, "min_point": min_total, "shortfalls": shortfalls}
