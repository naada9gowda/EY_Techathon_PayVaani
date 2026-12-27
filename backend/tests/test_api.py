from fastapi.testclient import TestClient

from app import storage
from app.main import app


def test_case_fact_confirmation_and_audit(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        created = client.post("/api/cases", json={"language": "en-IN"})
        assert created.status_code == 200
        case_id = created.json()["id"]

        proposal = client.post(f"/api/cases/{case_id}/utterance", json={"text": "We have a written agreement for 30 days", "language": "en-IN"})
        assert proposal.json()["candidates"] == {"written_agreement": True, "agreed_days": 30}
        assert proposal.json()["requires_confirmation"] is True
        assert client.get(f"/api/cases/{case_id}").json()["facts"]["agreed_days"] is None

        confirmed = client.post(f"/api/cases/{case_id}/facts/confirm", json={"updates": proposal.json()["candidates"], "origin": "voice"})
        assert confirmed.status_code == 200
        assert confirmed.json()["case"]["facts"]["agreed_days"] == 30
        audit = client.get(f"/api/cases/{case_id}/audit").json()["events"]
        assert any(event["field"] == "agreed_days" and event["origin"] == "voice" and event["at"] for event in audit)


def test_changed_fact_returns_comparison_and_mock_label(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        case_id = client.post("/api/cases", json={}).json()["id"]
        response = client.patch(f"/api/cases/{case_id}/facts", json={"updates": {"acceptance_date": "2024-01-05", "written_agreement": False}, "origin": "typed"})
        assert response.status_code == 200
        changed = client.patch(f"/api/cases/{case_id}/facts", json={"updates": {"written_agreement": True, "agreed_days": 30}, "origin": "typed"}).json()
        assert changed["what_changed"]["current_due_date"] == "2024-02-04"
        claim = client.get(f"/api/cases/{case_id}/mock-claim").json()
        assert claim["title"] == "MOCK - NOT SUBMITTED"


def test_unknown_fact_is_rejected(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        case_id = client.post("/api/cases", json={}).json()["id"]
        response = client.patch(f"/api/cases/{case_id}/facts", json={"updates": {"pan": "never-store"}, "origin": "typed"})
        assert response.status_code == 422


def test_malformed_dates_and_amounts_are_rejected(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        case_id = client.post("/api/cases", json={}).json()["id"]
        bad_date = client.patch(f"/api/cases/{case_id}/facts", json={"updates": {"supply_date": "yesterday"}, "origin": "typed"})
        bad_amount = client.patch(f"/api/cases/{case_id}/facts", json={"updates": {"invoice_amount": "-4"}, "origin": "typed"})
        assert bad_date.status_code == 422
        assert bad_amount.status_code == 422


def test_language_change_is_persisted_and_audited(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        case_id = client.post("/api/cases", json={"language": "en-IN"}).json()["id"]
        response = client.patch(f"/api/cases/{case_id}/language", json={"language": "hi-IN"})
        assert response.status_code == 200
        assert response.json()["language"] == "hi-IN"
        events = client.get(f"/api/cases/{case_id}/audit").json()["events"]
        assert any(event["field"] == "case_language" and event["new_value"] == "hi-IN" for event in events)


def test_document_candidates_are_not_auto_applied(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        case_id = client.post("/api/cases", json={}).json()["id"]
        response = client.post(f"/api/cases/{case_id}/documents", files={"file": ("unsupported.txt", b"text")})
        assert response.status_code == 200
        assert response.json()["manual_entry_required"] is True
        assert response.json()["requires_confirmation"] is True
        assert client.get(f"/api/cases/{case_id}").json()["facts"]["invoice_number"] is None


def test_document_conflict_is_visible_until_user_confirms(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    monkeypatch.setattr("app.main.extract_document", lambda *_args: {"status": "extracted", "text": "", "candidates": {"invoice_number": "DOC-2"}, "manual_entry_required": False, "message": "Review values."})
    with TestClient(app) as client:
        case_id = client.post("/api/cases", json={}).json()["id"]
        client.patch(f"/api/cases/{case_id}/facts", json={"updates": {"invoice_number": "TYPED-1"}, "origin": "typed"})
        client.post(f"/api/cases/{case_id}/documents", files={"file": ("invoice.pdf", b"fictional")})
        pack = client.get(f"/api/cases/{case_id}/decision-pack").json()
        invoice = next(item for item in pack["evidence_map"] if item["field"] == "invoice_number")
        assert invoice["status"] == "conflicting"

        client.post(f"/api/cases/{case_id}/facts/confirm", json={"updates": {"invoice_number": "DOC-2"}, "origin": "document"})
        pack = client.get(f"/api/cases/{case_id}/decision-pack").json()
        invoice = next(item for item in pack["evidence_map"] if item["field"] == "invoice_number")
        assert invoice["status"] == "document"


def test_evaluation_report_endpoint_exposes_offline_metrics(monkeypatch, tmp_path):
    monkeypatch.setattr(storage, "DB_PATH", tmp_path / "test.sqlite3")
    with TestClient(app) as client:
        response = client.get("/api/evaluation")
        assert response.status_code == 200
        report = response.json()
        assert report["cases"] == 30
        assert report["failure_count"] == 0
        assert report["offline_api_cost_per_case_usd"] == 0