from __future__ import annotations

import json
import statistics
import time
from datetime import date
from typing import Any

from app.rules import evaluate


BASE: dict[str, Any] = {
    "supplier_name": "Fictional supplier",
    "enterprise_size": "small",
    "activity": "manufacturer",
    "udyam_registered": True,
    "udyam_registration_date": "2022-01-01",
    "buyer_name": "Fictional buyer",
    "supply_date": "2024-01-01",
    "acceptance_date": "2024-01-05",
    "invoice_number": "DEMO-1001",
    "invoice_date": "2024-01-06",
    "invoice_amount": "100000",
    "written_agreement": False,
    "agreed_days": None,
    "amount_paid": "0",
    "proof_of_delivery": True,
    "buyer_dispute": "",
}


def labelled_cases() -> list[dict[str, Any]]:
    entries = [
        ("written_30_day_term", {"written_agreement": True, "agreed_days": 30}, "prepare", False),
        ("missing_delivery_proof", {"proof_of_delivery": False}, "prepare", False),
        ("defective_goods_dispute", {"buyer_dispute": "Buyer says goods were defective"}, "escalate", True),
        ("medium_enterprise", {"enterprise_size": "medium"}, "not_applicable", False),
        ("retail_trader", {"activity": "trader"}, "not_applicable", False),
        ("registration_after_supply", {"udyam_registration_date": "2024-02-01"}, "escalate", True),
        ("no_written_term", {"written_agreement": False}, "prepare", False),
        ("term_capped_at_45", {"written_agreement": True, "agreed_days": 60}, "prepare", False),
        ("udyam_not_registered", {"udyam_registered": False}, "conditional", False),
        ("size_missing", {"enterprise_size": None}, "conditional", False),
        ("size_unknown", {"enterprise_size": "unknown"}, "escalate", True),
        ("activity_missing", {"activity": None}, "conditional", False),
        ("registration_date_missing", {"udyam_registration_date": None}, "conditional", False),
        ("supply_date_missing", {"supply_date": None}, "conditional", False),
        ("acceptance_date_missing", {"acceptance_date": None}, "prepare", False),
        ("invoice_missing", {"invoice_number": None, "invoice_date": None, "invoice_amount": None}, "prepare", False),
        ("delivery_not_confirmed", {"proof_of_delivery": None}, "prepare", False),
        ("acceptance_before_supply", {"acceptance_date": "2023-12-31"}, "escalate", True),
        ("paid_exceeds_invoice", {"amount_paid": "110000"}, "escalate", True),
        ("registration_status_unknown", {"udyam_registered": None}, "conditional", False),
        ("micro_manufacturer", {"enterprise_size": "micro"}, "prepare", False),
        ("small_service_provider", {"activity": "service"}, "prepare", False),
        ("medium_trader", {"enterprise_size": "medium", "activity": "trader"}, "not_applicable", False),
        ("written_term_days_missing", {"written_agreement": True, "agreed_days": None}, "prepare", False),
        ("written_44_days", {"written_agreement": True, "agreed_days": 44}, "prepare", False),
        ("written_45_days", {"written_agreement": True, "agreed_days": 45}, "prepare", False),
        ("written_46_days_capped", {"written_agreement": True, "agreed_days": 46}, "prepare", False),
        ("invalid_negative_days", {"written_agreement": True, "agreed_days": -1}, "escalate", True),
        ("buyer_requests_discount", {"buyer_dispute": "Buyer disputes the amount"}, "escalate", True),
        ("both_supply_dates_missing", {"supply_date": None, "acceptance_date": None}, "conditional", False),
    ]
    return [
        {"id": f"PV-{index:02d}", "label": label, "facts": {**BASE, **changes}, "expected_path": path, "expected_escalation": escalation}
        for index, (label, changes, path, escalation) in enumerate(entries, start=1)
    ]


def category(result: dict[str, Any]) -> str:
    path = result["path"]
    if path.startswith("Human or official"):
        return "escalate"
    if path.startswith("This route is not applicable"):
        return "not_applicable"
    if path.startswith("Conditional:"):
        return "conditional"
    return "prepare"


def baseline(facts: dict[str, Any]) -> tuple[str, bool]:
    """Intentionally simple English-only keyword baseline for comparison."""
    dispute = str(facts.get("buyer_dispute") or "").casefold()
    if any(word in dispute for word in ("defect", "dispute", "damaged")):
        return "escalate", True
    if facts.get("enterprise_size") == "medium" or facts.get("activity") == "trader":
        return "not_applicable", False
    if facts.get("enterprise_size") in {"micro", "small"} and facts.get("udyam_registered") is True:
        return "prepare", False
    return "conditional", False


def _accuracy(correct: int, total: int) -> float:
    return round(correct / total, 4) if total else 0.0


def run_evaluation() -> dict[str, Any]:
    cases = labelled_cases()
    durations: list[float] = []
    failures: list[dict[str, str]] = []
    path_correct = escalation_correct = 0
    baseline_path_correct = baseline_escalation_correct = 0

    for case in cases:
        started = time.perf_counter()
        try:
            result = evaluate(case["facts"], as_of=date(2026, 12, 27))
            elapsed = (time.perf_counter() - started) * 1000
            durations.append(elapsed)
            actual_path = category(result)
            actual_escalation = bool(result["escalations"])
            if actual_path == case["expected_path"]:
                path_correct += 1
            else:
                failures.append({"case": case["id"], "kind": "path_mismatch", "expected": case["expected_path"], "actual": actual_path})
            if actual_escalation == case["expected_escalation"]:
                escalation_correct += 1
            else:
                failures.append({"case": case["id"], "kind": "escalation_mismatch", "expected": str(case["expected_escalation"]), "actual": str(actual_escalation)})
        except Exception as error:
            durations.append((time.perf_counter() - started) * 1000)
            failures.append({"case": case["id"], "kind": "exception", "actual": f"{type(error).__name__}: {error}"})

        base_path, base_escalation = baseline(case["facts"])
        baseline_path_correct += base_path == case["expected_path"]
        baseline_escalation_correct += base_escalation == case["expected_escalation"]

    ordered = sorted(durations)
    p95_index = min(len(ordered) - 1, int(len(ordered) * 0.95)) if ordered else 0
    return {
        "mode": "offline deterministic rules",
        "cases": len(cases),
        "path_accuracy": _accuracy(path_correct, len(cases)),
        "escalation_accuracy": _accuracy(escalation_correct, len(cases)),
        "response_time_ms": {
            "mean": round(statistics.mean(durations), 3) if durations else 0,
            "p95": round(ordered[p95_index], 3) if ordered else 0,
        },
        "failure_count": len(failures),
        "failures": failures,
        "offline_api_cost_per_case_usd": 0,
        "paid_service_cost_formula": "(input_tokens * input_price_per_1m + output_tokens * output_price_per_1m) / 1000000 + OCR_cost_per_document + hosting_cost_per_case",
        "baseline": {
            "path_accuracy": _accuracy(baseline_path_correct, len(cases)),
            "escalation_accuracy": _accuracy(baseline_escalation_correct, len(cases)),
            "limitations": [
                "English keyword matching only; no Tamil, Hindi or code-mixed speech handling.",
                "Does not check official sources, source sections, registration/supply date ordering or most fact conflicts.",
                "Does not model evidence confirmation, document extraction, audit history or human review workflow.",
            ],
        },
    }


if __name__ == "__main__":
    print(json.dumps(run_evaluation(), indent=2, ensure_ascii=False))
