"""Loan Analysis Service: amortization schedules and all-in effective cost (IRR), Decimal only."""
from __future__ import annotations

from decimal import Decimal

from app.core.money import D, q


def annuity_payment(principal: Decimal, r: Decimal, n: int) -> Decimal:
    if n <= 0:
        raise ValueError("Number of periods must be positive")
    if r == 0:
        return principal / n
    return principal * r / (1 - (1 + r) ** -n)


def npv(rate: Decimal, flows: list[Decimal]) -> Decimal:
    return sum((cf / (1 + rate) ** i for i, cf in enumerate(flows)), Decimal(0))


def irr(flows: list[Decimal]) -> Decimal:
    """Periodic IRR by bisection on [-0.99, 1]; deterministic."""
    if not (any(f > 0 for f in flows) and any(f < 0 for f in flows)):
        raise ValueError("IRR requires a sign change")
    lo, hi = Decimal("-0.99"), Decimal("1")
    f_lo = npv(lo, flows)
    for _ in range(200):
        mid = (lo + hi) / 2
        f_mid = npv(mid, flows)
        if (f_lo < 0) == (f_mid < 0):
            lo, f_lo = mid, f_mid
        else:
            hi = mid
        if hi - lo < Decimal("1e-15"):
            break
    return (lo + hi) / 2


def analyze_offer(o: dict) -> dict:
    """Monthly schedule. Fees: arrangement (upfront % of principal), annual fee (every 12th month), exit fee (% at maturity)."""
    P = D(o["principal"])
    if P <= 0:
        raise ValueError("Principal must be positive")
    r = D(o["annual_rate"]) / 12
    n = int(o["term_months"])
    grace = int(o.get("grace_months", 0))
    if not 0 <= grace < n:
        raise ValueError("Grace period must be shorter than the term")
    upfront = q(P * D(o.get("arrangement_fee_pct", "0")), o["currency"])
    annual_fee = D(o.get("annual_fee", "0"))
    exit_fee = q(P * D(o.get("exit_fee_pct", "0")), o["currency"])
    pay = annuity_payment(P, r, n - grace)

    bal = P
    rows, flows = [], [P - upfront]
    tot_int = tot_fees = Decimal(0)
    tot_fees += upfront
    for k in range(1, n + 1):
        interest = bal * r
        if k <= grace:
            principal = Decimal(0)
        elif k == n:
            principal = bal
        else:
            principal = pay - interest
        fees = (annual_fee if k % 12 == 1 else Decimal(0)) + (exit_fee if k == n else Decimal(0))
        payment = interest + principal + fees
        bal -= principal
        tot_int += interest
        tot_fees += fees
        flows.append(-payment)
        rows.append({"period": k, "interest": str(q(interest)), "principal": str(q(principal)), "fees": str(q(fees)),
                     "payment": str(q(payment)), "balance": str(q(max(bal, Decimal(0))))})
    periodic = irr(flows)
    ear = (1 + periodic) ** 12 - 1
    regular = [D(x["payment"]) - D(x["fees"]) for x in rows]
    return {
        "monthly_payment": str(q(regular[-1])), "first_payment": str(q(regular[0])),
        "total_interest": str(q(tot_int)), "total_fees": str(q(tot_fees)),
        "upfront_fees": str(upfront), "net_proceeds": str(q(P - upfront)),
        "total_repayment": str(q(P + tot_int + tot_fees)),  # principal + interest + all fees
        "total_cost": str(q(tot_int + tot_fees)),
        "effective_annual_rate": str(ear.quantize(Decimal("0.000001"))),
        "nominal_annual_rate": o["annual_rate"],
        "schedule": rows,
    }


def compare_offers(offers: list[dict]) -> dict:
    results = [{"offer": o, "result": analyze_offer(o)} for o in offers]
    ranked = sorted(results, key=lambda x: D(x["result"]["effective_annual_rate"]))
    best = ranked[0]
    lowest_nominal = min(results, key=lambda x: D(x["offer"]["annual_rate"]))
    for x in ranked:
        x["cost_vs_best"] = str(q(D(x["result"]["total_cost"]) - D(best["result"]["total_cost"])))
        x["fee_drag_bps"] = str(((D(x["result"]["effective_annual_rate"]) - ((1 + D(x["offer"]["annual_rate"]) / 12) ** 12 - 1)) * 10000).quantize(Decimal("1")))
    return {"ranked": ranked, "best_id": best["offer"]["id"], "lowest_nominal_id": lowest_nominal["offer"]["id"]}
