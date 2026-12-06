"""FX Service: mock mid rates, conversions and provider quote comparison (deterministic)."""
from __future__ import annotations

from decimal import Decimal

from app.core.money import D, q
from app.services.core import AppContext


class FxService:
    def __init__(self, ctx: AppContext):
        self.ctx = ctx

    def eur_mid(self, ccy: str) -> Decimal:
        if ccy == "EUR":
            return Decimal(1)
        r = self.ctx.repo.get("fx_rates", f"EUR{ccy}")
        if not r:
            raise ValueError(f"No mock rate for EUR/{ccy}")
        return D(r["mid"])

    def mid(self, base: str, quote: str) -> Decimal:
        """1 base = mid quote."""
        return self.eur_mid(quote) / self.eur_mid(base)

    def convert(self, amount, frm: str, to: str) -> Decimal:
        return q(D(amount) * self.mid(frm, to), to)

    def to_eur(self, amount, ccy: str) -> Decimal:
        return self.convert(amount, ccy, "EUR")

    def compare_quotes(self, amount, frm: str, to: str) -> dict:
        """Sell `amount` of `frm` for `to` across fictional providers. Fees are charged in EUR."""
        amount = D(amount)
        mid = self.mid(frm, to)
        rows = []
        for p in self.ctx.repo.list("fx_providers"):
            spread = D(p["spread_pct"])
            rate = mid * (1 - spread)
            fee_eur = D(p["fixed_fee"])
            fee_in_frm = self.convert(fee_eur, "EUR", frm) if frm != "EUR" else fee_eur
            receive = q((amount - fee_in_frm) * rate, to)
            spread_cost = q(amount * mid - amount * rate, to)
            total_cost = q(amount * mid - receive, to)
            rows.append({
                "provider_id": p["id"], "provider": p["name"], "rate": str(rate.quantize(Decimal("0.000001"))),
                "spread_pct": str(spread), "fixed_fee": str(q(fee_eur, "EUR")), "fee_currency": "EUR",
                "spread_cost": str(spread_cost), "total_cost": str(total_cost), "receive": str(receive), "settlement": p["settlement"],
            })
        rows.sort(key=lambda r: D(r["receive"]), reverse=True)
        best = rows[0]
        for r in rows:
            r["vs_best"] = str(q(D(r["receive"]) - D(best["receive"]), to))
        return {"amount": str(q(amount, frm)), "from": frm, "to": to, "mid": str(mid.quantize(Decimal("0.000001"))),
                "at_mid": str(q(amount * mid, to)), "quotes": rows, "best": best}
