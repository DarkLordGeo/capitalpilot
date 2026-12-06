"""Agent Orchestrator: interprets the request, selects skills, runs them, and composes an operation.
It coordinates only — calculations live in services, wrapped by skills."""
from __future__ import annotations

import csv
import io
import json
from datetime import date

from app.agent.interpreter import extract
from app.core.money import D, fmt, fmt_short, pct, q
from app.services.container import Services
from app.skills import analysis_skills, payment_planning, workflow_skills  # noqa: F401 — registers skills
from app.skills.base import SkillResult, registry

DISCLAIMER = "Demo environment: fictional data, simulated bank connections and compliance checks. No real transaction is executed."

EXAMPLES = [
    {"id": "A", "title": "High-value international payment", "prompt": "Pay €4.2 million to our supplier in Germany next week. Our bank has a €1 million transfer limit."},
    {"id": "B", "title": "Corporate loan comparison", "prompt": "Compare these three corporate loan offers for $25 million."},
    {"id": "C", "title": "Treasury & liquidity", "prompt": "Analyze our current liquidity and tell me whether we can cover our upcoming obligations."},
    {"id": "D", "title": "FX conversion cost", "prompt": "Estimate the cost of converting €2 million into USD."},
]


class Orchestrator:
    def __init__(self, s: Services):
        self.s = s

    # ------------------------------------------------------------------ public
    def handle(self, conversation_id: str, text: str, user_id: str, answers: dict | None = None, operation_id: str | None = None) -> dict:
        conv = self.s.repo.get("conversations", conversation_id)
        if not conv:
            raise LookupError("Conversation not found")
        text = (text or "").strip()
        if answers and operation_id:
            op = self.s.repo.get("operations", operation_id)
            if not op:
                raise LookupError("Operation not found")
            if op["status"] not in ("needs_input", "ready"):
                raise ValueError(f"Operation is {op['status']} and can no longer be changed")
            entities = {**op["entities"], **{k: v for k, v in answers.items() if v}}
            intent = op["kind"]
            user_msg = "Answered: " + ", ".join(self._answer_label(op, k, v) for k, v in answers.items())
        else:
            if not text:
                raise ValueError("Message is empty")
            parsed = extract(text)
            intent, entities = parsed["intent"], parsed["entities"]
            op = None
            user_msg = text

        self._add_message(conv, {"role": "user", "text": user_msg, "at": self.s.ctx.now_iso()})
        if conv["title"] == "New conversation":
            conv["title"] = (text or user_msg)[:60]

        if intent is None:
            reply = {"role": "assistant", "at": self.s.ctx.now_iso(), "operation_id": None,
                     "text": "I couldn't map that to a supported operation yet. I can plan payments, compare loan offers, analyze liquidity, price FX conversions and analyze financial documents. Try one of the examples.",
                     "suggestions": [e["prompt"] for e in EXAMPLES]}
            self._add_message(conv, reply)
            self.s.repo.put("conversations", conv["id"], conv)
            return {"message": reply, "operation": None}

        op = op or {"id": self.s.repo.next_id("OP"), "conversation_id": conv["id"], "kind": intent, "created_at": self.s.ctx.now_iso(),
                    "created_by": user_id, "request": text}
        op.update(entities=entities, updated_at=self.s.ctx.now_iso(), activity=[], blocks=[], questions=[], artifacts=op.get("artifacts", []),
                  extracted=[], risk=None, disclaimer=DISCLAIMER, actions=[])
        handler = {"payment": self._payment, "loan_comparison": self._loans, "treasury_analysis": self._treasury,
                   "fx_analysis": self._fx, "document_analysis": self._documents}[intent]
        reply_text = handler(op, user_id)
        self.s.repo.put("operations", op["id"], op)
        self.s.ctx.audit(user_id, "operation.analyzed", {"operation_id": op["id"], "kind": intent, "status": op["status"],
                                                         "skills": [a["skill_id"] for a in op["activity"]]})
        reply = {"role": "assistant", "at": self.s.ctx.now_iso(), "operation_id": op["id"], "text": reply_text}
        self._add_message(conv, reply)
        if op["id"] not in conv["operation_ids"]:
            conv["operation_ids"].append(op["id"])
        self.s.repo.put("conversations", conv["id"], conv)
        return {"message": reply, "operation": op}

    # ------------------------------------------------------------------ helpers
    def _add_message(self, conv, m):
        conv["messages"].append(m)
        conv["updated_at"] = m["at"]

    def _answer_label(self, op, k, v):
        for q_ in op.get("questions", []):
            if q_["id"] == k:
                for o in q_["options"]:
                    if o["value"] == v:
                        return o["label"]
        return str(v)

    def _run(self, op: dict, skill_id: str, inp: dict) -> SkillResult:
        cls = registry.get(skill_id)
        res = cls(self.s).execute(inp)
        op["activity"].append({"skill_id": skill_id, "name": cls.name, "status": res.status, "summary": res.summary,
                               "duration_ms": res.duration_ms, "error": res.error, "input": _trim(inp), "output": _trim(res.output)})
        return res

    def _skip(self, op, skill_id, reason):
        cls = registry.get(skill_id)
        op["activity"].append({"skill_id": skill_id, "name": cls.name, "status": "skipped", "summary": reason, "duration_ms": 0, "error": None, "input": {}, "output": {}})

    def _artifact(self, op: dict, filename: str, content: str, mime: str, kind: str) -> dict:
        art = {"id": self.s.repo.next_id("ART"), "operation_id": op["id"], "filename": filename, "mime": mime, "kind": kind,
               "size": len(content.encode()), "content": content, "simulated": True, "created_at": self.s.ctx.now_iso()}
        self.s.repo.put("artifacts", art["id"], art)
        op["artifacts"] = [a for a in op["artifacts"] if a["kind"] != kind] + [{k: v for k, v in art.items() if k != "content"}]
        return art

    # ------------------------------------------------------------------ Scenario A
    def _payment(self, op: dict, user_id: str) -> str:
        e = op["entities"]
        if not e.get("amount") or not e.get("currency"):
            op.update(status="needs_input", title="Payment request")
            op["questions"] = [{"id": "amount", "question": "What amount and currency should be paid?", "options": [], "blocking": True, "free_text": True}]
            return "I need the payment amount and currency to plan this."
        plan_res = self._run(op, "payment_planning", e)
        if plan_res.status == "failed":
            op.update(status="failed", title="Payment request")
            return f"Payment planning failed: {plan_res.error}"
        p = plan_res.output
        ben, acct, bank, lim = p["beneficiary"], p["account"], p["bank"], p["limits"]
        op["title"] = f"Pay {fmt_short(p['amount'], p['currency'])} to {ben['name'] if ben else 'supplier'}"
        op["extracted"] = [
            {"label": "Amount", "value": fmt(p["amount"], p["currency"]), "source": "request"},
            {"label": "Beneficiary country", "value": e.get("country") or (ben or {}).get("country") or "—", "source": "request" if e.get("country") else "master data"},
            {"label": "Beneficiary", "value": ben["name"] if ben else "Not confirmed", "source": "master data" if ben else "missing"},
            {"label": "Requested date", "value": f"{p['execution_date']} — {p['date_basis']}", "source": "request" if e.get("date") or e.get("date_phrase") else "assumption"},
            {"label": "Stated bank limit", "value": fmt(lim["stated"]["amount"], lim["stated"]["currency"]) if lim["stated"] else "—", "source": "request"},
            {"label": "Limit basis", "value": {"per_transaction": "Per transaction", "per_day": "Per day", "authority": "Signing authority"}.get(lim["basis"] or "", "To confirm"),
             "source": "user answer" if lim["basis"] else "missing"},
        ]
        op["questions"] = p["questions"]

        docs = [d["id"] for d in self.s.docs.for_entity(ben["id"])] if ben else []
        doc_out = None
        if docs:
            r = self._run(op, "document_intelligence", {"document_ids": docs})
            doc_out = r.output if r.status == "completed" else None
        else:
            self._skip(op, "document_intelligence", "No linked documents until the beneficiary is confirmed")

        extra = [{"id": "this", "date": p["execution_date"], "due": p["execution_date"], "description": "This payment (planned)", "amount": p["amount"],
                  "currency": p["currency"], "account_id": acct["id"], "type": "planned_payment", "kind": "this"}]
        tr = self._run(op, "treasury_analysis", {"horizon_days": 30, "extra_outflows": extra}).output
        risk = self._run(op, "risk_assessment", {"kind": "payment", "payment": {"amount": p["amount"], "currency": p["currency"]}, "beneficiary": ben, "account": acct,
                                                  "bank": bank, "projection": tr["projection"], "missing": p["missing"]}).output
        comp = self._run(op, "compliance_simulation", {"beneficiary": ben, "amount_eur": p["amount_eur"]}).output
        appr = self._run(op, "approval_workflow", {"kind": "payment", "amount_eur": p["amount_eur"], "needs_limit_exception": lim["exceeds_per_transaction"] and (lim["basis"] in (None, "per_transaction"))}).output
        op["risk"] = risk

        blocking = [q_ for q_ in p["questions"] if q_["blocking"]]
        # Funding need on the debit account
        series = tr["projection"]["series"]
        low = min(series, key=lambda x: D(x[acct["id"]]))
        buffer = D(self.s.ctx.company["liquidity_buffer"]["amount"]) if acct["currency"] == "EUR" else D(0)
        funding = q(buffer - D(low[acct["id"]]), acct["currency"]) if D(low[acct["id"]]) < buffer else None

        # ---- blocks
        op["blocks"].append({"type": "kv", "title": "Mock bank constraints", "items": [
            ["Debit account", f"{acct['name']} · {acct.get('iban') or acct.get('account_number')}"],
            ["Institution", f"{bank['name']} ({bank['connection']}, {bank['status']})"],
            ["Per-transaction limit", fmt(lim["per_transaction"]["amount"], lim["per_transaction"]["currency"])],
            ["Daily limit", fmt(lim["daily"]["amount"], lim["daily"]["currency"])],
            ["Your stated limit", (fmt(lim["stated"]["amount"], lim["stated"]["currency"]) + (" — matches the bank's per-transaction limit" if lim["stated_matches_profile"] == "per_transaction" else " — differs from bank profile")) if lim["stated"] else "—"],
            ["Limit exception", f"Available · {bank['limit_exception'].get('lead_time_business_days')} business day lead time" if bank.get("limit_exception", {}).get("available") else "Not offered"],
            ["Cut-off", bank["cutoff"]],
        ]})
        if lim["exceeds_per_transaction"] or lim["exceeds_daily"]:
            op["blocks"].append({"type": "options", "title": "How to stay within the bank's controls", "items": lim["options"]})
        steps = []
        steps.append({"title": "Confirm beneficiary and invoice", "status": "blocked" if not ben else "done",
                      "detail": f"{ben['name']} matched; invoice RW-2026-1187 for {fmt(p['amount'], p['currency'])}, due 16 Dec 2026." if ben and ben["id"] == "ben-rheinwerk" else (f"{ben['name']} confirmed from master data." if ben else "Choose the supplier.")})
        if funding:
            usd = self.s.fx.convert(funding, acct["currency"], "USD")
            steps.append({"title": f"Fund {acct['name']} with {fmt(funding, acct['currency'])} before {low['date']}", "status": "todo",
                          "detail": f"Projected low point {fmt(low[acct['id']], acct['currency'])} on {low['date']} vs {fmt(buffer, 'EUR')} buffer. E.g. sell ~{fmt(usd, 'USD')} from USD Treasury (check FX first)."})
        if lim["exceeds_per_transaction"]:
            steps.append({"title": f"Request one-off limit exception from {bank['name']} by {lim['exception_request_by']}", "status": "todo",
                          "detail": bank["limit_exception"].get("requires", "") + " — covered by policy POL-LIMIT."})
        steps.append({"title": "Internal approvals", "status": "todo", "detail": " → ".join(f"{s_['user_name']} ({s_['title']})" for s_ in appr["steps"])})
        steps.append({"title": f"Release pain.001 before {bank['cutoff']} on {p['execution_date']}", "status": "todo", "detail": "Simulated channel. Single instruction, high priority."})
        steps.append({"title": "Track bank confirmation and reconcile", "status": "todo", "detail": "Match debit on statement to invoice RW-2026-1187."})
        op["blocks"].append({"type": "steps", "title": "Execution plan", "items": steps})
        op["blocks"].append({"type": "chart", "title": f"{acct['name']}: projected balance incl. this payment", "chart": "area",
                             "data": [{"x": pt["date"][5:], "value": float(D(pt[acct["id"]]))} for pt in series], "series": [{"key": "value", "label": acct["name"]}],
                             "unit": acct["currency"], "reference": float(buffer) if buffer else None})
        op["blocks"].append({"type": "compliance", "title": "Compliance screening (simulated)", **comp, "beneficiary": ben["name"] if ben else None})
        op["blocks"].append({"type": "risks", "title": "Risk assessment", **risk})
        if doc_out:
            op["blocks"].append({"type": "clauses", "title": "Relevant document terms", "items": [c for d in doc_out["documents"] for c in d["key_obligations"]][:6]})
        op["blocks"].append({"type": "approvals", "title": "Required approvals", "policies": appr["policies"], "steps": appr["steps"]})

        if blocking:
            self._skip(op, "payment_generation", "Waiting for: " + ", ".join(p["missing"]))
            op["status"] = "needs_input"
            return (f"I've planned {fmt(p['amount'], p['currency'])} but need {len(blocking)} answer(s) before I can generate the payment file. "
                    f"The amount exceeds {bank['name']}'s per-transaction limit, so the plan routes it through a limit exception — not by splitting it.")

        pay = self.s.repo.get("payments", op.get("payment_id") or "") or {"id": self.s.repo.next_id("PAY")}
        pay.update(operation_id=op["id"], beneficiary=ben, amount=p["amount"], currency=p["currency"], amount_eur=p["amount_eur"], account_id=acct["id"],
                   execution_date=p["execution_date"], status="draft", reference="RW-2026-1187" if ben["id"] == "ben-rheinwerk" else pay["id"],
                   remittance="Invoice RW-2026-1187 / PO-MG-55120" if ben["id"] == "ben-rheinwerk" else None, simulated=True, created_at=self.s.ctx.now_iso())
        self.s.repo.put("payments", pay["id"], pay)
        op["payment_id"] = pay["id"]
        gen = self._run(op, "payment_generation", {"payment": pay, "account": acct, "bank": bank})
        if gen.status == "completed":
            self._artifact(op, gen.output["filename"], gen.output["content"], "application/xml", "pain001")
        plan_md = _plan_markdown(op, p, steps, risk, comp, appr)
        self._artifact(op, f"{pay['id']}_execution_plan_SIMULATED.md", plan_md, "text/markdown", "plan")
        op["status"] = "ready"
        op["actions"] = [{"id": "submit", "label": "Submit for approval"}]
        high = [f for f in risk["findings"] if f["severity"] == "high"]
        return (f"Plan ready for {fmt(p['amount'], p['currency'])} to {ben['name']} on {p['execution_date']}. "
                f"It needs a one-off limit exception and {len(appr['steps'])} sign-offs; {len(high)} high risk finding(s) to address. The pain.001 file is generated as a simulated draft.")

    # ------------------------------------------------------------------ Scenario B
    def _loans(self, op: dict, user_id: str) -> str:
        offers = self.s.repo.list("loan_offers")
        e = op["entities"]
        if e.get("principal"):
            offers = [o for o in offers if D(o["principal"]) == D(e["principal"]) and (not e.get("currency") or o["currency"] == e["currency"])] or offers
        doc = self._run(op, "document_intelligence", {"document_ids": [o["document_id"] for o in offers]})
        res = self._run(op, "loan_analysis", {"offer_ids": [o["id"] for o in offers]})
        if res.status != "completed":
            op.update(status="failed", title="Loan comparison")
            return f"Loan analysis failed: {res.error}"
        r = res.output
        ccy = offers[0]["currency"]
        op["title"] = f"Compare {len(offers)} loan offers · {fmt_short(offers[0]['principal'], ccy)}"
        op["extracted"] = [{"label": "Facility size", "value": fmt(offers[0]["principal"], ccy), "source": "request" if e.get("principal") else "offers on file"},
                           {"label": "Offers", "value": ", ".join(o["lender"] for o in offers), "source": "term sheets"},
                           {"label": "Tenor", "value": f"{offers[0]['term_months']} months", "source": "term sheets"}]
        rows = []
        for x in r["ranked"]:
            o, rr = x["offer"], x["result"]
            rows.append([o["lender"], pct(o["annual_rate"]), f"{o['term_months']}m" + (f" ({o['grace_months']}m IO)" if o["grace_months"] else ""),
                         fmt(rr["monthly_payment"], ccy), fmt(rr["total_interest"], ccy), fmt(rr["total_fees"], ccy), fmt(rr["total_repayment"], ccy),
                         pct(rr["effective_annual_rate"], 3), f"+{x['fee_drag_bps']} bps"])
        op["blocks"].append({"type": "table", "title": "Offer comparison (ranked by effective annual rate)", "highlight": 0,
                             "columns": ["Lender", "Nominal", "Tenor", "Monthly payment", "Total interest", "Total fees", "Total repayment", "Effective rate", "Fee drag"], "rows": rows,
                             "numeric": [3, 4, 5, 6, 7, 8]})
        best = r["ranked"][0]
        cheapest = next(x for x in r["ranked"] if x["offer"]["id"] == r["lowest_total_cost_id"])
        nominal = next(x for x in r["ranked"] if x["offer"]["id"] == r["lowest_nominal_id"])
        op["blocks"].append({"type": "chart", "title": "Outstanding balance by month", "chart": "line", "unit": ccy,
                             "series": [{"key": x["offer"]["id"], "label": x["offer"]["lender"]} for x in r["ranked"]],
                             "data": [{"x": str(i), **{x["offer"]["id"]: float(D(x["result"]["schedule"][i - 1]["balance"]) if i else D(x["offer"]["principal"])) for x in r["ranked"]}}
                                      for i in range(0, offers[0]["term_months"] + 1, 3)]})
        rec = [
            f"Lowest effective annual rate: {best['offer']['lender']} at {pct(best['result']['effective_annual_rate'], 3)} — interest-only first year eases near-term cash flow but keeps more debt outstanding for longer.",
            f"Lowest total cost: {cheapest['offer']['lender']} at {fmt(cheapest['result']['total_cost'], ccy)} interest + fees.",
            f"Lowest headline rate is not cheapest: {nominal['offer']['lender']} ({pct(nominal['offer']['annual_rate'])}) carries {fmt(nominal['result']['total_fees'], ccy)} of fees, adding {nominal['fee_drag_bps']} bps; it also has the tightest covenants.",
        ]
        op["blocks"].append({"type": "callout", "tone": "info", "title": "Recommendation", "text": " ".join(rec[:2]) + " If preserving liquidity in year one matters most, choose "
                             + best["offer"]["lender"] + "; if minimizing total cost matters most, choose " + cheapest["offer"]["lender"] + ". " + rec[2]})
        op["blocks"].append({"type": "kv", "title": "Assumptions", "items": [
            ["Interest", "Fixed rates, monthly compounding, 30/360-style monthly periods"],
            ["Arrangement / upfront fees", "Deducted at drawdown; included in effective rate"],
            ["Annual fees", "Charged in months 1, 13, 25, 37, 49"],
            ["Exit fee", "Charged at maturity (Pacific Crest 0.50%)"],
            ["Effective annual rate", "IRR of net proceeds vs. all payments, annualized"],
            ["Source", "Fictional term sheets on file (document intelligence)"],
        ]})
        op["blocks"].append({"type": "table", "title": "Covenants", "columns": ["Lender", "Covenant"], "rows": [[o["lender"], o["covenants"]] for o in offers]})
        csv_rows = [["lender", "nominal_rate", "term_months", "monthly_payment", "total_interest", "total_fees", "total_repayment", "effective_annual_rate"]]
        for x in r["ranked"]:
            o, rr = x["offer"], x["result"]
            csv_rows.append([o["lender"], o["annual_rate"], o["term_months"], rr["monthly_payment"], rr["total_interest"], rr["total_fees"], rr["total_repayment"], rr["effective_annual_rate"]])
        self._artifact(op, f"{op['id']}_loan_comparison_SIMULATED.csv", _csv(csv_rows), "text/csv", "loan_csv")
        sched = [["lender", "period", "interest", "principal", "fees", "payment", "balance"]]
        for x in r["ranked"]:
            for s_ in x["result"]["schedule"]:
                sched.append([x["offer"]["lender"], s_["period"], s_["interest"], s_["principal"], s_["fees"], s_["payment"], s_["balance"]])
        self._artifact(op, f"{op['id']}_amortization_schedules_SIMULATED.csv", _csv(sched), "text/csv", "loan_schedules")
        appr = self._run(op, "approval_workflow", {"kind": "financing", "amount_eur": str(self.s.fx.to_eur(offers[0]["principal"], ccy))}).output
        op["blocks"].append({"type": "approvals", "title": "Approval to accept an offer", "policies": appr["policies"], "steps": appr["steps"]})
        op["status"] = "ready"
        op["selected_offer"] = best["offer"]["id"]
        op["actions"] = [{"id": "submit", "label": f"Request approval: {best['offer']['lender']}", "offer_id": best["offer"]["id"]},
                         {"id": "submit", "label": f"Request approval: {cheapest['offer']['lender']}", "offer_id": cheapest["offer"]["id"]}] if cheapest is not best else \
                        [{"id": "submit", "label": f"Request approval: {best['offer']['lender']}", "offer_id": best["offer"]["id"]}]
        return (f"{best['offer']['lender']} has the lowest effective rate ({pct(best['result']['effective_annual_rate'])}); {cheapest['offer']['lender']} has the lowest total cost "
                f"({fmt_short(cheapest['result']['total_cost'], ccy)}). {nominal['offer']['lender']}'s low headline rate is offset by fees.")

    # ------------------------------------------------------------------ Scenario C
    def _treasury(self, op: dict, user_id: str) -> str:
        tr = self._run(op, "treasury_analysis", {"horizon_days": 45}).output
        risk = self._run(op, "risk_assessment", {"kind": "liquidity", "projection": tr["projection"], "positions": tr["positions"]}).output
        op["risk"] = risk
        op["title"] = "Liquidity & obligations · 45 days"
        op["extracted"] = [{"label": "Horizon", "value": "45 days", "source": "default"}, {"label": "Scope", "value": "All 3 accounts, group view in EUR", "source": "default"}]
        op["blocks"].append({"type": "table", "title": "Account balances", "numeric": [2, 3, 4],
                             "columns": ["Account", "Bank", "Balance", "Available", "Available (EUR)", "Data as of"],
                             "rows": [[p_["name"], p_["bank"], fmt(p_["balance"], p_["currency"]), fmt(p_["available"], p_["currency"]), fmt(p_["available_eur"], "EUR"),
                                       p_["as_of"][:16].replace("T", " ") + (" ⚠ stale" if p_["stale"] else "")] for p_ in tr["positions"]]})
        op["blocks"].append({"type": "table", "title": "Upcoming obligations & planned payments", "numeric": [2],
                             "columns": ["Due", "Description", "Amount", "From account"],
                             "rows": [[o["date"], o["description"], fmt(o["amount"], o["currency"]), self.s.ctx.account(o["account_id"])["name"]] for o in tr["outflows"]]})
        op["blocks"].append({"type": "table", "title": "Expected receipts", "numeric": [2], "columns": ["Date", "Description", "Amount", "Confidence"],
                             "rows": [[i["date"], i["description"], fmt(i["amount"], i["currency"]), i["confidence"]] for i in tr["inflows"]]})
        series = tr["projection"]["series"]
        op["blocks"].append({"type": "chart", "title": "Projected group liquidity (EUR equivalent)", "chart": "area", "unit": "EUR",
                             "data": [{"x": p_["date"][5:], "value": float(D(p_["total_eur"]))} for p_ in series], "series": [{"key": "value", "label": "Total EUR"}],
                             "reference": float(D(self.s.ctx.company["liquidity_buffer"]["amount"]))})
        accs = self.s.repo.list("accounts")
        op["blocks"].append({"type": "chart", "title": "Projected balance per account (own currency)", "chart": "line", "unit": "",
                             "data": [{"x": p_["date"][5:], **{a["id"]: float(D(p_[a["id"]])) for a in accs}} for p_ in series],
                             "series": [{"key": a["id"], "label": f"{a['name']} ({a['currency']})"} for a in accs]})
        op["blocks"].append({"type": "risks", "title": "Liquidity risks", **risk})
        sf = tr["projection"]["shortfalls"]
        mn = tr["projection"]["min_point"]
        actions = []
        for s_ in sf:
            acc = self.s.ctx.account(s_["account_id"])
            gap = abs(D(s_["amount"]))
            eur = self.s.fx.convert(gap, acc["currency"], "EUR")
            actions.append({"title": f"Cover {acc['name']} before {s_['date']}", "status": "todo",
                            "detail": f"Shortfall {fmt(gap, acc['currency'])} (≈{fmt(eur, 'EUR')}). Transfer from EUR Operating via FX conversion, or bring forward receipts."})
        actions.append({"title": "Refresh Thamesgate balance feed", "status": "todo", "detail": "GBP data is from 4 Dec (simulated incident); confirm before acting."})
        op["blocks"].append({"type": "steps", "title": "Recommended actions", "items": actions})
        rows = [["date", "total_eur"] + [a["id"] for a in accs]] + [[p_["date"], p_["total_eur"]] + [p_[a["id"]] for a in accs] for p_ in series]
        self._artifact(op, f"{op['id']}_cash_projection_SIMULATED.csv", _csv(rows), "text/csv", "projection")
        op["status"] = "completed"
        head = f"Group coverage is {tr['coverage_ratio']}× over 45 days, with a low point of {fmt_short(mn['total_eur'], 'EUR')} on {mn['date']}. "
        if sf:
            first = self.s.ctx.account(sf[0]["account_id"])
            return head + f"However, {len(sf)} account(s) go negative without an internal transfer — first {first['name']} on {sf[0]['date']}. Recommended actions are listed."
        return head + "No account-level shortfalls are projected."

    # ------------------------------------------------------------------ Scenario D
    def _fx(self, op: dict, user_id: str) -> str:
        e = op["entities"]
        e.setdefault("to", "USD" if e.get("from") != "USD" else "EUR")
        res = self._run(op, "fx_analysis", {"amount": e.get("amount", "0"), "from": e.get("from", "EUR"), "to": e["to"]})
        if res.status != "completed":
            op.update(status="failed", title="FX analysis")
            return f"FX analysis failed: {res.error}"
        r = res.output
        frm, to = r["from"], r["to"]
        b = r["best"]
        op["title"] = f"Convert {fmt_short(r['amount'], frm)} → {to}"
        op["extracted"] = [{"label": "Sell", "value": fmt(r["amount"], frm), "source": "request"}, {"label": "Buy", "value": to, "source": "request"}]
        op["blocks"].append({"type": "kv", "title": "Best quote", "items": [
            ["Mock mid rate", f"1 {frm} = {r['mid']} {to}"], ["At mid (no costs)", fmt(r["at_mid"], to)],
            ["Provider", b["provider"]], ["All-in rate", f"1 {frm} = {b['rate']} {to}"], ["Spread", pct(b["spread_pct"])],
            ["Fixed fee", fmt(b["fixed_fee"], "EUR")], ["Estimated cost", fmt(b["total_cost"], to)], ["You receive (est.)", fmt(b["receive"], to)], ["Settlement", b["settlement"]],
        ]})
        op["blocks"].append({"type": "table", "title": "Alternative fictional quotes", "highlight": 0, "numeric": [1, 2, 3, 4, 5, 6],
                             "columns": ["Provider", "Rate", "Spread", "Fee", "Total cost", "You receive", "vs best"],
                             "rows": [[x["provider"], x["rate"], pct(x["spread_pct"]), fmt(x["fixed_fee"], "EUR"), fmt(x["total_cost"], to), fmt(x["receive"], to), fmt(x["vs_best"], to)] for x in r["quotes"]]})
        op["blocks"].append({"type": "chart", "title": f"Cost of conversion by provider ({to})", "chart": "bar", "unit": to,
                             "data": [{"x": x["provider"].split(" (")[0], "value": float(D(x["total_cost"]))} for x in r["quotes"]], "series": [{"key": "value", "label": "Total cost"}]})
        op["blocks"].append({"type": "callout", "tone": "warning", "title": "Simulated rates", "text": "Rates and fees are fictional demo values. A real conversion requires a firm, time-limited quote from the provider."})
        rows = [["provider", "rate", "spread_pct", "fixed_fee_eur", "total_cost", "receive", "vs_best"]] + [[x["provider"], x["rate"], x["spread_pct"], x["fixed_fee"], x["total_cost"], x["receive"], x["vs_best"]] for x in r["quotes"]]
        self._artifact(op, f"{op['id']}_fx_quotes_SIMULATED.csv", _csv(rows), "text/csv", "fx_csv")
        op["status"] = "completed"
        return f"Best estimate: {fmt(b['receive'], to)} via {b['provider']}, costing about {fmt(b['total_cost'], to)} versus the mid rate. The most expensive quote costs {fmt(r['quotes'][-1]['total_cost'], to)}."

    # ------------------------------------------------------------------ Documents
    def _documents(self, op: dict, user_id: str) -> str:
        e = op["entities"]
        ids = [e["document_id"]] if e.get("document_id") else [d["id"] for d in self.s.repo.list("documents")][:2]
        res = self._run(op, "document_intelligence", {"document_ids": ids, "text": e.get("text"), "title": e.get("title")})
        if res.status != "completed":
            op.update(status="failed", title="Document analysis")
            return f"Document analysis failed: {res.error}"
        docs = res.output["documents"]
        op["title"] = "Document analysis · " + ", ".join(d["title"] for d in docs)[:60]
        for d in docs:
            ex = d["extracted"]
            op["blocks"].append({"type": "kv", "title": d["title"], "items": [["Amounts", ", ".join(ex["amounts"]) or "—"], ["Rates", ", ".join(ex["rates"]) or "—"],
                                                                              ["Dates", ", ".join(ex["dates"]) or "—"], ["References", ", ".join(ex["references"]) or "—"]]})
            op["blocks"].append({"type": "clauses", "title": f"Key clauses — {d['title']}", "items": d["clauses"]})
        self._artifact(op, f"{op['id']}_document_extraction_SIMULATED.json", json.dumps(docs, indent=2, ensure_ascii=False), "application/json", "doc_json")
        op["status"] = "completed"
        return f"Extracted terms from {len(docs)} document(s). " + docs[0]["summary"]

    # ------------------------------------------------------------------ submit / approvals
    def submit(self, operation_id: str, user_id: str, offer_id: str | None = None) -> dict:
        op = self.s.repo.get("operations", operation_id)
        if not op:
            raise LookupError("Operation not found")
        if op["status"] != "ready":
            raise ValueError(f"Operation is {op['status']}; only ready operations can be submitted")
        if op["kind"] == "payment":
            pay = self.s.repo.get("payments", op["payment_id"])
            needs_exc = any(b.get("type") == "options" for b in op["blocks"])
            pol = self.s.approvals.policies_for("payment", pay["amount_eur"]) + (self.s.approvals.policies_for("limit_exception", "0") if needs_exc else [])
            wf = self.s.approvals.create(subject_type="payment", subject_id=pay["id"], title=op["title"], amount_display=fmt(pay["amount"], pay["currency"]),
                                         policies=pol, initiator=user_id, operation_id=op["id"])
            pay["status"] = "pending_approval"
            pay["approval_id"] = wf["id"]
            self.s.repo.put("payments", pay["id"], pay)
        elif op["kind"] == "loan_comparison":
            offer = self.s.repo.get("loan_offers", offer_id or op.get("selected_offer"))
            if not offer:
                raise ValueError("Select a loan offer")
            op["selected_offer"] = offer["id"]
            wf = self.s.approvals.create(subject_type="loan_offer", subject_id=offer["id"], title=f"Accept {offer['lender']} {fmt_short(offer['principal'], offer['currency'])} facility",
                                         amount_display=fmt(offer["principal"], offer["currency"]), policies=self.s.approvals.policies_for("financing", "0"),
                                         initiator=user_id, operation_id=op["id"])
        else:
            raise ValueError("This operation does not require approval")
        op.update(status="pending_approval", approval_id=wf["id"], actions=[], updated_at=self.s.ctx.now_iso())
        self.s.repo.put("operations", op["id"], op)
        self.s.ctx.audit(user_id, "operation.submitted", {"operation_id": op["id"], "approval_id": wf["id"]})
        return op

    def on_decision(self, wf: dict) -> None:
        op = self.s.repo.get("operations", wf["operation_id"])
        if not op or wf["status"] == "pending":
            return
        if wf["subject_type"] == "payment":
            pay = self.s.repo.get("payments", wf["subject_id"])
            if wf["status"] == "approved":
                pay["status"] = "approved"
                ack = self.s.bank.submit_payment(pay)
                pay.update(status="accepted_simulated", bank_ack=ack)
                op["status"] = "approved"
            else:
                pay["status"] = "rejected"
                op["status"] = "rejected"
            self.s.repo.put("payments", pay["id"], pay)
        else:
            op["status"] = "approved" if wf["status"] == "approved" else "rejected"
        op["updated_at"] = self.s.ctx.now_iso()
        self.s.repo.put("operations", op["id"], op)


def _csv(rows) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["# SIMULATED — CapitalPilot demo, fictional data"])
    w.writerows(rows)
    return buf.getvalue()


def _trim(v, depth=0):
    """Keep skill I/O inspectable without shipping huge payloads (schedules, XML)."""
    if isinstance(v, dict):
        return {k: ("<omitted>" if k in ("content", "schedule", "series", "text") else _trim(x, depth + 1)) for k, x in v.items()}
    if isinstance(v, list):
        return [_trim(x, depth + 1) for x in v[:12]] + (["…"] if len(v) > 12 else [])
    return v


def _plan_markdown(op, p, steps, risk, comp, appr) -> str:
    ben = p["beneficiary"]
    lines = [f"# Payment execution plan — {op['id']} (SIMULATED)", "", f"> {DISCLAIMER}", "",
             f"- **Amount:** {fmt(p['amount'], p['currency'])} (≈ {fmt(p['amount_eur'], 'EUR')})",
             f"- **Beneficiary:** {ben['name']}, {ben['city']}, {ben['country']} — {ben.get('iban') or ben.get('account_number')}",
             f"- **Debit account:** {p['account']['name']} at {p['bank']['name']}", f"- **Execution date:** {p['execution_date']}", "", "## Steps"]
    lines += [f"{i}. **{s['title']}** — {s['detail']}" for i, s in enumerate(steps, 1)]
    lines += ["", "## Approvals"] + [f"- {s['user_name']} ({s['title']})" for s in appr["steps"]]
    lines += ["", f"## Risk ({risk['level']}, {risk['score']}/100)"] + [f"- [{f['severity']}] {f['category']}: {f['text']}" for f in risk["findings"]]
    lines += ["", f"## Compliance (simulated): {comp['result']}"] + [f"- {f['text']}" for f in comp["flags"]] + [f"- Document required: {d}" for d in comp["documents_required"]]
    return "\n".join(lines) + "\n"
