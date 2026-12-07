"""Checks the Claude code path with a fake model response (no API key or network needed)."""
from app import config
from app.services import ai


def test_claude_extraction_filters_unknown_metrics(monkeypatch):
    monkeypatch.setattr(config, "ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(ai, "_claude", lambda prompt, max_tokens=1200: (
        'Here you go: {"items": [{"metric_code": "E_ELEC_GRID_KWH", "value": 1000, "unit": "kWh", '
        '"confidence": 0.9, "evidence": "1,000 kWh"}, {"metric_code": "MADE_UP", "value": 5}]}'))
    result = ai.extract("bill text")
    assert result["mode"] == "claude"
    assert [i["metric_code"] for i in result["items"]] == ["E_ELEC_GRID_KWH"]


def test_claude_claim_check_parses_json(monkeypatch):
    monkeypatch.setattr(config, "ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(ai, "_claude", lambda prompt, max_tokens=1200: (
        '{"verdict": "partly_supported", "reason": "r", "safer_wording": "w"}'))
    result = ai.check_claim("We are green", {"emissions": {}})
    assert result == {"mode": "claude", "verdict": "partly_supported", "reason": "r", "safer_wording": "w"}
