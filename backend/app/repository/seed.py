"""Deterministic, fictional seed data for Meridian Global. No real customers, banks or accounts."""
from __future__ import annotations

from app.core.validation import make_iban

DEMO_TODAY = "2026-12-07"  # Fixed demo clock (Monday) so every scenario is reproducible.


def build_seed() -> dict[str, list[dict]]:
    company = {
        "id": "meridian", "name": "Meridian Global B.V.", "short": "Meridian Global", "country": "NL",
        "base_currency": "EUR", "lei": "984500DEMO00MERIDN01", "industry": "Industrial components distribution",
        "liquidity_buffer": {"amount": "2000000.00", "currency": "EUR"},
    }
    banks = [
        {"id": "nordhafen", "name": "Nordhafen Bank AG", "country": "DE", "bic": "NRDHDEFFXXX", "status": "connected",
         "connection": "Simulated API", "formats": ["pain.001.001.09"], "cutoff": "15:00 CET",
         "limits": {"per_transaction": {"amount": "1000000.00", "currency": "EUR"}, "daily": {"amount": "2500000.00", "currency": "EUR"}},
         "limit_exception": {"available": True, "lead_time_business_days": 1, "requires": "Signed limit-exception request from two authorized signatories"},
         "high_value_channel": "Urgent TARGET2-style transfer via corporate desk (simulated)",
         "fx": {"spread_pct": "0.0045", "fixed_fee": {"amount": "150.00", "currency": "EUR"}}},
        {"id": "atlas", "name": "Atlas Commercial Bank", "country": "US", "bic": "ATCBUS33XXX", "status": "connected",
         "connection": "Simulated API", "formats": ["pain.001.001.03"], "cutoff": "16:00 ET",
         "limits": {"per_transaction": {"amount": "5000000.00", "currency": "USD"}, "daily": {"amount": "10000000.00", "currency": "USD"}},
         "limit_exception": {"available": True, "lead_time_business_days": 2, "requires": "Relationship manager approval"},
         "fx": {"spread_pct": "0.0030", "fixed_fee": {"amount": "250.00", "currency": "EUR"}}},
        {"id": "thamesgate", "name": "Thamesgate Bank plc", "country": "GB", "bic": "THGTGB2LXXX", "status": "degraded",
         "connection": "Simulated file exchange", "formats": ["pain.001.001.03"], "cutoff": "14:00 GMT",
         "status_note": "Balance feed delayed: last statement received 2026-12-04 (simulated incident)",
         "limits": {"per_transaction": {"amount": "2000000.00", "currency": "GBP"}, "daily": {"amount": "4000000.00", "currency": "GBP"}},
         "limit_exception": {"available": False},
         "fx": {"spread_pct": "0.0060", "fixed_fee": {"amount": "75.00", "currency": "EUR"}}},
    ]
    accounts = [
        {"id": "acc-eur", "name": "EUR Operating", "bank_id": "nordhafen", "currency": "EUR",
         "iban": make_iban("DE", "500105175407324931"), "balance": "6450000.00", "available": "6200000.00", "as_of": "2026-12-07T07:30:00Z"},
        {"id": "acc-usd", "name": "USD Treasury", "bank_id": "atlas", "currency": "USD",
         "account_number": "4410228317", "routing": "026009593", "balance": "3850000.00", "available": "3850000.00", "as_of": "2026-12-07T07:30:00Z"},
        {"id": "acc-gbp", "name": "GBP Collections", "bank_id": "thamesgate", "currency": "GBP",
         "iban": make_iban("GB", "THGT40516231847166"), "balance": "920000.00", "available": "905000.00", "as_of": "2026-12-04T17:00:00Z"},
    ]
    beneficiaries = [
        {"id": "ben-rheinwerk", "name": "Rheinwerk Präzisionsteile GmbH", "country": "DE", "city": "Duisburg", "currency": "EUR",
         "iban": make_iban("DE", "370400440532013000"), "bic": "RHWKDEDDXXX", "category": "Precision components supplier", "verified": True},
        {"id": "ben-lumora", "name": "Lumora Electronics Co., Ltd.", "country": "CN", "city": "Shenzhen", "currency": "USD",
         "account_number": "6222020200118837", "bic": "LMRACNSHXXX", "category": "Electronics supplier", "verified": True},
        {"id": "ben-anadolu", "name": "Anadolu Makina A.Ş.", "country": "TR", "city": "Bursa", "currency": "EUR",
         "iban": make_iban("TR", "0006200012340000062980"), "bic": "ANMKTRISXXX", "category": "Machinery supplier", "verified": True},
        {"id": "ben-brightwater", "name": "Brightwater Logistics Ltd", "country": "GB", "city": "Felixstowe", "currency": "GBP",
         "iban": make_iban("GB", "BRWL60161331926819"), "bic": "BRWLGB22XXX", "category": "Freight & logistics", "verified": True},
        {"id": "ben-vesta", "name": "Vesta Packaging S.p.A.", "country": "IT", "city": "Bologna", "currency": "EUR",
         "iban": make_iban("IT", "X0542811101000000123456"), "bic": "VSTPITMMXXX", "category": "Packaging supplier", "verified": False},
    ]
    tx = [
        ("TX-0911", "2026-06-12", "ben-rheinwerk", "780000.00", "EUR", "acc-eur"),
        ("TX-0934", "2026-07-15", "ben-lumora", "1210000.00", "USD", "acc-usd"),
        ("TX-0952", "2026-08-11", "ben-rheinwerk", "915000.00", "EUR", "acc-eur"),
        ("TX-0967", "2026-08-29", "ben-brightwater", "312000.00", "GBP", "acc-gbp"),
        ("TX-0988", "2026-09-14", "ben-vesta", "146500.00", "EUR", "acc-eur"),
        ("TX-1003", "2026-09-30", "ben-anadolu", "655000.00", "EUR", "acc-eur"),
        ("TX-1021", "2026-10-13", "ben-rheinwerk", "860000.00", "EUR", "acc-eur"),
        ("TX-1040", "2026-10-28", "ben-lumora", "1385000.00", "USD", "acc-usd"),
        ("TX-1058", "2026-11-16", "ben-brightwater", "298500.00", "GBP", "acc-gbp"),
        ("TX-1072", "2026-11-27", "ben-vesta", "152000.00", "EUR", "acc-eur"),
    ]
    transactions = [{"id": i, "date": d, "beneficiary_id": b, "amount": a, "currency": c, "account_id": acc, "status": "settled", "simulated": True}
                    for i, d, b, a, c, acc in tx]
    obligations = [
        {"id": "OBL-1", "due": "2026-12-10", "description": "Payroll — EU entities", "amount": "2150000.00", "currency": "EUR", "account_id": "acc-eur", "type": "payroll"},
        {"id": "OBL-2", "due": "2026-12-15", "description": "Lumora Electronics invoice LE-88412", "amount": "1640000.00", "currency": "USD", "account_id": "acc-usd", "type": "supplier"},
        {"id": "OBL-3", "due": "2026-12-18", "description": "Corporate income tax prepayment", "amount": "1300000.00", "currency": "EUR", "account_id": "acc-eur", "type": "tax"},
        {"id": "OBL-4", "due": "2026-12-22", "description": "Brightwater Logistics Q4 freight", "amount": "1080000.00", "currency": "GBP", "account_id": "acc-gbp", "type": "supplier"},
        {"id": "OBL-5", "due": "2027-01-05", "description": "Term loan installment (existing facility)", "amount": "410000.00", "currency": "USD", "account_id": "acc-usd", "type": "debt"},
    ]
    inflows = [
        {"id": "IN-1", "date": "2026-12-14", "description": "Customer receipts — Nordic distributors", "amount": "1200000.00", "currency": "EUR", "account_id": "acc-eur", "confidence": "high"},
        {"id": "IN-2", "date": "2026-12-21", "description": "UK customer receipts", "amount": "150000.00", "currency": "GBP", "account_id": "acc-gbp", "confidence": "medium"},
        {"id": "IN-3", "date": "2026-12-29", "description": "US customer receipts", "amount": "900000.00", "currency": "USD", "account_id": "acc-usd", "confidence": "medium"},
    ]
    loan_offers = [
        {"id": "LO-ATLAS", "lender": "Atlas Commercial Bank", "principal": "25000000.00", "currency": "USD", "annual_rate": "0.0625", "term_months": 60,
         "structure": "annuity", "grace_months": 0, "arrangement_fee_pct": "0.0100", "annual_fee": "35000.00", "exit_fee_pct": "0",
         "covenants": "Net debt / EBITDA ≤ 3.0x", "document_id": "DOC-TS-ATLAS"},
        {"id": "LO-PACIFIC", "lender": "Pacific Crest Capital", "principal": "25000000.00", "currency": "USD", "annual_rate": "0.0585", "term_months": 60,
         "structure": "annuity", "grace_months": 0, "arrangement_fee_pct": "0.0275", "annual_fee": "60000.00", "exit_fee_pct": "0.0050",
         "covenants": "Net debt / EBITDA ≤ 2.75x; minimum liquidity $5M", "document_id": "DOC-TS-PACIFIC"},
        {"id": "LO-HARBOR", "lender": "Harborview Lending Partners", "principal": "25000000.00", "currency": "USD", "annual_rate": "0.0660", "term_months": 60,
         "structure": "annuity", "grace_months": 12, "arrangement_fee_pct": "0", "annual_fee": "20000.00", "exit_fee_pct": "0",
         "covenants": "Net debt / EBITDA ≤ 3.25x", "document_id": "DOC-TS-HARBOR"},
    ]
    fx_rates = [  # 1 EUR = x
        {"id": "EURUSD", "pair": "EUR/USD", "mid": "1.0850"}, {"id": "EURGBP", "pair": "EUR/GBP", "mid": "0.8550"},
        {"id": "EURCHF", "pair": "EUR/CHF", "mid": "0.9400"}, {"id": "EURCNY", "pair": "EUR/CNY", "mid": "7.8500"},
        {"id": "EURTRY", "pair": "EUR/TRY", "mid": "37.2000"},
    ]
    fx_providers = [
        {"id": "fx-nordhafen", "name": "Nordhafen Bank AG", "spread_pct": "0.0045", "fixed_fee": "150.00", "settlement": "T+0"},
        {"id": "fx-atlas", "name": "Atlas Commercial Bank", "spread_pct": "0.0030", "fixed_fee": "250.00", "settlement": "T+1"},
        {"id": "fx-clearfx", "name": "ClearFX Markets (fictional platform)", "spread_pct": "0.0018", "fixed_fee": "40.00", "settlement": "T+1"},
        {"id": "fx-thamesgate", "name": "Thamesgate Bank plc", "spread_pct": "0.0060", "fixed_fee": "75.00", "settlement": "T+0"},
    ]
    users = [
        {"id": "u-alex", "name": "Alex Morgan", "title": "Treasury Analyst", "roles": ["initiator"]},
        {"id": "u-priya", "name": "Priya Shah", "title": "Group Treasurer", "roles": ["treasurer", "approver"]},
        {"id": "u-daniel", "name": "Daniel Weber", "title": "Chief Financial Officer", "roles": ["cfo", "approver"]},
        {"id": "u-elena", "name": "Elena Rossi", "title": "Chief Executive Officer", "roles": ["ceo", "approver"]},
    ]
    policies = [
        {"id": "POL-PAY-STD", "name": "Standard payment", "applies_to": "payment", "min_eur": "0", "max_eur": "250000", "steps": ["treasurer"]},
        {"id": "POL-PAY-HV", "name": "High-value payment", "applies_to": "payment", "min_eur": "250000", "max_eur": "5000000", "steps": ["treasurer", "cfo"]},
        {"id": "POL-PAY-XL", "name": "Exceptional payment", "applies_to": "payment", "min_eur": "5000000", "max_eur": None, "steps": ["treasurer", "cfo", "ceo"]},
        {"id": "POL-LIMIT", "name": "Bank limit exception request", "applies_to": "limit_exception", "min_eur": "0", "max_eur": None, "steps": ["treasurer", "cfo"]},
        {"id": "POL-DEBT", "name": "New financing", "applies_to": "financing", "min_eur": "0", "max_eur": None, "steps": ["cfo", "ceo"]},
    ]
    screening = [
        {"id": "ben-rheinwerk", "result": "clear", "lists": ["DEMO-SANCTIONS", "DEMO-PEP"], "score": 0, "checked": "2026-12-07T07:31:00Z"},
        {"id": "ben-lumora", "result": "clear", "lists": ["DEMO-SANCTIONS", "DEMO-PEP"], "score": 0, "checked": "2026-12-07T07:31:00Z"},
        {"id": "ben-anadolu", "result": "review", "lists": ["DEMO-SANCTIONS"], "score": 71, "checked": "2026-12-07T07:31:00Z",
         "note": "Fuzzy name similarity (71%) to fictional list entry 'Anadolu Maden Ticaret'. Manual review required."},
        {"id": "ben-brightwater", "result": "clear", "lists": ["DEMO-SANCTIONS", "DEMO-PEP"], "score": 0, "checked": "2026-12-07T07:31:00Z"},
        {"id": "ben-vesta", "result": "clear", "lists": ["DEMO-SANCTIONS", "DEMO-PEP"], "score": 0, "checked": "2026-12-07T07:31:00Z",
         "note": "Beneficiary bank details not yet verified by call-back."},
    ]
    documents = [
        {"id": "DOC-INV-RW", "title": "Rheinwerk invoice RW-2026-1187", "type": "invoice", "linked": "ben-rheinwerk", "date": "2026-11-16",
         "text": "RHEINWERK PRÄZISIONSTEILE GMBH — INVOICE RW-2026-1187\nInvoice date: 16 November 2026\nCustomer: Meridian Global B.V.\nPurchase order: PO-MG-55120\nDescription: CNC-machined gearbox housings, lot 3 of 4 (framework agreement MSA-2025-031)\nAmount due: EUR 4,200,000.00\nPayment terms: 30 days net, due 16 December 2026\nPayment to be made in a single transfer to IBAN on file. Partial payments are not accepted under clause 7.2.\nLate payment interest: 0.04% per day on overdue amounts.\n"},
        {"id": "DOC-MSA-RW", "title": "Rheinwerk framework agreement MSA-2025-031", "type": "contract", "linked": "ben-rheinwerk", "date": "2025-03-02",
         "text": "FRAMEWORK SUPPLY AGREEMENT MSA-2025-031 between Meridian Global B.V. and Rheinwerk Präzisionsteile GmbH.\nTerm: 3 years from 1 April 2025.\nClause 7.1: Invoices are payable within 30 days.\nClause 7.2: Each invoice shall be settled in one payment; instalments require prior written agreement.\nClause 9.4: Supplier bank details may only be changed by signed notice and call-back verification.\nLiability cap: EUR 10,000,000.\n"},
        {"id": "DOC-TS-ATLAS", "title": "Atlas Commercial Bank — term sheet", "type": "term_sheet", "linked": "LO-ATLAS", "date": "2026-11-20",
         "text": "INDICATIVE TERM SHEET — Atlas Commercial Bank\nBorrower: Meridian Global B.V.\nFacility: USD 25,000,000 senior term loan\nTenor: 5 years, monthly annuity repayment\nInterest: 6.25% fixed per annum\nArrangement fee: 1.00% of facility, payable at closing\nAgency fee: USD 35,000 per annum\nFinancial covenant: Net debt / EBITDA not to exceed 3.0x\n"},
        {"id": "DOC-TS-PACIFIC", "title": "Pacific Crest Capital — term sheet", "type": "term_sheet", "linked": "LO-PACIFIC", "date": "2026-11-22",
         "text": "INDICATIVE TERMS — Pacific Crest Capital\nFacility: USD 25,000,000 amortizing term loan\nTenor: 60 months, monthly annuity\nInterest: 5.85% fixed\nUpfront fee: 2.75% of commitment\nMonitoring fee: USD 60,000 per annum\nExit fee: 0.50% of the original principal at final maturity\nCovenants: Net debt / EBITDA max 2.75x; minimum liquidity USD 5,000,000\n"},
        {"id": "DOC-TS-HARBOR", "title": "Harborview Lending Partners — term sheet", "type": "term_sheet", "linked": "LO-HARBOR", "date": "2026-11-25",
         "text": "SUMMARY OF TERMS — Harborview Lending Partners\nAmount: USD 25,000,000\nTenor: 5 years; interest-only for the first 12 months, then monthly annuity over 48 months\nRate: 6.60% fixed\nArrangement fee: none\nAdministration fee: USD 20,000 per annum\nCovenant: Net debt / EBITDA ≤ 3.25x\n"},
    ]
    return {
        "company": [company], "banks": banks, "accounts": accounts, "beneficiaries": beneficiaries, "transactions": transactions,
        "obligations": obligations, "inflows": inflows, "loan_offers": loan_offers, "fx_rates": fx_rates, "fx_providers": fx_providers,
        "users": users, "policies": policies, "screening": screening, "documents": documents,
        "payments": [], "operations": [], "conversations": [], "approvals": [], "artifacts": [], "notifications": [
            {"id": "N-1", "at": "2026-12-07T07:32:00Z", "level": "warning", "title": "Thamesgate balance feed delayed", "body": "GBP balances are from 2026-12-04 (simulated incident).", "read": False},
            {"id": "N-2", "at": "2026-12-07T07:31:00Z", "level": "info", "title": "Daily screening refresh complete", "body": "5 beneficiaries re-screened (simulated). 1 requires review.", "read": False},
        ],
        "audit": [],
    }
