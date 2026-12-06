"""FX, Loan, Treasury, Risk, Compliance and Document skills. Each wraps one service; no duplicated logic."""
from typing import Any

from pydantic import BaseModel, Field

from app.core.money import D, fmt, pct, q
from app.skills.base import Skill, registry


# ---------------------------------------------------------------- FX
class FxIn(BaseModel):
    amount: str = Field(pattern=r"^\d+(\.\d+)?$")
    from_ccy: str = Field(alias="from")
    to: str
    model_config = {"populate_by_name": True}


class FxOut(BaseModel):
    amount: str
    from_: str = Field(alias="from")
    to: str
    mid: str
    at_mid: str
    quotes: list[dict]
    best: dict
    model_config = {"populate_by_name": True}


@registry.register
class FxAnalysisSkill(Skill):
    id = "fx_analysis"
    name = "FX Analysis"
    description = "Prices a conversion against mock mid rates and compares fictional providers' spreads and fees."
    Input, Output = FxIn, FxOut

    def run(self, inp):
        if inp.from_ccy == inp.to:
            raise ValueError("Source and target currency are the same")
        r = self.s.fx.compare_quotes(inp.amount, inp.from_ccy, inp.to)
        b = r["best"]
        worst = r["quotes"][-1]
        return r, (f"Best: {b['provider']} delivers {fmt(b['receive'], inp.to)} "
                   f"({fmt(D(worst['receive']) * -1 + D(b['receive']), inp.to)} more than the most expensive quote)."), "completed"


# ---------------------------------------------------------------- Loans
class LoanIn(BaseModel):
    offer_ids: list[str] = Field(min_length=1)


class LoanOut(BaseModel):
    ranked: list[dict]
    best_id: str
    lowest_nominal_id: str
    lowest_total_cost_id: str


@registry.register
class LoanAnalysisSkill(Skill):
    id = "loan_analysis"
    name = "Loan Analysis"
    description = "Builds amortization schedules and computes interest, fees, total repayment and all-in effective annual rate (IRR incl. fees)."
    Input, Output = LoanIn, LoanOut

    def run(self, inp):
        offers = [self.s.ctx.repo.get("loan_offers", i) for i in inp.offer_ids]
        if any(o is None for o in offers):
            raise ValueError("Unknown loan offer")
        r = self.s.loans_compare(offers)
        r["lowest_total_cost_id"] = min(r["ranked"], key=lambda x: D(x["result"]["total_cost"]))["offer"]["id"]
        best = r["ranked"][0]
        return r, f"Lowest effective cost: {best['offer']['lender']} at {pct(best['result']['effective_annual_rate'])} all-in.", "completed"


# ---------------------------------------------------------------- Treasury
class TreasuryIn(BaseModel):
    horizon_days: int = Field(default=45, ge=7, le=120)
    extra_outflows: list[dict] = []


class TreasuryOut(BaseModel):
    positions: list[dict]
    total_eur: str
    available_eur: str
    outflows: list[dict]
    inflows: list[dict]
    projection: dict
    coverage_ratio: str


@registry.register
class TreasuryAnalysisSkill(Skill):
    id = "treasury_analysis"
    name = "Treasury Analysis"
    description = "Aggregates balances across banks, schedules obligations and receipts, and projects daily cash per account and in EUR."
    Input, Output = TreasuryIn, TreasuryOut

    def run(self, inp):
        t = self.s.treasury
        pos = t.positions()
        outs = t.outflows(inp.horizon_days, inp.extra_outflows)
        ins = t.inflows(inp.horizon_days)
        proj = t.projection(inp.horizon_days, inp.extra_outflows)
        fx = self.s.fx
        avail = sum((D(p["available_eur"]) for p in pos), D(0))
        need = sum((fx.to_eur(o["amount"], o["currency"]) for o in outs), D(0))
        rec = sum((fx.to_eur(i["amount"], i["currency"]) for i in ins), D(0))
        cov = (avail + rec) / need if need else D(0)
        out = {"positions": pos, "total_eur": str(q(sum((D(p["balance_eur"]) for p in pos), D(0)))), "available_eur": str(q(avail)),
               "outflows": outs, "inflows": ins, "projection": proj, "coverage_ratio": str(cov.quantize(D("0.01")))}
        s = f"{fmt(avail, 'EUR')} available vs {fmt(need, 'EUR')} due in {inp.horizon_days} days (coverage {cov:.2f}×)"
        if proj["shortfalls"]:
            s += f"; {len(proj['shortfalls'])} account-level shortfall(s) projected"
        return out, s + ".", "completed"


# ---------------------------------------------------------------- Risk
class RiskIn(BaseModel):
    kind: str
    payment: dict | None = None
    beneficiary: dict | None = None
    account: dict | None = None
    bank: dict | None = None
    projection: dict
    positions: list[dict] = []
    missing: list[str] = []


class RiskOut(BaseModel):
    score: int
    level: str
    findings: list[dict]
    simulated: bool


@registry.register
class RiskAssessmentSkill(Skill):
    id = "risk_assessment"
    name = "Risk Assessment"
    description = "Flags unusual amounts versus history, concentration, liquidity shortfalls/buffer breaches, missing information and connectivity issues."
    Input, Output = RiskIn, RiskOut

    def run(self, inp):
        if inp.kind == "payment":
            r = self.s.risk.assess_payment(payment=inp.payment, beneficiary=inp.beneficiary, account=inp.account, projection=inp.projection, missing=inp.missing, bank=inp.bank)
        else:
            r = self.s.risk.assess_liquidity(inp.projection, inp.positions)
        return r, f"Risk {r['level']} (score {r['score']}/100), {len(r['findings'])} finding(s).", "completed"


# ---------------------------------------------------------------- Compliance
class ComplianceIn(BaseModel):
    beneficiary: dict | None
    amount_eur: str | None = None


class ComplianceOut(BaseModel):
    result: str
    simulated: bool
    flags: list[dict]
    documents_required: list[str]
    lists: list[str] = []
    score: int | None = None
    checked: str | None = None
    disclaimer: str | None = None


@registry.register
class ComplianceSimulationSkill(Skill):
    id = "compliance_simulation"
    name = "Compliance Simulation"
    description = "Returns simulated sanctions/PEP screening from fictional lists, documentation requirements and review flags."
    Input, Output = ComplianceIn, ComplianceOut

    def run(self, inp):
        r = self.s.compliance.screen_beneficiary(inp.beneficiary, inp.amount_eur)
        label = {"clear": "No match (simulated)", "review": "Potential match — manual review (simulated)", "not_screened": "Not screened"}[r["result"]]
        return r, f"{label}; {len(r['documents_required'])} document(s) required.", "completed" if r["result"] != "not_screened" else "needs_input"


# ---------------------------------------------------------------- Documents
class DocIn(BaseModel):
    document_ids: list[str] = []
    text: str | None = None
    title: str | None = None


class DocOut(BaseModel):
    documents: list[dict[str, Any]]


@registry.register
class DocumentIntelligenceSkill(Skill):
    id = "document_intelligence"
    name = "Document Intelligence"
    description = "Extracts amounts, rates, dates, references and key clauses (payment terms, instalments, penalties, covenants, fees) from financial documents."
    Input, Output = DocIn, DocOut

    def run(self, inp):
        docs = []
        for i in inp.document_ids:
            d = self.s.ctx.repo.get("documents", i)
            if not d:
                raise ValueError(f"Unknown document {i}")
            docs.append({"id": d["id"], **self.s.docs.analyze(d["text"], d["title"])})
        if inp.text:
            docs.append({"id": "uploaded", **self.s.docs.analyze(inp.text, inp.title or "Uploaded document")})
        if not docs:
            raise ValueError("No document provided")
        n = sum(len(d["clauses"]) for d in docs)
        return {"documents": docs}, f"Analyzed {len(docs)} document(s); {n} notable clause(s).", "completed"
