"""Loads the reference data in app/data once and exposes it to the services."""
import json
from functools import lru_cache

from app.config import DATA_DIR


@lru_cache
def metrics() -> dict[str, dict]:
    raw = json.loads((DATA_DIR / "metrics.json").read_text())
    return {m["code"]: m for m in raw["metrics"]}


@lru_cache
def emission_factors() -> dict[str, dict]:
    return json.loads((DATA_DIR / "emission_factors.json").read_text())["factors"]


@lru_cache
def scenarios() -> dict:
    return json.loads((DATA_DIR / "scenarios.json").read_text())


@lru_cache
def benchmarks() -> dict:
    return json.loads((DATA_DIR / "benchmarks.json").read_text())
