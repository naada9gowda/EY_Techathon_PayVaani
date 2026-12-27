from evaluate import labelled_cases, run_evaluation


def test_evaluation_has_thirty_distinct_labelled_cases():
    cases = labelled_cases()
    assert len(cases) == 30
    assert len({case["id"] for case in cases}) == 30
    assert all(case["label"] and case["expected_path"] for case in cases)


def test_offline_evaluation_reports_metrics_and_zero_api_cost():
    report = run_evaluation()
    assert report["cases"] == 30
    assert report["path_accuracy"] == 1.0
    assert report["escalation_accuracy"] == 1.0
    assert report["failure_count"] == 0
    assert report["offline_api_cost_per_case_usd"] == 0
    assert report["paid_service_cost_formula"]
    assert report["response_time_ms"]["mean"] >= 0
