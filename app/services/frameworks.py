"""Framework coverage scorecard (idea from Workiva's compliance scorecards).

One data point -> many frameworks. Shows how complete each framework is and what is missing.
"""
from app.reference import metrics

FRAMEWORKS = {
    "BRSR": "brsr",
    "BRSR_CORE": "brsr_core",
    "GRI": "gri",
    "TCFD_IFRS_S2": "tcfd",
}


def coverage(values: dict[str, float]) -> dict:
    catalogue = metrics()
    out = {}
    for name, field in FRAMEWORKS.items():
        mapped = [m for m in catalogue.values() if m.get(field)]
        filled = [m for m in mapped if m["code"] in values]
        missing = [{"metric": m["code"], "label": m["label"], "reference": m[field]} for m in mapped if m["code"] not in values]
        out[name] = {
            "mapped_datapoints": len(mapped),
            "filled": len(filled),
            "coverage_pct": round(len(filled) / len(mapped) * 100, 1) if mapped else 0.0,
            "missing": missing,
        }
    # TCFD also needs scenario analysis and governance narrative, which live outside raw metrics.
    out["TCFD_IFRS_S2"]["also_needs"] = [
        "Scenario analysis results (run /scenarios)",
        "Board oversight narrative for climate risk",
        "Climate risk and opportunity register",
    ]
    return out


def index(values: dict[str, float], framework: str) -> list[dict]:
    """Rows for a content index: reference, metric, value, unit."""
    field = FRAMEWORKS[framework]
    rows = []
    for m in metrics().values():
        ref = m.get(field)
        if not ref:
            continue
        rows.append({"reference": ref, "metric": m["label"], "code": m["code"],
                     "value": values.get(m["code"]), "unit": m["unit"]})
    rows.sort(key=lambda r: r["reference"])
    return rows
