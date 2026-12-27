from __future__ import annotations

import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping


DATA_DIR = Path(__file__).resolve().parents[1] / "data"
DB_PATH = Path(os.getenv("PAYVAANI_DB_PATH", str(DATA_DIR / "payvaani.sqlite3")))
FACT_FIELDS = {
    "supplier_name", "enterprise_size", "activity", "udyam_registered",
    "udyam_registration_date", "buyer_name", "supply_date", "acceptance_date",
    "invoice_number", "invoice_date", "invoice_amount", "written_agreement",
    "agreed_days", "amount_paid", "proof_of_delivery", "buyer_dispute",
}
DEFAULT_FACTS = {field: None for field in sorted(FACT_FIELDS)}


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    with _connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS cases (
                id TEXT PRIMARY KEY,
                language TEXT NOT NULL,
                created_at TEXT NOT NULL,
                facts_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS audit_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                case_id TEXT NOT NULL REFERENCES cases(id),
                at TEXT NOT NULL,
                origin TEXT NOT NULL,
                field TEXT NOT NULL,
                old_value TEXT,
                new_value TEXT
            );
            CREATE INDEX IF NOT EXISTS audit_case_time ON audit_events(case_id, id);
            """
        )


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def create_case(language: str = "en-IN") -> dict[str, Any]:
    case = {"id": str(uuid.uuid4()), "language": language, "created_at": _now(), "facts": dict(DEFAULT_FACTS)}
    with _connect() as connection:
        connection.execute(
            "INSERT INTO cases (id, language, created_at, facts_json) VALUES (?, ?, ?, ?)",
            (case["id"], language, case["created_at"], json.dumps(case["facts"])),
        )
        _event(connection, case["id"], "system", "case_created", None, {"language": language})
    return case


def get_case(case_id: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if row is None:
        return None
    return {"id": row["id"], "language": row["language"], "created_at": row["created_at"], "facts": json.loads(row["facts_json"])}


def update_language(case_id: str, language: str) -> dict[str, Any] | None:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
        if row is None:
            return None
        previous = row["language"]
        if previous != language:
            connection.execute("UPDATE cases SET language = ? WHERE id = ?", (language, case_id))
            _event(connection, case_id, "typed", "case_language", previous, language)
            row = connection.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    return {"id": row["id"], "language": row["language"], "created_at": row["created_at"], "facts": json.loads(row["facts_json"])}


def update_facts(case_id: str, updates: Mapping[str, Any], origin: str) -> tuple[dict[str, Any] | None, list[str]]:
    unknown = set(updates) - FACT_FIELDS
    if unknown:
        raise ValueError(f"Unsupported fact fields: {', '.join(sorted(unknown))}")
    with _connect() as connection:
        row = connection.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
        if row is None:
            return None, []
        facts = json.loads(row["facts_json"])
        changed: list[str] = []
        for field, value in updates.items():
            old_value = facts.get(field)
            if old_value != value:
                facts[field] = value
                changed.append(field)
                _event(connection, case_id, origin, field, old_value, value)
        connection.execute("UPDATE cases SET facts_json = ? WHERE id = ?", (json.dumps(facts, ensure_ascii=False), case_id))
        row = connection.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    return {"id": row["id"], "language": row["language"], "created_at": row["created_at"], "facts": facts}, changed


def record_event(case_id: str, origin: str, field: str, value: Any) -> None:
    with _connect() as connection:
        _event(connection, case_id, origin, field, None, value)


def _event(connection: sqlite3.Connection, case_id: str, origin: str, field: str, old: Any, new: Any) -> None:
    connection.execute(
        "INSERT INTO audit_events (case_id, at, origin, field, old_value, new_value) VALUES (?, ?, ?, ?, ?, ?)",
        (case_id, _now(), origin, field, json.dumps(old, ensure_ascii=False), json.dumps(new, ensure_ascii=False)),
    )


def get_audit(case_id: str) -> list[dict[str, Any]]:
    with _connect() as connection:
        rows = connection.execute("SELECT * FROM audit_events WHERE case_id = ? ORDER BY id", (case_id,)).fetchall()
    return [
        {
            "id": row["id"], "at": row["at"], "origin": row["origin"], "field": row["field"],
            "old_value": json.loads(row["old_value"]) if row["old_value"] is not None else None,
            "new_value": json.loads(row["new_value"]) if row["new_value"] is not None else None,
        }
        for row in rows
    ]