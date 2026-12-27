from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any, Literal

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from evaluate import run_evaluation
from .documents import extract_document
from .explanations import explain_decision
from .extraction import extract_facts
from .rules import evaluate, search_sources
from .storage import create_case, get_audit, get_case, init_db, record_event, update_facts, update_language


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="PayVaani", version="1.0.0", description="Fictional MSME delayed-payment readiness prototype. No submissions are made.", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("PAYVAANI_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["*"],
)


class CreateCase(BaseModel):
    language: Literal["ta-IN", "hi-IN", "en-IN"] = "en-IN"


class LanguageChange(BaseModel):
    language: Literal["ta-IN", "hi-IN", "en-IN"]


class Utterance(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    language: Literal["ta-IN", "hi-IN", "en-IN"] = "en-IN"
    origin: Literal["voice", "typed"] = "voice"


class FactChanges(BaseModel):
    updates: dict[str, Any]
    origin: Literal["voice", "document", "typed"] = "typed"


def _case_or_404(case_id: str) -> dict[str, Any]:
    case = get_case(case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    return case


def _update(case_id: str, updates: dict[str, Any], origin: str) -> tuple[dict[str, Any], list[str]]:
    boolean_fields = {"udyam_registered", "written_agreement", "proof_of_delivery"}
    date_fields = {"udyam_registration_date", "supply_date", "acceptance_date", "invoice_date"}
    amount_fields = {"invoice_amount", "amount_paid"}
    text_limits = {"supplier_name": 160, "enterprise_size": 30, "activity": 40, "buyer_name": 160, "invoice_number": 120, "buyer_dispute": 500}
    for field, value in updates.items():
        if field in boolean_fields and value is not None and not isinstance(value, bool):
            raise HTTPException(status_code=422, detail=f"{field} must be true, false or null")
        if field in date_fields and value is not None:
            try:
                date.fromisoformat(str(value))
            except ValueError as error:
                raise HTTPException(status_code=422, detail=f"{field} must use YYYY-MM-DD") from error
        if field == "agreed_days" and value is not None and (isinstance(value, bool) or not isinstance(value, int) or value < 0):
            raise HTTPException(status_code=422, detail="agreed_days must be a non-negative integer or null")
        if field in text_limits and value is not None and (not isinstance(value, str) or len(value) > text_limits[field]):
            raise HTTPException(status_code=422, detail=f"{field} must be text no longer than {text_limits[field]} characters")
        if field in amount_fields and value is not None:
            try:
                amount = Decimal(str(value))
            except InvalidOperation as error:
                raise HTTPException(status_code=422, detail=f"{field} must be a non-negative amount") from error
            if not amount.is_finite() or amount < 0:
                raise HTTPException(status_code=422, detail=f"{field} must be a non-negative amount")
    try:
        case, changed = update_facts(case_id, updates, origin)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    return case, changed


def _next_question(facts: dict[str, Any], result: dict[str, Any]) -> dict[str, str] | None:
    questions = {
        "supplier_name": "What fictional name should be used for the supplier?",
        "buyer_name": "What fictional name should be used for the buyer?",
        "enterprise_size": "Is the enterprise micro, small or medium?",
        "activity": "Is the supplier a manufacturer, service provider or trader?",
        "udyam_registered": "Does the supplier have Udyam registration?",
        "udyam_registration_date": "What is the Udyam registration date?",
        "supply_date": "When were the goods or services supplied?",
        "acceptance_date": "When did the buyer accept the goods or services?",
        "written_agreement": "Was there a written payment agreement?",
        "agreed_days": "How many days does the written payment term allow?",
        "invoice": "What are the invoice number, date and amount?",
        "proof_of_delivery": "Do you have proof of delivery?",
    }
    for field in result["missing"]:
        if field in questions:
            return {"field": field, "question": questions[field]}
    if result["escalations"]:
        return {"field": "human_review", "question": "This case needs human or official clarification before a route can be assessed."}
    return None


@app.post("/api/cases")
def post_case(request: CreateCase) -> dict[str, Any]:
    return create_case(request.language)


@app.get("/api/cases/{case_id}")
def read_case(case_id: str) -> dict[str, Any]:
    return _case_or_404(case_id)


@app.patch("/api/cases/{case_id}/language")
def patch_language(case_id: str, request: LanguageChange) -> dict[str, Any]:
    case = update_language(case_id, request.language)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    return case


@app.post("/api/cases/{case_id}/utterance")
def post_utterance(case_id: str, request: Utterance) -> dict[str, Any]:
    case = _case_or_404(case_id)
    candidates = extract_facts(request.text, request.language)
    conflicts = {field: {"current": case["facts"].get(field), "proposed": value} for field, value in candidates.items() if case["facts"].get(field) not in (None, value)}
    record_event(case_id, request.origin, "utterance_processed", {"language": request.language, "candidate_fields": sorted(candidates), "conflicting_fields": sorted(conflicts)})
    return {"candidates": candidates, "conflicts": conflicts, "requires_confirmation": True, "message": "Review each proposed value. Nothing has been changed yet."}


@app.patch("/api/cases/{case_id}/facts")
def patch_facts(case_id: str, request: FactChanges) -> dict[str, Any]:
    previous = _case_or_404(case_id)
    before = evaluate(previous["facts"])
    updated, changed_fields = _update(case_id, request.updates, request.origin)
    after = evaluate(updated["facts"])
    return {
        "case": updated,
        "changed_fields": changed_fields,
        "what_changed": {"changed_fields": changed_fields, "previous_path": before["path"], "current_path": after["path"], "previous_due_date": before["due_date"], "current_due_date": after["due_date"]},
    }


@app.post("/api/cases/{case_id}/facts/confirm")
def confirm_facts(case_id: str, request: FactChanges) -> dict[str, Any]:
    return patch_facts(case_id, request)


@app.post("/api/cases/{case_id}/documents")
async def post_document(case_id: str, file: UploadFile = File(...), language: Literal["ta-IN", "hi-IN", "en-IN"] = "en-IN") -> dict[str, Any]:
    case = _case_or_404(case_id)
    content = await file.read(12 * 1024 * 1024 + 1)
    if len(content) > 12 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Maximum document size is 12 MB")
    result = extract_document(file.filename or "upload", content, language)
    conflicts = {field: {"current": case["facts"].get(field), "proposed": value} for field, value in result["candidates"].items() if case["facts"].get(field) not in (None, value)}
    record_event(case_id, "document", "document_processed", {"extension": (file.filename or "").rsplit(".", 1)[-1].casefold(), "candidate_fields": sorted(result["candidates"]), "conflicting_fields": sorted(conflicts)})
    result["conflicts"] = conflicts
    result["requires_confirmation"] = True
    return result


@app.get("/api/cases/{case_id}/evaluate")
def get_evaluation(case_id: str) -> dict[str, Any]:
    case = _case_or_404(case_id)
    return evaluate(case["facts"], _bank_rate())


def _bank_rate() -> dict[str, Any] | None:
    path = os.getenv("PAYVAANI_BANK_RATE_CONFIG")
    if not path:
        return None
    try:
        with open(path, encoding="utf-8") as rate_file:
            config = json.load(rate_file)
        required = {"annual_rate_percent", "as_of", "source_url"}
        return config if required.issubset(config) and config.get("annual_rate_percent") is not None else None
    except (OSError, ValueError):
        return None


@app.get("/api/cases/{case_id}/next-question")
def get_next_question(case_id: str) -> dict[str, Any]:
    case = _case_or_404(case_id)
    result = evaluate(case["facts"], _bank_rate())
    return {"next_question": _next_question(case["facts"], result), "missing": result["missing"]}


@app.get("/api/cases/{case_id}/decision-pack")
def get_decision_pack(case_id: str) -> dict[str, Any]:
    case = _case_or_404(case_id)
    result = evaluate(case["facts"], _bank_rate())
    audit = get_audit(case_id)
    last_origin = {event["field"]: event["origin"] for event in audit if event["field"] in case["facts"]}
    conflicting_fields: set[str] = set()
    for event in audit:
        if event["field"] in {"document_processed", "utterance_processed"}:
            conflicting_fields = set((event["new_value"] or {}).get("conflicting_fields", []))
        elif event["field"] in case["facts"]:
            conflicting_fields.discard(event["field"])
    fields = ["supplier_name", "enterprise_size", "activity", "udyam_registered", "udyam_registration_date", "buyer_name", "supply_date", "acceptance_date", "invoice_number", "invoice_date", "invoice_amount", "written_agreement", "agreed_days", "amount_paid", "proof_of_delivery", "buyer_dispute"]
    evidence_map = [{"field": field, "value": case["facts"].get(field), "status": "conflicting" if field in conflicting_fields else "document" if last_origin.get(field) == "document" else "stated only" if case["facts"].get(field) is not None else "missing"} for field in fields]
    checklist = [
        {"item": "Supplier and buyer names", "status": "confirmed in facts" if case["facts"].get("supplier_name") and case["facts"].get("buyer_name") else "missing or unconfirmed"},
        {"item": "Udyam registration evidence", "status": "confirmed in facts" if case["facts"].get("udyam_registered") else "missing or unconfirmed"},
        {"item": "Invoice with date and amount", "status": "confirmed in facts" if case["facts"].get("invoice_number") and case["facts"].get("invoice_date") and case["facts"].get("invoice_amount") is not None else "missing or unconfirmed"},
        {"item": "Proof of delivery or acceptance", "status": "confirmed in facts" if case["facts"].get("proof_of_delivery") else "missing or unconfirmed"},
        {"item": "Written payment agreement, if any", "status": "confirmed in facts" if case["facts"].get("written_agreement") is not None else "confirm whether one exists"},
    ]
    return {"case_id": case_id, "facts": case["facts"], "decision": result, "explanation": explain_decision(result, case["facts"]), "checklist": checklist, "evidence_map": evidence_map, "audit": audit, "source_warning": "Official source passages are UNVERIFIED in this prototype. Check the official documents and the 2026 amendment.", "submission_status": "MOCK - NOT SUBMITTED"}


@app.get("/api/cases/{case_id}/mock-claim")
def get_mock_claim(case_id: str) -> dict[str, Any]:
    case = _case_or_404(case_id)
    result = evaluate(case["facts"], _bank_rate())
    return {"title": "MOCK - NOT SUBMITTED", "notice": "Fictional draft for review only. PayVaani does not submit this to any government system.", "supplier": case["facts"].get("supplier_name"), "buyer": case["facts"].get("buyer_name"), "invoice": {"number": case["facts"].get("invoice_number"), "date": case["facts"].get("invoice_date"), "amount": case["facts"].get("invoice_amount"), "paid": case["facts"].get("amount_paid")}, "supply_date": case["facts"].get("supply_date"), "acceptance_date": case["facts"].get("acceptance_date"), "due_date": result["due_date"], "missing": result["missing"], "draft_status": result["draft_status"]}


@app.get("/api/cases/{case_id}/escalation-note")
def get_escalation_note(case_id: str) -> dict[str, Any]:
    case = _case_or_404(case_id)
    result = evaluate(case["facts"], _bank_rate())
    reasons = result["escalations"] or (["Official source verification and the 2026 amendment check remain outstanding."] if result["missing"] else [])
    return {"title": "MOCK - NOT SUBMITTED", "notice": "Draft escalation note only. It has not been sent to an authority or buyer.", "reasons": reasons, "missing_facts_or_evidence": result["missing"], "facts": case["facts"], "suggested_human_action": "Verify the cited official material and clarify unresolved facts with an authorized human or the relevant authority."}


@app.get("/api/cases/{case_id}/audit")
def get_audit_history(case_id: str) -> dict[str, Any]:
    _case_or_404(case_id)
    return {"events": get_audit(case_id)}


@app.get("/api/sources/search")
def source_search(q: str = "") -> dict[str, Any]:
    return {"results": search_sources(q)}


@app.get("/api/evaluation")
def get_evaluation_report() -> dict[str, Any]:
    return run_evaluation()


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "mode": "offline", "submission": "disabled"}