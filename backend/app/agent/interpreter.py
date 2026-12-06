"""Deterministic request interpreter: intent detection + entity extraction from natural language."""
from __future__ import annotations

import re
from decimal import Decimal

CCY = {"€": "EUR", "eur": "EUR", "euro": "EUR", "euros": "EUR", "$": "USD", "usd": "USD", "dollar": "USD", "dollars": "USD",
       "£": "GBP", "gbp": "GBP", "pound": "GBP", "pounds": "GBP", "chf": "CHF", "cny": "CNY", "try": "TRY"}
MULT = {"k": 1_000, "thousand": 1_000, "m": 1_000_000, "mm": 1_000_000, "mn": 1_000_000, "million": 1_000_000, "bn": 1_000_000_000, "billion": 1_000_000_000}
COUNTRIES = {"germany": "DE", "german": "DE", "china": "CN", "chinese": "CN", "turkey": "TR", "türkiye": "TR", "turkish": "TR",
             "uk": "GB", "united kingdom": "GB", "britain": "GB", "british": "GB", "italy": "IT", "italian": "IT", "netherlands": "NL", "usa": "US", "united states": "US"}

AMOUNT_RE = re.compile(
    r"(?P<sym>[€$£])\s?(?P<n1>\d[\d,]*(?:\.\d+)?)\s?(?P<m1>k|mm|mn|m|bn|million|billion|thousand)?\b"
    r"|(?P<n2>\d[\d,]*(?:\.\d+)?)\s?(?P<m2>k|mm|mn|m|bn|million|billion|thousand)?\s?(?P<w>eur|euros?|usd|dollars?|gbp|pounds?|chf|cny)\b"
    r"|(?P<c3>EUR|USD|GBP|CHF|CNY)\s?(?P<n3>\d[\d,]*(?:\.\d+)?)\s?(?P<m3>k|mm|mn|m|bn|million|billion|thousand)?\b",
    re.I,
)


def find_amounts(text: str) -> list[dict]:
    out = []
    for m in AMOUNT_RE.finditer(text):
        n = m.group("n1") or m.group("n2") or m.group("n3")
        mult = (m.group("m1") or m.group("m2") or m.group("m3") or "").lower()
        cur = m.group("sym") or m.group("w") or m.group("c3")
        val = Decimal(n.replace(",", "")) * MULT.get(mult, 1)
        out.append({"amount": val, "currency": CCY.get(cur.lower(), cur.upper()), "start": m.start(), "end": m.end()})
    return out


def detect_intent(t: str) -> str | None:
    l = t.lower()
    if re.search(r"\b(loan|financing|facility|lender|term sheet)s?\b", l) and re.search(r"\b(compare|offers?|which|best|analy[sz]e)\b", l):
        return "loan_comparison"
    if re.search(r"\b(liquidity|cash position|cash flow|obligations|runway|cover our|treasury)\b", l):
        return "treasury_analysis"
    if re.search(r"\b(convert\w*|conversion|exchang\w*|fx)\b", l) and find_amounts(t):
        return "fx_analysis"
    if re.search(r"\b(analy[sz]e|review|extract|summari[sz]e|read)\b", l) and re.search(r"\b(document|invoice|contract|agreement|term sheet)\b", l):
        return "document_analysis"
    if re.search(r"\b(pay|payment|transfer|wire|remit|send|settle)\b", l) and find_amounts(t):
        return "payment"
    return None


def extract(text: str) -> dict:
    intent = detect_intent(text)
    l = text.lower()
    e: dict = {}
    amounts = find_amounts(text)
    if intent == "payment":
        limit = next((a for a in amounts if re.search(r"limit", text[a["end"]:a["end"] + 30], re.I) or re.search(r"limit (?:of|is)\s*$", text[max(0, a["start"] - 15):a["start"]], re.I)), None)
        main = next((a for a in amounts if a is not limit), None)
        if main:
            e["amount"], e["currency"] = str(main["amount"]), main["currency"]
        if limit:
            e["stated_limit"] = {"amount": str(limit["amount"]), "currency": limit["currency"]}
        for name, cc in sorted(COUNTRIES.items(), key=lambda x: -len(x[0])):
            if re.search(rf"\b{re.escape(name)}\b", l):
                e["country"] = cc
                break
        if "next week" in l:
            e["date_phrase"] = "next week"
        elif "tomorrow" in l:
            e["date_phrase"] = "tomorrow"
        iso = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", text)
        if iso:
            e["date"] = iso.group(1)
        name = re.search(r"\bto\s+([A-Z][\w&.\-]+(?:\s+[A-Z][\w&.\-]+){0,3})", text)
        if name and name.group(1).split()[0].lower() not in ("our", "the", "a"):
            e["beneficiary_name"] = name.group(1)
    elif intent == "fx_analysis":
        if amounts:
            e["amount"], e["from"] = str(amounts[0]["amount"]), amounts[0]["currency"]
        to = re.search(r"\b(?:into|to|in)\s+(usd|eur|gbp|chf|cny|dollars?|euros?|pounds?)\b", l)
        if to:
            e["to"] = CCY.get(to.group(1), to.group(1).upper())
    elif intent == "loan_comparison":
        if amounts:
            e["principal"], e["currency"] = str(amounts[0]["amount"]), amounts[0]["currency"]
    elif intent == "document_analysis":
        for key, doc in (("invoice", "DOC-INV-RW"), ("agreement", "DOC-MSA-RW"), ("contract", "DOC-MSA-RW"), ("atlas", "DOC-TS-ATLAS"), ("pacific", "DOC-TS-PACIFIC"), ("harborview", "DOC-TS-HARBOR")):
            if key in l:
                e["document_id"] = doc
    return {"intent": intent, "entities": e}
