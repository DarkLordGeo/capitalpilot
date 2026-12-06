"""Deterministic scenario + API tests for the CapitalPilot demo."""
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.main import app, services
from app.services.loan_service import analyze_offer, annuity_payment

A = "Pay €4.2 million to our supplier in Germany next week. Our bank has a €1 million transfer limit."


@pytest.fixture()
def c():
    services.reset()
    return TestClient(app)


def conv(c):
    return c.post("/api/conversations", json={}).json()["id"]


def test_annuity_known_value():
    assert round(annuity_payment(Decimal(100000), Decimal("0.05") / 12, 360), 2) == Decimal("536.82")


def test_loan_effective_rate_above_nominal_with_fees():
    r = analyze_offer({"principal": "1000000", "currency": "USD", "annual_rate": "0.06", "term_months": 60, "arrangement_fee_pct": "0.02", "annual_fee": "0", "exit_fee_pct": "0"})
    assert Decimal(r["effective_annual_rate"]) > Decimal("0.0617")


def test_scenario_a_flow(c):
    cid = conv(c)
    r = c.post(f"/api/conversations/{cid}/messages", json={"text": A}).json()
    op = r["operation"]
    assert op["status"] == "needs_input"
    assert {q["id"] for q in op["questions"]} >= {"beneficiary_id", "limit_basis"}
    r = c.post(f"/api/conversations/{cid}/messages", json={"operation_id": op["id"], "answers": {"beneficiary_id": "ben-rheinwerk", "limit_basis": "per_transaction", "date": "2026-12-14"}}).json()
    op = r["operation"]
    assert op["status"] == "ready"
    opts = next(b for b in op["blocks"] if b["type"] == "options")["items"]
    assert opts[0]["id"] == "limit_exception" and any(o["id"] == "instalments" and o.get("available") is False for o in opts)
    xml = c.get(f"/api/artifacts/{op['artifacts'][0]['id']}").text
    assert "<InstdAmt Ccy=\"EUR\">4200000.00</InstdAmt>" in xml and "SIMULATED" in xml
    apr = c.post(f"/api/operations/{op['id']}/submit", json={}).json()["approval_id"]
    assert c.post(f"/api/approvals/{apr}/decision", json={"user_id": "u-daniel", "decision": "approve"}).status_code == 409  # wrong order
    assert c.post(f"/api/approvals/{apr}/decision", json={"user_id": "u-priya", "decision": "approve"}).json()["status"] == "pending"
    assert c.post(f"/api/approvals/{apr}/decision", json={"user_id": "u-daniel", "decision": "approve"}).json()["status"] == "approved"
    assert c.get(f"/api/operations/{op['id']}").json()["status"] == "approved"
    assert c.get("/api/health").json()["audit_chain_valid"]


@pytest.mark.parametrize("text,kind", [
    ("Compare these three corporate loan offers for $25 million.", "loan_comparison"),
    ("Analyze our current liquidity and tell me whether we can cover our upcoming obligations.", "treasury_analysis"),
    ("Estimate the cost of converting €2 million into USD.", "fx_analysis"),
])
def test_other_scenarios(c, text, kind):
    op = c.post(f"/api/conversations/{conv(c)}/messages", json={"text": text}).json()["operation"]
    assert op["kind"] == kind and op["status"] in ("ready", "completed")
    assert all(a["status"] != "failed" for a in op["activity"])


def test_deterministic_fx(c):
    a = c.post(f"/api/conversations/{conv(c)}/messages", json={"text": "Estimate the cost of converting €2 million into USD."}).json()["operation"]
    assert any("2,166,050.68" in row for b in a["blocks"] if b["type"] == "kv" for row in map(str, b["items"]))


def test_validation_errors(c):
    assert c.post("/api/conversations/NOPE/messages", json={"text": "hi"}).status_code == 404
    assert c.post(f"/api/conversations/{conv(c)}/messages", json={"text": ""}).status_code == 422
    assert c.post("/api/documents/analyze", json={"text": "x"}).status_code == 422
