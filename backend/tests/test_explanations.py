from app.explanations import explain_decision


def test_explanation_is_rules_only_by_default(monkeypatch):
    monkeypatch.delenv("PAYVAANI_LLM_ADAPTER", raising=False)
    result = explain_decision({"requirements": [{"explanation": "A deterministic explanation."}]}, {})
    assert result["text"] == "A deterministic explanation."
    assert result["mode"] == "deterministic"
    assert result["authority"] == "rules engine"