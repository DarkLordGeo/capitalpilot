"""CapitalPilot demo API (FastAPI). All data is fictional; nothing touches a real bank."""
from __future__ import annotations

from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.agent.orchestrator import DISCLAIMER, EXAMPLES, Orchestrator
from app.core.money import D, q
from app.services.approval_service import ApprovalError
from app.services.container import Services
from app.skills.base import registry

services = Services()
agent = Orchestrator(services)

app = FastAPI(title="CapitalPilot Demo API", version="1.0.0", description=DISCLAIMER)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
api = APIRouter(prefix="/api")


# ------------------------------------------------------------------ contracts
class NewConversation(BaseModel):
    user_id: str = "u-alex"


class MessageIn(BaseModel):
    text: str = Field(default="", max_length=4000)
    user_id: str = "u-alex"
    operation_id: str | None = None
    answers: dict[str, str] | None = None


class SubmitIn(BaseModel):
    user_id: str = "u-alex"
    offer_id: str | None = None


class DecisionIn(BaseModel):
    user_id: str
    decision: Literal["approve", "reject"]
    comment: str | None = Field(default=None, max_length=500)


class AnalyzeDocIn(BaseModel):
    text: str = Field(min_length=10, max_length=20000)
    title: str = "Pasted document"


def _404(what: str):
    raise HTTPException(status_code=404, detail=f"{what} not found")


# ------------------------------------------------------------------ routes
@api.get("/health")
def health():
    return {"status": "ok", "demo": True, "audit_chain_valid": services.ctx.verify_audit()}


@api.get("/context")
def context():
    ctx = services.ctx
    return {"company": ctx.company, "demo_date": ctx.today.isoformat(), "disclaimer": DISCLAIMER,
            "users": services.repo.list("users"), "banks": services.repo.list("banks"),
            "accounts": services.treasury.positions(), "examples": EXAMPLES}


@api.get("/dashboard")
def dashboard():
    s = services
    pos = s.treasury.positions()
    total = sum((D(p["balance_eur"]) for p in pos), Decimal(0))
    avail = sum((D(p["available_eur"]) for p in pos), Decimal(0))
    obligations = s.repo.list("obligations")
    obl_eur = sum((s.fx.to_eur(o["amount"], o["currency"]) for o in obligations), Decimal(0))
    pays = s.repo.list("payments")
    pending = [p for p in pays if p["status"] in ("draft", "pending_approval", "approved")]
    pending_eur = sum((D(p["amount_eur"]) for p in pending), Decimal(0))
    offers = s.repo.list("loan_offers")
    proj = s.treasury.projection(45)
    risk = s.risk.assess_liquidity(proj, pos)
    approvals = s.repo.list("approvals")
    ops = sorted(s.repo.list("operations"), key=lambda o: o["updated_at"], reverse=True)
    txs = sorted(s.repo.list("transactions"), key=lambda t: t["date"], reverse=True)
    bens = {b["id"]: b for b in s.repo.list("beneficiaries")}
    return {
        "kpis": {"total_assets_eur": str(q(total)), "available_liquidity_eur": str(q(avail)), "pending_payments_eur": str(q(pending_eur)),
                 "pending_payments_count": len(pending), "upcoming_obligations_eur": str(q(obl_eur)), "upcoming_obligations_count": len(obligations),
                 "loan_exposure_proposed": {"amount": offers[0]["principal"], "currency": offers[0]["currency"], "offers": len(offers)} if offers else None,
                 "risk_level": risk["level"], "risk_score": risk["score"]},
        "positions": pos, "obligations": sorted(obligations, key=lambda o: o["due"]),
        "projection": [{"date": p["date"], "total_eur": p["total_eur"]} for p in proj["series"]],
        "risk_alerts": risk["findings"],
        "approvals": [a for a in approvals if a["status"] == "pending"] + [a for a in approvals if a["status"] != "pending"][:5],
        "recent_operations": [{k: o.get(k) for k in ("id", "kind", "title", "status", "updated_at", "conversation_id")} for o in ops[:8]],
        "recent_transactions": [{**t, "beneficiary": bens[t["beneficiary_id"]]["name"]} for t in txs[:10]],
        "payments": pays,
    }


@api.get("/skills")
def skills():
    return [cls.describe() for cls in registry.all()]


@api.get("/conversations")
def list_conversations():
    return sorted([{k: c[k] for k in ("id", "title", "updated_at", "operation_ids")} for c in services.repo.list("conversations")], key=lambda c: c["updated_at"], reverse=True)


@api.post("/conversations")
def create_conversation(body: NewConversation):
    c = {"id": services.repo.next_id("CONV"), "title": "New conversation", "user_id": body.user_id, "created_at": services.ctx.now_iso(),
         "updated_at": services.ctx.now_iso(), "messages": [], "operation_ids": []}
    return services.repo.put("conversations", c["id"], c)


@api.get("/conversations/{cid}")
def get_conversation(cid: str):
    c = services.repo.get("conversations", cid) or _404("Conversation")
    return {**c, "operations": [services.repo.get("operations", i) for i in c["operation_ids"]]}


@api.delete("/conversations/{cid}")
def delete_conversation(cid: str):
    services.repo.get("conversations", cid) or _404("Conversation")
    services.repo.delete("conversations", cid)
    return {"ok": True}


@api.post("/conversations/{cid}/messages")
def post_message(cid: str, body: MessageIn):
    if not services.ctx.user(body.user_id):
        raise HTTPException(400, "Unknown user")
    try:
        return agent.handle(cid, body.text, body.user_id, body.answers, body.operation_id)
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(422, str(e))


@api.get("/operations")
def list_operations():
    return sorted(services.repo.list("operations"), key=lambda o: o["updated_at"], reverse=True)


@api.get("/operations/{oid}")
def get_operation(oid: str):
    return services.repo.get("operations", oid) or _404("Operation")


@api.post("/operations/{oid}/submit")
def submit_operation(oid: str, body: SubmitIn):
    try:
        return agent.submit(oid, body.user_id, body.offer_id)
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(409, str(e))


@api.get("/approvals")
def list_approvals():
    return sorted(services.repo.list("approvals"), key=lambda a: a["created_at"], reverse=True)


@api.post("/approvals/{aid}/decision")
def decide(aid: str, body: DecisionIn):
    try:
        wf = services.approvals.decide(aid, body.user_id, body.decision, body.comment)
    except ApprovalError as e:
        raise HTTPException(409, str(e))
    agent.on_decision(wf)
    return wf


@api.get("/artifacts/{aid}")
def download(aid: str):
    a = services.repo.get("artifacts", aid) or _404("Artifact")
    services.ctx.audit("u-alex", "artifact.downloaded", {"artifact_id": aid, "filename": a["filename"]})
    return Response(content=a["content"], media_type=a["mime"], headers={"Content-Disposition": f'attachment; filename="{a["filename"]}"'})


@api.get("/artifacts/{aid}/preview")
def preview(aid: str):
    a = services.repo.get("artifacts", aid) or _404("Artifact")
    return {k: a[k] for k in ("id", "filename", "mime", "content", "size", "simulated")}


@api.get("/documents")
def documents():
    return services.repo.list("documents")


@api.post("/documents/analyze")
def analyze_document(body: AnalyzeDocIn):
    try:
        return services.docs.analyze(body.text, body.title)
    except ValueError as e:
        raise HTTPException(422, str(e))


@api.get("/notifications")
def notifications():
    return sorted(services.repo.list("notifications"), key=lambda n: n["at"], reverse=True)


@api.post("/notifications/read")
def read_notifications():
    for n in services.repo.list("notifications"):
        n["read"] = True
        services.repo.put("notifications", n["id"], n)
    return {"ok": True}


@api.get("/audit")
def audit():
    return {"valid": services.ctx.verify_audit(), "events": list(reversed(services.repo.list("audit")))[:200]}


@api.post("/demo/reset")
def reset():
    services.reset()
    return {"ok": True}


app.include_router(api)
