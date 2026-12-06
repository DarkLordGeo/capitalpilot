"""SQLite document store (one table, JSON documents per collection)."""
from __future__ import annotations

import json
import sqlite3
import threading
from typing import Any


class SQLiteRepository:
    def __init__(self, path: str = ":memory:"):
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.execute("CREATE TABLE IF NOT EXISTS docs (collection TEXT, id TEXT, seq INTEGER, data TEXT, PRIMARY KEY (collection, id))")
        self._db.execute("CREATE TABLE IF NOT EXISTS counters (prefix TEXT PRIMARY KEY, value INTEGER)")
        self._db.commit()

    def get(self, collection: str, id: str) -> dict | None:
        with self._lock:
            row = self._db.execute("SELECT data FROM docs WHERE collection=? AND id=?", (collection, id)).fetchone()
            return json.loads(row[0]) if row else None

    def list(self, collection: str) -> list[dict]:
        with self._lock:
            rows = self._db.execute("SELECT data FROM docs WHERE collection=? ORDER BY seq", (collection,)).fetchall()
            return [json.loads(r[0]) for r in rows]

    def put(self, collection: str, id: str, doc: dict) -> dict:
        with self._lock:
            existing = self._db.execute("SELECT seq FROM docs WHERE collection=? AND id=?", (collection, id)).fetchone()
            if existing:
                seq = existing[0]
            else:
                seq = (self._db.execute("SELECT COALESCE(MAX(seq),0)+1 FROM docs WHERE collection=?", (collection,)).fetchone()[0])
            self._db.execute("INSERT OR REPLACE INTO docs VALUES (?,?,?,?)", (collection, id, seq, json.dumps(doc, default=str)))
            self._db.commit()
            return doc

    def delete(self, collection: str, id: str) -> None:
        with self._lock:
            self._db.execute("DELETE FROM docs WHERE collection=? AND id=?", (collection, id))
            self._db.commit()

    def next_id(self, prefix: str) -> str:
        with self._lock:
            row = self._db.execute("SELECT value FROM counters WHERE prefix=?", (prefix,)).fetchone()
            v = (row[0] if row else 1000) + 1
            self._db.execute("INSERT OR REPLACE INTO counters VALUES (?,?)", (prefix, v))
            self._db.commit()
            return f"{prefix}-{v}"

    def reset(self, seed: dict[str, list[dict]]) -> None:
        with self._lock:
            self._db.execute("DELETE FROM docs")
            self._db.execute("DELETE FROM counters")
            for collection, docs in seed.items():
                for i, d in enumerate(docs):
                    self._db.execute("INSERT INTO docs VALUES (?,?,?,?)", (collection, d["id"], i + 1, json.dumps(d, default=str)))
            self._db.commit()
