"""Approval Service: policy-driven multi-step workflows with segregation of duties. Approvals are SIMULATED."""
from __future__ import annotations

from app.core.money import D
from app.services.core import AppContext


class ApprovalError(Exception):
    pass


class ApprovalService:
    def __init__(self, ctx: AppContext):
        self.ctx = ctx

    def policies_for(self, applies_to: str, amount_eur) -> list[dict]:
        out = []
        for p in self.ctx.repo.list("policies"):
            if p["applies_to"] != applies_to:
                continue
            lo, hi = D(p["min_eur"]), (D(p["max_eur"]) if p["max_eur"] else None)
            if D(amount_eur) >= lo and (hi is None or D(amount_eur) < hi):
                out.append(p)
        return out

    def steps_for(self, policies: list[dict]) -> list[dict]:
        roles: list[str] = []
        for p in policies:
            for r in p["steps"]:
                if r not in roles:
                    roles.append(r)
        users = self.ctx.repo.list("users")
        steps = []
        for r in roles:
            u = next((u for u in users if r in u["roles"]), None)
            steps.append({"role": r, "user_id": u["id"] if u else None, "user_name": u["name"] if u else "Unassigned",
                          "title": u["title"] if u else r, "status": "pending", "decided_at": None, "comment": None})
        return steps

    def create(self, *, subject_type: str, subject_id: str, title: str, amount_display: str, policies: list[dict], initiator: str, operation_id: str) -> dict:
        wf = {"id": self.ctx.repo.next_id("APR"), "subject_type": subject_type, "subject_id": subject_id, "operation_id": operation_id,
              "title": title, "amount": amount_display, "policies": [{"id": p["id"], "name": p["name"]} for p in policies],
              "initiator": initiator, "status": "pending", "created_at": self.ctx.now_iso(), "steps": self.steps_for(policies), "simulated": True}
        self.ctx.repo.put("approvals", wf["id"], wf)
        self.ctx.audit(initiator, "approval.created", {"approval_id": wf["id"], "subject": subject_id, "policies": [p["id"] for p in policies]})
        first = wf["steps"][0]
        self.ctx.notify("action", f"Approval requested: {title}", f"Awaiting {first['user_name']} ({first['title']}).", link=f"approval:{wf['id']}")
        return wf

    def decide(self, approval_id: str, user_id: str, decision: str, comment: str | None = None) -> dict:
        wf = self.ctx.repo.get("approvals", approval_id)
        if not wf:
            raise ApprovalError("Approval not found")
        if wf["status"] != "pending":
            raise ApprovalError(f"Workflow is already {wf['status']}")
        if decision not in ("approve", "reject"):
            raise ApprovalError("Decision must be approve or reject")
        user = self.ctx.user(user_id)
        if not user:
            raise ApprovalError("Unknown user")
        if user_id == wf["initiator"]:
            raise ApprovalError("Segregation of duties: the initiator cannot approve their own request")
        step = next(s for s in wf["steps"] if s["status"] == "pending")
        if step["role"] not in user["roles"]:
            raise ApprovalError(f"{user['name']} cannot sign this step. Waiting for {step['user_name']} ({step['title']}).")
        if decision == "reject" and not (comment or "").strip():
            raise ApprovalError("A reason is required to reject")
        step.update(status="approved" if decision == "approve" else "rejected", decided_at=self.ctx.now_iso(), comment=comment, user_name=user["name"])
        if decision == "reject":
            wf["status"] = "rejected"
        elif all(s["status"] == "approved" for s in wf["steps"]):
            wf["status"] = "approved"
        self.ctx.repo.put("approvals", wf["id"], wf)
        self.ctx.audit(user_id, f"approval.{decision}", {"approval_id": wf["id"], "step": step["role"], "comment": comment})
        if wf["status"] == "pending":
            nxt = next(s for s in wf["steps"] if s["status"] == "pending")
            self.ctx.notify("action", f"Next approval: {wf['title']}", f"{user['name']} approved. Awaiting {nxt['user_name']} ({nxt['title']}).", link=f"approval:{wf['id']}")
        else:
            self.ctx.notify("success" if wf["status"] == "approved" else "error", f"Workflow {wf['status']}: {wf['title']}",
                            "Simulated approval only — no real transfer is authorized or executed.", link=f"approval:{wf['id']}")
        return wf
