from __future__ import annotations

import json
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Mapping


DATA_DIR = Path(__file__).resolve().parents[1] / "data"
LABELS = {"applicable", "conditional", "not_applicable", "unresolved"}


def load_rules(path: Path | None = None) -> dict[str, Any]:
    """Load the versioned decision rules from JSON."""
    with (path or DATA_DIR / "rules.json").open(encoding="utf-8") as rules_file:
        return json.load(rules_file)


def load_sources(directory: Path | None = None) -> list[dict[str, Any]]:
    """Load source records used for citations and source-status display."""
    source_dir = directory or DATA_DIR / "sources"
    records = []
    for source_path in sorted(source_dir.glob("*.json")):
        with source_path.open(encoding="utf-8") as source_file:
            records.append(json.load(source_file))
    return records


def search_sources(query: str, directory: Path | None = None) -> list[dict[str, Any]]:
    terms = {term.casefold() for term in query.split() if term.strip()}
    matches = []
    for source in load_sources(directory):
        for passage in source.get("passages", []):
            searchable = " ".join(
                str(value) for value in (source.get("title"), passage.get("section"), passage.get("text"), passage.get("note")) if value
            ).casefold()
            if not terms or any(term in searchable for term in terms):
                matches.append({**passage, "title": source["title"], "url": source["url"], "verification_status": source["verification_status"]})
    return matches


def _as_date(value: Any) -> date | None:
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(str(value))
    except ValueError:
        return None


def _rule_by_id(rules: Mapping[str, Any], rule_id: str) -> dict[str, Any]:
    return next(rule for rule in rules["rules"] if rule["id"] == rule_id)


def _requirement(rule: dict[str, Any], label: str, explanation: str) -> dict[str, Any]:
    if label not in LABELS:
        raise ValueError(f"Unsupported requirement label: {label}")
    return {**rule, "label": label, "explanation": explanation, "source_status": "UNVERIFIED"}


def evaluate(facts: Mapping[str, Any], bank_rate: Mapping[str, Any] | None = None, as_of: date | None = None) -> dict[str, Any]:
    """Apply deterministic readiness rules; never submits or predicts an outcome."""
    rules = load_rules()
    requirements: list[dict[str, Any]] = []
    escalations: list[str] = []
    missing: list[str] = []

    size = str(facts.get("enterprise_size") or "").casefold()
    activity = str(facts.get("activity") or "").casefold()
    registration_date = _as_date(facts.get("udyam_registration_date"))
    supply_date = _as_date(facts.get("supply_date"))
    acceptance_date = _as_date(facts.get("acceptance_date"))

    size_rule = _rule_by_id(rules, "supplier-size")
    if not size:
        requirements.append(_requirement(size_rule, "conditional", "Confirm whether the enterprise is micro, small or medium."))
        missing.append("enterprise_size")
    elif size in {"micro", "small"}:
        requirements.append(_requirement(size_rule, "applicable", "The stated size is micro or small; verify it against the official source."))
    elif size == "medium":
        requirements.append(_requirement(size_rule, "not_applicable", "Medium enterprises are outside this route."))
    else:
        requirements.append(_requirement(size_rule, "unresolved", "The enterprise size is not recognized; confirm it."))
        escalations.append("Enterprise size needs clarification.")

    trader_rule = _rule_by_id(rules, "trader-exclusion")
    if activity in {"trader", "retail trader", "wholesale trader", "retail", "wholesale"}:
        requirements.append(_requirement(trader_rule, "not_applicable", "Trading activity is excluded for this route under the cited trader order."))
    elif activity in {"manufacturer", "service"}:
        requirements.append(_requirement(trader_rule, "applicable", "The stated activity is not trading; the trader exclusion does not apply."))
    else:
        requirements.append(_requirement(trader_rule, "conditional", "Confirm whether the activity is manufacturing, services or trading."))
        missing.append("activity")

    registration_rule = _rule_by_id(rules, "udyam-prerequisite")
    registered = facts.get("udyam_registered")
    if registered is False:
        requirements.append(_requirement(registration_rule, "conditional", "Udyam registration is a prerequisite; the journey cannot proceed until registered."))
    elif registered is True:
        requirements.append(_requirement(registration_rule, "applicable", "Udyam registration is stated; confirm the registration record and date."))
        if not registration_date:
            missing.append("udyam_registration_date")
        elif supply_date and registration_date > supply_date:
            after_rule = _rule_by_id(rules, "registration-after-supply")
            requirements.append(_requirement(after_rule, "unresolved", "Registration postdates supply; official clarification is needed."))
            escalations.append("Udyam registration date is after supply; seek official clarification.")
    else:
        requirements.append(_requirement(registration_rule, "conditional", "Confirm whether the supplier has Udyam registration."))
        missing.append("udyam_registered")

    payment_rule = _rule_by_id(rules, "payment-period")
    written_agreement = facts.get("written_agreement")
    agreed_days = facts.get("agreed_days")
    due_date = None
    if not acceptance_date:
        requirements.append(_requirement(payment_rule, "conditional", "Acceptance date is needed to determine the due date."))
        missing.append("acceptance_date")
    elif written_agreement is True and agreed_days is not None:
        if int(agreed_days) < 0:
            requirements.append(_requirement(payment_rule, "unresolved", "Agreed days cannot be negative."))
            escalations.append("Agreed payment term is invalid; confirm the written term.")
        else:
            due_date = acceptance_date + timedelta(days=min(int(agreed_days), 45))
            requirements.append(_requirement(payment_rule, "applicable", f"Written term: {agreed_days} days, capped at 45 days from acceptance."))
    elif written_agreement is False:
        due_date = acceptance_date + timedelta(days=15)
        requirements.append(_requirement(payment_rule, "applicable", "No written agreement stated; the prototype applies 15 days from acceptance."))
    else:
        requirements.append(_requirement(payment_rule, "conditional", "Confirm whether there is a written payment agreement and its agreed days."))
        missing.append("written_agreement")
        if written_agreement is True:
            missing.append("agreed_days")

    if supply_date and acceptance_date and acceptance_date < supply_date:
        escalations.append("Acceptance date is earlier than supply date; resolve the conflicting dates.")
    if not supply_date:
        missing.append("supply_date")
    if not facts.get("supplier_name"):
        missing.append("supplier_name")
    if not facts.get("buyer_name"):
        missing.append("buyer_name")
    if not facts.get("invoice_number") or not facts.get("invoice_date") or amount_is_missing(facts.get("invoice_amount")):
        missing.append("invoice")
    if facts.get("proof_of_delivery") is not True:
        missing.append("proof_of_delivery")

    dispute = str(facts.get("buyer_dispute") or "").strip().casefold()
    if dispute and dispute not in {"none", "no", "no dispute", "not stated"}:
        dispute_rule = _rule_by_id(rules, "dispute")
        requirements.append(_requirement(dispute_rule, "unresolved", "A buyer dispute is reported; this prototype does not decide disputed facts."))
        escalations.append("Buyer dispute requires human or official review.")

    amount = _decimal(facts.get("invoice_amount"))
    paid = _decimal(facts.get("amount_paid")) or Decimal("0")
    if amount is not None and paid > amount:
        escalations.append("Amount paid exceeds invoice amount; resolve the conflicting amounts.")

    evidence_rule = _rule_by_id(rules, "evidence")
    evidence_complete = bool(facts.get("invoice_number") and facts.get("invoice_date") and not amount_is_missing(facts.get("invoice_amount")) and facts.get("proof_of_delivery") is True)
    draft_complete = evidence_complete and bool(facts.get("supplier_name")) and bool(facts.get("buyer_name"))
    requirements.append(_requirement(evidence_rule, "applicable" if evidence_complete else "conditional", "Invoice and delivery proof are stated." if evidence_complete else "The mock draft remains incomplete until invoice details and proof of delivery are confirmed."))

    if missing:
        requirements.append(_requirement(payment_rule, "conditional", "More business facts or evidence are needed before the readiness pack is complete."))
    unresolved = bool(escalations) or any(item["label"] == "unresolved" for item in requirements)
    eligible = size in {"micro", "small"} and activity in {"manufacturer", "service"} and registered is True and registration_date is not None and supply_date is not None
    if unresolved:
        path = "Human or official clarification required"
    elif eligible:
        path = "Prepare a delayed-payment reference pack for MSME ODR / MSEFC review"
    elif size == "medium" or activity in {"trader", "retail trader", "wholesale trader", "retail", "wholesale"}:
        path = "This route is not applicable based on the stated facts"
    else:
        path = "Conditional: complete prerequisites before pathway assessment"

    interest_rule = _rule_by_id(rules, "interest")
    interest = None
    interest_start = due_date + timedelta(days=1) if due_date else None
    if due_date and bank_rate and bank_rate.get("annual_rate_percent") is not None and bank_rate.get("as_of") and bank_rate.get("source_url"):
        outstanding = max(Decimal("0"), (amount or Decimal("0")) - paid)
        interest = _monthly_compound_estimate(outstanding, Decimal(str(bank_rate["annual_rate_percent"])), interest_start, as_of or date.today())
    requirements.append(_requirement(interest_rule, "conditional" if interest is None else "applicable", "No estimate: a dated, sourced RBI bank rate is not configured." if interest is None else "Illustrative estimate only, using the configured dated bank rate; not legal advice."))

    return {
        "rules_version": rules["version"],
        "path": path,
        "requirements": requirements,
        "due_date": due_date.isoformat() if due_date else None,
        "interest_start_date": interest_start.isoformat() if interest_start else None,
        "interest_estimate": str(interest) if interest is not None else None,
        "interest_rate_source": dict(bank_rate) if bank_rate else None,
        "missing": sorted(set(missing)),
        "escalations": escalations,
        "draft_status": "ready for user review" if draft_complete else "incomplete",
        "submission_status": "MOCK - NOT SUBMITTED",
        "effective_note": rules["effective_note"],
    }


def _decimal(value: Any) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def amount_is_missing(value: Any) -> bool:
    return _decimal(value) is None


def _monthly_compound_estimate(principal: Decimal, annual_rate_percent: Decimal, start: date, end: date) -> Decimal:
    months = max(0, (end.year - start.year) * 12 + end.month - start.month)
    if end.day < start.day:
        months = max(0, months - 1)
    monthly_rate = annual_rate_percent * Decimal("3") / Decimal("1200")
    return (principal * ((Decimal("1") + monthly_rate) ** months - Decimal("1"))).quantize(Decimal("0.01"))