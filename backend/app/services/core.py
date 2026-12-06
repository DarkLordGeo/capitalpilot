"""Shared service context: repository access, demo clock, audit trail, notifications."""
from __future__ import annotations

import hashlib
import json
from datetime import date, datetime, timezone

from app.repository.base import Repository
from app.repository.seed import DEMO_TODAY


class AppContext:
    def __init__(self, repo: Repository):
        self.repo = repo

    # --- demo clock -------------------------------------------------------
    @property
    def today(self) -> date:
        return date.fromisoformat(DEMO_TODAY)

    def now_iso(self) -> str:
        # Demo date with real wall-clock time so ordering is natural.
        t = datetime.now(timezone.utc)
        return f"{DEMO_TODAY}T{t.strftime('%H:%M:%S')}Z"

    # --- reference data ---------------------------------------------------
    @property
    def company(self) -> dict:
        return self.repo.get("company", "meridian")

    def bank(self, id: str) -> dict:
        return self.repo.get("banks", id)

    def account(self, id: str) -> dict:
        return self.repo.get("accounts", id)

    def user(self, id: str) -> dict | None:
        return self.repo.get("users", id)

    # --- audit (hash-chained, append-only) --------------------------------
    def audit(self, actor: str, action: str, detail: dict) -> dict:
        chain = self.repo.list("audit")
        prev = chain[-1]["hash"] if chain else "0" * 64
        ev = {"id": f"AUD-{len(chain) + 1:05d}", "at": self.now_iso(), "actor": actor, "action": action, "detail": detail, "prev": prev}
        ev["hash"] = hashlib.sha256(json.dumps(ev, sort_keys=True, default=str).encode()).hexdigest()
        return self.repo.put("audit", ev["id"], ev)

    def verify_audit(self) -> bool:
        prev = "0" * 64
        for ev in self.repo.list("audit"):
            body = {k: v for k, v in ev.items() if k != "hash"}
            if ev["prev"] != prev or hashlib.sha256(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest() != ev["hash"]:
                return False
            prev = ev["hash"]
        return True

    def notify(self, level: str, title: str, body: str, link: str | None = None) -> dict:
        n = {"id": self.repo.next_id("N"), "at": self.now_iso(), "level": level, "title": title, "body": body, "link": link, "read": False}
        return self.repo.put("notifications", n["id"], n)
