"""Reference data.

- Structure (metric catalogue with framework mapping, KPI definitions) ships with the product in app/data.
- Every NUMBER used in calculations (emission factors, scenario inputs, benchmarks, sector weights)
  is entered by the user on the Settings screen and stored in the database. Nothing is pre-filled.
"""
import json
from functools import lru_cache

from app.config import DATA_DIR
from app.database import SessionLocal

SETTING_KEYS = ("emission_factors", "scenarios", "sectors")


@lru_cache
def metrics() -> dict[str, dict]:
    raw = json.loads((DATA_DIR / "metrics.json").read_text())
    return {m["code"]: m for m in raw["metrics"]}


@lru_cache
def brsr_structure() -> dict:
    return json.loads((DATA_DIR / "brsr_questions.json").read_text())


@lru_cache
def factor_library() -> dict:
    return json.loads((DATA_DIR / "factor_library.json").read_text())


@lru_cache
def sdg_map() -> dict:
    return json.loads((DATA_DIR / "sdg_map.json").read_text())


@lru_cache
def materiality_topics() -> dict[str, dict]:
    return {t["key"]: t for t in json.loads((DATA_DIR / "materiality_topics.json").read_text())["topics"]}


@lru_cache
def kpis() -> dict[str, dict]:
    return json.loads((DATA_DIR / "kpis.json").read_text())["kpis"]


@lru_cache
def scope3_structure() -> dict:
    return json.loads((DATA_DIR / "scope3_categories.json").read_text())


def scope3_categories() -> dict[int, dict]:
    """{1: {label, direction, examples}, ..., 15: {...}}"""
    return {int(k): v for k, v in scope3_structure()["categories"].items()}


def scope3_methods() -> dict[str, dict]:
    return scope3_structure()["methods"]


def scope3_factors() -> dict[str, dict]:
    """{key: {label, method, unit, value, source, year}} - only what the user has entered."""
    return get_setting("scope3_factors")


def factor_metrics() -> dict[str, dict]:
    """Metrics that need an emission factor."""
    return {c: m for c, m in metrics().items() if m.get("emission_scope")}


def get_setting(key: str) -> dict:
    from app.models import Setting

    with SessionLocal() as db:
        row = db.get(Setting, key)
        return dict(row.value) if row and row.value else {}


def emission_factors() -> dict[str, dict]:
    """{metric_code: {scope, value, unit, source, year}} - only what the user has entered."""
    return get_setting("emission_factors")


def scenarios() -> dict[str, dict]:
    return get_setting("scenarios")


def sectors() -> dict[str, dict]:
    """{sector: {"weights": {E,S,G}, "benchmarks": {kpi: {worst, best, weight}}}}"""
    return get_setting("sectors")
