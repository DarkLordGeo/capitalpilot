"""Payment Service: beneficiary resolution, account selection, bank constraints, limits and scheduling."""
from __future__ import annotations

from datetime import date, timedelta

from app.core.money import D, fmt, q
from app.core.validation import add_business_days, next_business_day, validate_iban
from app.services.core import AppContext
from app.services.fx_service import FxService
from app.services.mock_bank_adapter import MockBankAdapter

COUNTRY_NAMES = {"DE": "Germany", "CN": "China", "TR": "Türkiye", "GB": "United Kingdom", "IT": "Italy", "NL": "Netherlands", "US": "United States"}


class PaymentService:
    def __init__(self, ctx: AppContext, fx: FxService, bank: MockBankAdapter):
        self.ctx, self.fx, self.bank = ctx, fx, bank

    def resolve_beneficiary(self, e: dict) -> tuple[dict | None, list[dict]]:
        bens = self.ctx.repo.list("beneficiaries")
        if e.get("beneficiary_id"):
            b = self.ctx.repo.get("beneficiaries", e["beneficiary_id"])
            return b, [b] if b else []
        if e.get("beneficiary_name"):
            n = e["beneficiary_name"].lower()
            c = [b for b in bens if n.split()[0] in b["name"].lower()]
            if len(c) == 1:
                return c[0], c
            if c:
                return None, c
        if e.get("country"):
            c = [b for b in bens if b["country"] == e["country"]]
            return None, c  # candidates only; user must confirm
        return None, bens

    def resolve_date(self, e: dict) -> tuple[date, str]:
        today = self.ctx.today
        if e.get("date"):
            d = date.fromisoformat(e["date"])
            return next_business_day(d), "as requested" + (" (rolled to business day)" if next_business_day(d) != d else "")
        if e.get("date_phrase") == "next week":
            monday = today + timedelta(days=7 - today.weekday())
            return monday, "“next week” interpreted as Monday — please confirm"
        if e.get("date_phrase") == "tomorrow":
            return next_business_day(today + timedelta(days=1)), "tomorrow"
        return add_business_days(today, 1), "earliest practical date (assumed)"

    def plan(self, e: dict) -> dict:
        amount = D(e["amount"])
        ccy = e["currency"]
        if amount <= 0:
            raise ValueError("Amount must be positive")
        beneficiary, candidates = self.resolve_beneficiary(e)
        account = next((a for a in self.ctx.repo.list("accounts") if a["currency"] == ccy), None) or self.ctx.account("acc-eur")
        caps = self.bank.capabilities(account["bank_id"])
        exec_date, date_basis = self.resolve_date(e)
        amount_eur = self.fx.to_eur(amount, ccy)
        amount_acct = self.fx.convert(amount, ccy, account["currency"])

        # --- limits: compare user statement with the bank profile; never assume -----------------
        per_tx = caps["limits"]["per_transaction"]
        daily = caps["limits"]["daily"]
        per_tx_v = self.fx.convert(per_tx["amount"], per_tx["currency"], account["currency"])
        daily_v = self.fx.convert(daily["amount"], daily["currency"], account["currency"])
        stated = e.get("stated_limit")
        basis = e.get("limit_basis")  # answered by user: per_transaction | per_day | other
        profile_match = None
        if stated:
            sv = self.fx.convert(stated["amount"], stated["currency"], account["currency"])
            profile_match = "per_transaction" if sv == per_tx_v else "per_day" if sv == daily_v else None
        exceeds_tx, exceeds_day = amount_acct > per_tx_v, amount_acct > daily_v
        exc = caps.get("limit_exception") or {}
        options = []
        if exceeds_tx or exceeds_day:
            if exc.get("available"):
                options.append({"id": "limit_exception", "recommended": True, "title": "One-off limit exception, then a single transfer",
                                "detail": f"{caps['name']} accepts limit-exception requests ({exc.get('requires')}); lead time {exc.get('lead_time_business_days')} business day(s). Keeps the payment as one instruction, as the invoice requires."})
            if caps.get("high_value_channel"):
                options.append({"id": "high_value_channel", "recommended": False, "title": "Bank-assisted high-value channel",
                                "detail": f"{caps['high_value_channel']}. Same internal approvals apply."})
            options.append({"id": "instalments", "recommended": False, "available": False, "title": "Instalments (not available)",
                            "detail": "Splitting a payment to stay under a bank limit is not an acceptable way to avoid that control. Instalments would only be valid if the supplier contract allowed them and they were approved; clause 7.2 of the Rheinwerk agreement requires a single payment."
                            if beneficiary and beneficiary["id"] == "ben-rheinwerk" else
                            "Splitting a payment to stay under a bank limit is not an acceptable way to avoid that control. Instalments are only valid if agreed with the beneficiary in writing and approved under policy."})
        request_by = None
        if exceeds_tx and exc.get("available"):
            d = exec_date
            n = exc.get("lead_time_business_days", 1)
            while n > 0:
                d -= timedelta(days=1)
                if d.weekday() < 5:
                    n -= 1
            request_by = d.isoformat()

        missing, questions = [], []
        if not beneficiary:
            missing.append("beneficiary")
            questions.append({"id": "beneficiary_id", "question": f"Which supplier{(' in ' + COUNTRY_NAMES.get(e['country'], e['country'])) if e.get('country') else ''} should receive the payment?",
                              "options": [{"value": c["id"], "label": f"{c['name']} · {c['city']}, {c['country']}"} for c in candidates[:5]], "blocking": True})
        if stated and not basis:
            missing.append("limit basis")
            hint = f" The bank profile lists {fmt(per_tx['amount'], per_tx['currency'])} per transaction and {fmt(daily['amount'], daily['currency'])} per day."
            questions.append({"id": "limit_basis", "question": f"Does your {fmt(stated['amount'], stated['currency'])} limit apply per transaction, per day, or to something else (e.g. your signing authority)?{hint}",
                              "options": [{"value": "per_transaction", "label": "Per transaction" + (" (matches bank profile)" if profile_match == "per_transaction" else "")},
                                          {"value": "per_day", "label": "Per day"}, {"value": "authority", "label": "My signing authority"}], "blocking": True})
        if "confirm" in date_basis or "assumed" in date_basis:
            nxt = [exec_date + timedelta(days=i) for i in range(0, 5)]
            questions.append({"id": "date", "question": f"Execution date: {date_basis}. Which date should we use?",
                              "options": [{"value": d.isoformat(), "label": d.strftime("%a %d %b")} for d in nxt if d.weekday() < 5], "blocking": False})

        iban_ok = validate_iban(beneficiary["iban"])[0] if beneficiary and beneficiary.get("iban") else bool(beneficiary and beneficiary.get("account_number"))
        return {
            "amount": str(q(amount, ccy)), "currency": ccy, "amount_eur": str(amount_eur),
            "beneficiary": beneficiary, "candidates": candidates, "account": account, "bank": caps,
            "execution_date": exec_date.isoformat(), "date_basis": date_basis,
            "limits": {"per_transaction": per_tx, "daily": daily, "stated": stated, "stated_matches_profile": profile_match, "basis": basis,
                       "exceeds_per_transaction": exceeds_tx, "exceeds_daily": exceeds_day, "options": options, "exception_request_by": request_by},
            "beneficiary_account_valid": iban_ok, "missing": missing, "questions": questions,
            "reference": e.get("reference"),
        }
