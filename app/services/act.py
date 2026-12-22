"""Act: is a target on track, what reduction projects add up to, and carbon credits beside gross emissions.

Pure functions. Every input is the company's own number; nothing here invents a pathway or a price.
"""

LEVERS = {"energy_efficiency": "Energy efficiency", "renewable_electricity": "Renewable electricity",
          "fuel_switch": "Fuel switch / electrification", "process": "Process change",
          "supply_chain": "Supply chain", "other": "Other"}
PROJECT_STATUSES = ("idea", "planned", "in_progress", "done", "dropped")
COMMITTED = ("planned", "in_progress", "done")


def expected_on_path(base: float, base_year: int, target_year: int, reduction_pct: float, year: int) -> float:
    """Straight line from the base year to the target year (the pathway the user set, nothing else)."""
    span = max(target_year - base_year, 1)
    share = min(max(year - base_year, 0), span) / span
    return base * (1 - reduction_pct / 100 * share)


def progress(base: float | None, base_year: int, target_year: int, reduction_pct: float,
             actual_year: int | None, actual: float | None, complete: bool) -> dict:
    """on_track when the latest actual is at or below the straight-line pathway for that year."""
    if not base or actual is None or actual_year is None:
        return {"status": "no_data", "message": "Needs base-year and latest emissions with all factors entered."}
    if not complete:
        return {"status": "no_data", "message": "Latest emissions are incomplete (emission factors missing in Settings)."}
    expected = expected_on_path(base, base_year, target_year, reduction_pct, actual_year)
    target_level = base * (1 - reduction_pct / 100)
    return {"status": "on_track" if actual <= expected else "off_track",
            "year": actual_year, "actual_tco2e": round(actual, 1), "expected_tco2e": round(expected, 1),
            "gap_tco2e": round(actual - expected, 1), "target_tco2e": round(target_level, 1),
            "still_to_cut_tco2e": round(max(actual - target_level, 0), 1)}


def projects_summary(projects: list[dict], still_to_cut: float | None = None) -> dict:
    """Totals by status; cost per tCO2e only when the project has capex, life and saving entered."""
    rows, by_status = [], {s: 0.0 for s in PROJECT_STATUSES}
    for p in projects:
        by_status[p["status"]] += p["expected_tco2e_per_year"]
        cost = None
        if p.get("capex_inr") is not None and p.get("life_years") and p["expected_tco2e_per_year"] > 0:
            yearly_cost = p["capex_inr"] / p["life_years"] - (p.get("annual_saving_inr") or 0)
            cost = round(yearly_cost / p["expected_tco2e_per_year"], 0)
        rows.append({**p, "cost_inr_per_tco2e": cost})
    committed = sum(by_status[s] for s in COMMITTED)
    out = {"projects": sorted(rows, key=lambda r: (r["cost_inr_per_tco2e"] is None, r["cost_inr_per_tco2e"] or 0)),
           "by_status": {k: round(v, 1) for k, v in by_status.items()},
           "committed_tco2e_per_year": round(committed, 1)}
    if still_to_cut is not None:
        out["still_to_cut_tco2e"] = still_to_cut
        out["covered_pct"] = round(min(committed / still_to_cut * 100, 100), 1) if still_to_cut > 0 else 100.0
    return out


def credits_summary(credits: list[dict], fy: str, gross_tco2e: float | None) -> dict:
    """Credits retired for the year and held, shown BESIDE gross emissions. Gross is never reduced."""
    retired = [c for c in credits if c["status"] == "retired" and c["retired_fy"] == fy]
    held = [c for c in credits if c["status"] == "held"]
    total_retired = sum(c["quantity_tco2e"] for c in retired)
    return {
        "fy": fy, "gross_tco2e": gross_tco2e,
        "retired_tco2e": round(total_retired, 2),
        "retired_removals_tco2e": round(sum(c["quantity_tco2e"] for c in retired if c["credit_type"] == "removal"), 2),
        "held_tco2e": round(sum(c["quantity_tco2e"] for c in held), 2),
        "retired_vs_gross_pct": round(total_retired / gross_tco2e * 100, 1) if gross_tco2e else None,
        "message": "Gross emissions are reported in full. Credits are listed separately and are never subtracted "
                   "from BRSR, GRI or target figures.",
    }
