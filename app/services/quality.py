"""Data quality checks.

Every issue has a severity: error (must fix before reporting), warning (explain or fix), info.
"""
from app.reference import emission_factors, factor_metrics, metrics

YOY_THRESHOLD_PCT = 40.0


def check(values: dict[str, float], previous: dict[str, float] | None = None, factors: dict | None = None) -> dict:
    catalogue = metrics()
    factors = emission_factors() if factors is None else factors
    issues = []

    def add(severity, metric, message):
        issues.append({"severity": severity, "metric": metric, "message": message})

    # 1. Completeness of required metrics
    required = [c for c, m in catalogue.items() if m["required"]]
    missing = [c for c in required if c not in values]
    for c in missing:
        add("error", c, f"Required metric missing: {catalogue[c]['label']}")

    # 1b. Activity data that has no emission factor yet
    for code, meta in factor_metrics().items():
        if code in values and code not in factors:
            add("error", code, f"No emission factor entered for {meta['label']}. Add it in Settings.")

    # 2. Impossible values
    for code, v in values.items():
        m = catalogue.get(code)
        if m is None:
            continue
        if v < 0:
            add("error", code, f"{m['label']} cannot be negative")
        if m["unit"] == "%" and v > 100:
            add("error", code, f"{m['label']} cannot exceed 100%")
        if m["unit"] == "bool" and v not in (0, 1):
            add("error", code, f"{m['label']} must be 0 or 1")

    # 3. Logical consistency between metrics
    def gt(a, b, msg):
        if a in values and b in values and values[a] > values[b]:
            add("error", a, msg)

    gt("S_EMP_FEMALE", "S_EMP_TOTAL", "Female employees exceed total employees")
    gt("E_WASTE_RECYCLED_T", "E_WASTE_GEN_T", "Recycled waste exceeds waste generated")
    gt("G_INDEP_DIRECTORS", "G_BOARD_SIZE", "Independent directors exceed board size")
    gt("G_WOMEN_DIRECTORS", "G_BOARD_SIZE", "Women directors exceed board size")
    if values.get("E_WATER_RECYCLED_KL", 0) > values.get("E_WATER_WITHDRAWAL_KL", float("inf")) * 2:
        add("warning", "E_WATER_RECYCLED_KL", "Recycled water is more than twice the withdrawal - check units")
    if values.get("G_BOARD_SIZE") is not None and values["G_BOARD_SIZE"] < 3:
        add("warning", "G_BOARD_SIZE", "Board has fewer than 3 directors - check the entry")

    # 4. Year-on-year anomalies
    if previous:
        for code, v in values.items():
            prev = previous.get(code)
            if prev in (None, 0) or code not in catalogue or catalogue[code]["unit"] in ("bool",):
                continue
            # Small counts (e.g. 1 -> 2 directors) swing by large % without being anomalies.
            if catalogue[code]["unit"] == "count" and abs(v - prev) < 5:
                continue
            change = (v - prev) / prev * 100
            if abs(change) >= YOY_THRESHOLD_PCT:
                add("warning", code,
                    f"{catalogue[code]['label']} changed {change:+.0f}% vs last year ({prev:,.0f} -> {v:,.0f}). "
                    "Confirm with evidence or explain.")

    required_filled = len(required) - len(missing)
    errors = sum(1 for i in issues if i["severity"] == "error")
    return {
        "completeness_pct": round(required_filled / len(required) * 100, 1),
        "errors": errors,
        "warnings": sum(1 for i in issues if i["severity"] == "warning"),
        "ready_to_report": errors == 0,
        "issues": issues,
    }
