"""Document Intelligence: deterministic extraction of financial terms from document text."""
from __future__ import annotations

import re

from app.services.core import AppContext

CLAUSE_KEYWORDS = {
    "payment_terms": r"payable|payment terms|due|net \d+",
    "instalments": r"instal?lments?|partial payments?|single (?:transfer|payment)|one payment",
    "penalties": r"late payment|penalt|overdue|interest .* per day",
    "fees": r"\bfee\b|fees",
    "covenants": r"covenant|ebitda|minimum liquidity",
    "bank_details": r"bank details|iban|call-back",
    "liability": r"liability",
}


class DocumentIntelligence:
    def __init__(self, ctx: AppContext):
        self.ctx = ctx

    def analyze(self, text: str, title: str = "Document") -> dict:
        if not text or len(text.strip()) < 10:
            raise ValueError("Document text is empty")
        amounts = [m.group(0).strip() for m in re.finditer(r"(?:EUR|USD|GBP|€|\$|£)\s?\d{1,3}(?:[,.]\d{3})*(?:\.\d{2})?", text)]
        rates = [m.group(0) for m in re.finditer(r"\d+(?:\.\d+)?\s?%", text)]
        dates = [m.group(0) for m in re.finditer(r"\b\d{1,2}\s(?:January|February|March|April|May|June|July|August|September|October|November|December)\s20\d{2}\b", text)]
        ibans = re.findall(r"\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b", text)
        refs = re.findall(r"\b(?:PO|MSA|RW|INV|LE)-[A-Z0-9-]{3,}\b", text)
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        clauses = []
        for key, pat in CLAUSE_KEYWORDS.items():
            for l in lines:
                if re.search(pat, l, re.I) and l not in [c["text"] for c in clauses]:
                    clauses.append({"category": key, "text": l})
        obligations = [c for c in clauses if c["category"] in ("payment_terms", "instalments", "penalties", "covenants", "fees")]
        return {
            "title": title, "simulated": True,
            "extracted": {"amounts": amounts, "rates": rates, "dates": dates, "ibans": ibans, "references": sorted(set(refs))},
            "clauses": clauses, "key_obligations": obligations[:8],
            "summary": f"{len(amounts)} amount(s), {len(rates)} rate(s), {len(dates)} date(s) and {len(clauses)} notable clause(s) found.",
        }

    def for_entity(self, linked: str) -> list[dict]:
        return [d for d in self.ctx.repo.list("documents") if d.get("linked") == linked]
