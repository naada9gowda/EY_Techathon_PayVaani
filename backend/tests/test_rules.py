from datetime import date

from app.rules import evaluate, load_rules, load_sources, search_sources


BASE = {
    "supplier_name": "Kaveri Components (fictional)",
    "enterprise_size": "small",
    "activity": "manufacturer",
    "udyam_registered": True,
    "udyam_registration_date": "2022-01-01",
    "supply_date": "2024-01-01",
    "acceptance_date": "2024-01-05",
    "invoice_number": "DEMO-1001",
    "invoice_date": "2024-01-06",
    "invoice_amount": "100000",
    "amount_paid": "0",
    "proof_of_delivery": True,
    "buyer_dispute": "",
    "written_agreement": False,
    "agreed_days": None,
}


def test_written_thirty_day_term_changes_due_date():
    without_term = evaluate(BASE, as_of=date(2024, 3, 1))
    with_term = evaluate({**BASE, "written_agreement": True, "agreed_days": 30}, as_of=date(2024, 3, 1))
    assert without_term["due_date"] == "2024-01-20"
    assert with_term["due_date"] == "2024-02-04"
    assert with_term["due_date"] != without_term["due_date"]


def test_missing_delivery_proof_marks_draft_incomplete():
    result = evaluate({**BASE, "proof_of_delivery": False})
    assert result["draft_status"] == "incomplete"
    assert "proof_of_delivery" in result["missing"]


def test_missing_parties_or_invoice_amount_keeps_mock_draft_incomplete():
    missing_party = evaluate({**BASE, "buyer_name": None})
    missing_amount = evaluate({**BASE, "invoice_amount": None})
    assert missing_party["draft_status"] == "incomplete"
    assert "buyer_name" in missing_party["missing"]
    assert missing_amount["draft_status"] == "incomplete"
    assert "invoice" in missing_amount["missing"]


def test_defective_goods_dispute_escalates():
    result = evaluate({**BASE, "buyer_dispute": "Buyer says goods were defective"})
    assert result["path"] == "Human or official clarification required"
    assert result["escalations"]
    assert any(item["label"] == "unresolved" for item in result["requirements"])


def test_medium_enterprise_and_trader_not_applicable():
    medium = evaluate({**BASE, "enterprise_size": "medium"})
    trader = evaluate({**BASE, "activity": "trader"})
    assert medium["path"].startswith("This route is not applicable")
    assert trader["path"].startswith("This route is not applicable")


def test_registration_after_supply_is_unresolved():
    result = evaluate({**BASE, "udyam_registration_date": "2024-02-01"})
    assert result["path"] == "Human or official clarification required"
    assert any(item["id"] == "registration-after-supply" and item["label"] == "unresolved" for item in result["requirements"])


def test_missing_core_pathway_facts_do_not_yield_preparation_path():
    missing_activity = evaluate({**BASE, "activity": None})
    missing_registration_date = evaluate({**BASE, "udyam_registration_date": None})
    assert missing_activity["path"].startswith("Conditional:")
    assert missing_registration_date["path"].startswith("Conditional:")


def test_agreed_term_is_capped_at_forty_five_days():
    result = evaluate({**BASE, "written_agreement": True, "agreed_days": 60})
    assert result["due_date"] == "2024-02-19"


def test_interest_is_not_estimated_without_sourced_bank_rate():
    result = evaluate(BASE)
    assert result["interest_estimate"] is None
    assert result["interest_start_date"] == "2024-01-21"


def test_rules_are_versioned_and_each_has_source():
    rules = load_rules()
    assert rules["version"]
    assert all(rule["source_url"] and rule["section"] for rule in rules["rules"])


def test_source_search_preserves_unverified_status():
    sources = load_sources()
    assert sources and all(source["verification_status"] == "UNVERIFIED" for source in sources)
    assert search_sources("section 16")