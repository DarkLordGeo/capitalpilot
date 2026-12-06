import re
from datetime import date, timedelta

SEPA = {"AT","BE","BG","CH","CY","CZ","DE","DK","EE","ES","FI","FR","GB","GR","HR","HU","IE","IS","IT","LI","LT","LU","LV","MC","MT","NL","NO","PL","PT","RO","SE","SI","SK","SM"}


def _mod97(s: str) -> int:
    digits = "".join(str(ord(c) - 55) if c.isalpha() else c for c in s.upper())
    rem = 0
    for ch in digits:
        rem = (rem * 10 + int(ch)) % 97
    return rem


def make_iban(cc: str, bban: str) -> str:
    return f"{cc}{98 - _mod97(bban + cc + '00'):02d}{bban}"


def validate_iban(iban: str) -> tuple[bool, str | None]:
    s = re.sub(r"\s+", "", iban or "").upper()
    if not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]{10,30}", s):
        return False, "Invalid IBAN format"
    if _mod97(s[4:] + s[:4]) != 1:
        return False, "IBAN checksum failed"
    return True, None


def validate_bic(bic: str) -> bool:
    return bool(re.fullmatch(r"[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?", (bic or "").upper()))


def next_business_day(d: date) -> date:
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def add_business_days(d: date, n: int) -> date:
    while n > 0:
        d += timedelta(days=1)
        if d.weekday() < 5:
            n -= 1
    return d
