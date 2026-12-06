"""Decimal-only money helpers. Floats never touch a financial calculation."""
from __future__ import annotations

from decimal import ROUND_HALF_EVEN, Decimal, getcontext

getcontext().prec = 34

MINOR_UNITS = {"JPY": 0, "KRW": 0, "BHD": 3, "KWD": 3, "OMR": 3, "JOD": 3}
SUPPORTED = {"EUR", "USD", "GBP", "CHF", "JPY", "CNY", "TRY", "PLN", "SEK", "NOK", "DKK", "CAD", "AED", "SGD"}
SYMBOL = {"EUR": "€", "USD": "$", "GBP": "£", "JPY": "¥", "CHF": "CHF ", "CNY": "CN¥", "TRY": "₺"}


def D(v) -> Decimal:
    if isinstance(v, Decimal):
        return v
    if isinstance(v, float):
        raise TypeError("Floats are not allowed in financial calculations")
    return Decimal(str(v))


def q(v, ccy: str = "EUR") -> Decimal:
    """Quantize to the currency's minor units."""
    places = MINOR_UNITS.get(ccy, 2)
    return D(v).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_EVEN)


def fmt(amount, ccy: str) -> str:
    v = q(amount, ccy)
    sign = "-" if v < 0 else ""
    places = MINOR_UNITS.get(ccy, 2)
    body = f"{abs(v):,.{places}f}"
    sym = SYMBOL.get(ccy)
    return f"{sign}{sym}{body}" if sym else f"{sign}{ccy} {body}"


def fmt_short(amount, ccy: str) -> str:
    v = abs(D(amount))
    sym = SYMBOL.get(ccy, ccy + " ")
    sign = "-" if D(amount) < 0 else ""
    if v >= 1_000_000:
        s = f"{(v / 1_000_000):.2f}".rstrip("0").rstrip(".")
        return f"{sign}{sym}{s}M"
    if v >= 10_000:
        return f"{sign}{sym}{(v / 1000):.0f}k"
    return fmt(amount, ccy)


def pct(v, places: int = 2) -> str:
    return f"{(D(v) * 100):.{places}f}%"


def money(amount, ccy: str) -> dict:
    """Serializable money value: decimal string + currency."""
    return {"amount": str(q(amount, ccy)), "currency": ccy}
