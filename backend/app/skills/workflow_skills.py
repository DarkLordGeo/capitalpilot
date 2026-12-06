"""Approval Workflow and Payment Generation skills."""
from pydantic import BaseModel

from app.core.money import D, fmt
from app.services.payment_file_generator import build_pain001
from app.skills.base import Skill, registry


class ApprovalIn(BaseModel):
    kind: str  # payment | financing
    amount_eur: str
    needs_limit_exception: bool = False


class ApprovalOut(BaseModel):
    policies: list[dict]
    steps: list[dict]


@registry.register
class ApprovalWorkflowSkill(Skill):
    id = "approval_workflow"
    name = "Approval Workflow"
    description = "Selects Meridian's approval policies by operation type and EUR amount and builds the ordered sign-off chain (segregation of duties enforced)."
    Input, Output = ApprovalIn, ApprovalOut

    def run(self, inp):
        a = self.s.approvals
        pol = a.policies_for(inp.kind, inp.amount_eur)
        if inp.needs_limit_exception:
            pol += a.policies_for("limit_exception", "0")
        if not pol:
            raise ValueError("No approval policy matches this operation")
        steps = a.steps_for(pol)
        return {"policies": pol, "steps": steps}, f"{len(steps)} sign-off(s): " + " → ".join(s["user_name"] for s in steps) + ".", "completed"


class GenIn(BaseModel):
    payment: dict
    account: dict
    bank: dict


class GenOut(BaseModel):
    filename: str
    content: str
    mime: str
    simulated: bool


@registry.register
class PaymentGenerationSkill(Skill):
    id = "payment_generation"
    name = "Payment Generation"
    description = "Generates an ISO 20022-style pain.001.001.09 XML for the planned payment, marked SIMULATED."
    Input, Output = GenIn, GenOut

    def run(self, inp):
        p = inp.payment
        if not p.get("beneficiary"):
            raise ValueError("Beneficiary required to generate a payment file")
        xml = build_pain001(msg_id=p["id"], created=self.s.ctx.now_iso(), company=self.s.ctx.company,
                            debtor_account=inp.account, debtor_bic=self.s.ctx.bank(inp.account["bank_id"])["bic"], payment=p)
        return {"filename": f"{p['id']}_pain001_SIMULATED.xml", "content": xml, "mime": "application/xml", "simulated": True}, \
            f"pain.001.001.09 for {fmt(p['amount'], p['currency'])} generated (simulated).", "completed"
