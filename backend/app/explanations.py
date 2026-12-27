from __future__ import annotations

import importlib
import os
from typing import Any, Mapping


def explain_decision(decision: Mapping[str, Any], facts: Mapping[str, Any]) -> dict[str, str]:
    """Optionally delegate phrasing only; decision labels and route stay rules-owned."""
    fallback = " ".join(item["explanation"] for item in decision.get("requirements", []) if item.get("explanation"))
    adapter = os.getenv("PAYVAANI_LLM_ADAPTER", "").strip()
    if not adapter:
        return {"text": fallback, "mode": "deterministic", "authority": "rules engine"}
    try:
        module_name, function_name = adapter.split(":", 1)
        function = getattr(importlib.import_module(module_name), function_name)
        generated = function({"decision": dict(decision), "facts": dict(facts)})
        if not isinstance(generated, str) or not generated.strip():
            raise ValueError("Adapter must return non-empty explanatory text")
        return {"text": generated, "mode": "optional explanation adapter", "authority": "rules engine; adapter cannot change outcomes"}
    except Exception:
        return {"text": fallback, "mode": "deterministic fallback", "authority": "rules engine"}
