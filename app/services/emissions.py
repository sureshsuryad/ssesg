"""GHG Protocol Scope 1 and Scope 2 engine (pure function, unit-tested).

Uses only the emission factors the user entered in Settings. If activity data exists
but its factor does not, the metric is listed in `missing_factors` and the result is
marked incomplete instead of guessing.
"""
from app.reference import emission_factors, factor_metrics

CRORE = 1e7


def calculate(values: dict[str, float], factors: dict[str, dict] | None = None) -> dict:
    factors = emission_factors() if factors is None else factors
    needs_factor = factor_metrics()
    lines, missing = [], []
    scope1_kg = scope2_location_kg = scope2_market_kg = 0.0
    grid = factors.get("E_ELEC_GRID_KWH", {}).get("value")

    for code, meta in needs_factor.items():
        qty = values.get(code)
        if qty is None:
            continue
        f = factors.get(code)
        if f is None:
            missing.append({"metric": code, "label": meta["label"]})
            continue
        kg = qty * f["value"]
        if meta["emission_scope"] == 1:
            scope1_kg += kg
        elif code == "E_ELEC_GRID_KWH":
            scope2_location_kg += kg
            scope2_market_kg += kg
        else:
            # Renewable electricity: market-based uses its own (contractual) factor;
            # location-based counts it at the grid average.
            scope2_market_kg += kg
            if grid is None:
                missing.append({"metric": "E_ELEC_GRID_KWH", "label": "Grid factor (needed for location-based Scope 2)"})
            else:
                scope2_location_kg += qty * grid
        lines.append({"metric": code, "label": meta["label"], "quantity": qty, "factor": f["value"],
                      "factor_unit": f"kgCO2e/{meta['unit']}", "scope": meta["emission_scope"],
                      "tco2e": round(kg / 1000, 3), "source": f.get("source"), "factor_year": f.get("year")})

    s1, s2_loc, s2_mkt = scope1_kg / 1000, scope2_location_kg / 1000, scope2_market_kg / 1000
    total = s1 + s2_mkt
    revenue, employees = values.get("F_REVENUE_INR"), values.get("S_EMP_TOTAL")
    grid_kwh, re_kwh = values.get("E_ELEC_GRID_KWH", 0.0), values.get("E_ELEC_RE_KWH", 0.0)
    elec = grid_kwh + re_kwh
    seen, unique_missing = set(), []
    for m in missing:
        if m["metric"] not in seen:
            seen.add(m["metric"])
            unique_missing.append(m)

    return {
        "scope1_tco2e": round(s1, 2),
        "scope2_location_tco2e": round(s2_loc, 2),
        "scope2_market_tco2e": round(s2_mkt, 2),
        "total_tco2e": round(total, 2),
        "intensity_t_per_inr_crore": round(total / (revenue / CRORE), 3) if revenue else None,
        "intensity_t_per_employee": round(total / employees, 3) if employees else None,
        "renewable_share_pct": round(re_kwh / elec * 100, 1) if elec else None,
        "complete": not unique_missing,
        "missing_factors": unique_missing,
        "lines": lines,
        "method": "GHG Protocol; total uses market-based Scope 2",
    }
