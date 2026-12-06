from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.core.money import SUPPORTED, fmt
from app.skills.base import Skill, registry


class PaymentPlanningInput(BaseModel):
    amount: str = Field(pattern=r"^\d+(\.\d+)?$")
    currency: str
    country: str | None = None
    beneficiary_id: str | None = None
    beneficiary_name: str | None = None
    date: str | None = None
    date_phrase: str | None = None
    stated_limit: dict | None = None
    limit_basis: Literal["per_transaction", "per_day", "authority"] | None = None

    @field_validator("currency")
    @classmethod
    def ccy(cls, v):
        if v not in SUPPORTED:
            raise ValueError(f"Unsupported currency {v}")
        return v


class PaymentPlanningOutput(BaseModel):
    amount: str
    currency: str
    amount_eur: str
    beneficiary: dict | None
    account: dict
    bank: dict
    execution_date: str
    date_basis: str
    limits: dict[str, Any]
    missing: list[str]
    questions: list[dict]
    candidates: list[dict]
    beneficiary_account_valid: bool
    reference: str | None = None


@registry.register
class PaymentPlanningSkill(Skill):
    id = "payment_planning"
    name = "Payment Planning"
    description = "Resolves beneficiary, debit account and bank constraints; checks limits per transaction and per day; schedules the execution date."
    Input = PaymentPlanningInput
    Output = PaymentPlanningOutput

    def run(self, inp):
        p = self.s.payments.plan(inp.model_dump())
        lim = p["limits"]
        msg = f"{fmt(p['amount'], p['currency'])} from {p['account']['name']} ({p['bank']['name']}) on {p['execution_date']}"
        if lim["exceeds_per_transaction"]:
            msg += f"; exceeds the {fmt(lim['per_transaction']['amount'], lim['per_transaction']['currency'])} per-transaction limit"
        return p, msg + ".", "needs_input" if any(q["blocking"] for q in p["questions"]) else "completed"
