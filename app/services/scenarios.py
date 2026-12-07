"""Climate scenario analysis (TCFD / IFRS S2 style) and what-if levers.

Every scenario input is entered by the user in Settings:
  carbon_price_inr_per_t, grid_factor_change_pct, physical_risk_pct_revenue (per year),
  and optional hazard_uplift_pct per site hazard.
Transition cost = projected Scope 1+2 x carbon price.
Physical cost   = revenue x physical-risk % x (1 + sum of hazard uplifts of all sites).
"""
from app.reference import emission_factors, scenarios as scenario_settings
from app.services import emissions


class ScenarioError(ValueError):
    pass


def fy_end_year(fy: str) -> int:
    """FY2025-26 -> 2026"""
    return int(fy[2:6]) + 1


def apply_levers(values: dict[str, float], levers: dict | None) -> dict[str, float]:
    """Copy of the activity data with reduction levers applied. All lever numbers come from the user."""
    if not levers:
        return dict(values)
    v = dict(values)
    eff = (levers.get("efficiency_gain_pct") or 0) / 100
    for code in ("E_ELEC_GRID_KWH", "E_ELEC_RE_KWH", "E_DIESEL_L", "E_PETROL_L", "E_LPG_KG", "E_NG_M3", "E_COAL_T"):
        if code in v:
            v[code] *= (1 - eff)

    shift = (levers.get("fuel_to_electric_pct") or 0) / 100
    if shift and "E_DIESEL_L" in v:
        kwh_per_l = levers.get("kwh_per_litre_replaced")
        if not kwh_per_l:
            raise ScenarioError("Enter kwh_per_litre_replaced (electricity needed per litre of diesel replaced)")
        moved = v["E_DIESEL_L"] * shift
        v["E_DIESEL_L"] -= moved
        v["E_ELEC_GRID_KWH"] = v.get("E_ELEC_GRID_KWH", 0) + moved * kwh_per_l

    target_re = levers.get("renewable_share_pct")
    if target_re is not None:
        total = v.get("E_ELEC_GRID_KWH", 0) + v.get("E_ELEC_RE_KWH", 0)
        v["E_ELEC_RE_KWH"] = total * target_re / 100
        v["E_ELEC_GRID_KWH"] = total - v["E_ELEC_RE_KWH"]
    return v


def run(values: dict[str, float], fy: str, annual_reduction_pct: float = 0.0, levers: dict | None = None,
        site_hazards: list[list[str]] | None = None, scenario_cfg: dict | None = None,
        factors: dict | None = None) -> dict:
    cfg = scenario_settings() if scenario_cfg is None else scenario_cfg
    if not cfg:
        raise ScenarioError("No scenarios yet. Add at least one scenario in Settings.")
    factors = emission_factors() if factors is None else factors
    base = emissions.calculate(values, factors)
    if not base["complete"]:
        names = ", ".join(m["label"] for m in base["missing_factors"])
        raise ScenarioError(f"Add emission factors in Settings first: {names}")
    adjusted = apply_levers(values, levers)
    after = emissions.calculate(adjusted, factors)
    grid_factor = factors.get("E_ELEC_GRID_KWH", {}).get("value", 0)
    re_factor = factors.get("E_ELEC_RE_KWH", {}).get("value", 0)
    revenue = values.get("F_REVENUE_INR") or 0
    ebitda = values.get("F_EBITDA_INR") or 0
    base_year = fy_end_year(fy)

    results = {}
    for key, sc in cfg.items():
        uplift = 0.0
        for hazards in site_hazards or []:
            uplift += sum(sc.get("hazard_uplift_pct", {}).get(h, 0) for h in hazards) / 100
        rows = []
        for y in sorted(sc["carbon_price_inr_per_t"], key=int):
            year = int(y)
            decay = (1 - annual_reduction_pct / 100) ** max(year - base_year, 0)
            grid_change = 1 + sc["grid_factor_change_pct"].get(y, 0) / 100
            s1 = after["scope1_tco2e"] * decay
            s2 = (adjusted.get("E_ELEC_GRID_KWH", 0) * grid_factor * grid_change +
                  adjusted.get("E_ELEC_RE_KWH", 0) * re_factor) / 1000 * decay
            total = s1 + s2
            price = sc["carbon_price_inr_per_t"][y]
            carbon_cost = total * price
            physical = revenue * sc["physical_risk_pct_revenue"].get(y, 0) / 100 * (1 + uplift)
            no_action = base["scope1_tco2e"] + (values.get("E_ELEC_GRID_KWH", 0) * grid_factor * grid_change +
                                                values.get("E_ELEC_RE_KWH", 0) * re_factor) / 1000
            rows.append({
                "year": year,
                "emissions_tco2e": round(total, 1),
                "carbon_price_inr_per_t": price,
                "carbon_cost_inr": round(carbon_cost),
                "physical_risk_cost_inr": round(physical),
                "total_climate_cost_inr": round(carbon_cost + physical),
                "pct_of_ebitda": round((carbon_cost + physical) / ebitda * 100, 2) if ebitda else None,
                "saving_vs_no_action_inr": round(max(no_action - total, 0) * price),
            })
        results[key] = {"label": sc["label"], "source": sc.get("source"), "rows": rows}

    first = {k: v["rows"][0] for k, v in results.items() if v["rows"]}
    worst_key = max(first, key=lambda k: first[k]["total_climate_cost_inr"])
    w = first[worst_key]
    return {
        "base_fy": fy,
        "base_year_emissions_tco2e": base["total_tco2e"],
        "after_levers_tco2e": after["total_tco2e"],
        "levers": levers or {},
        "annual_reduction_pct": annual_reduction_pct,
        "scenarios": results,
        "headline": (f"Highest near-term exposure: {results[worst_key]['label']} - about INR "
                     f"{w['total_climate_cost_inr'] / 1e7:,.2f} crore in {w['year']}."),
        "note": "Results follow the scenario inputs entered in Settings. Not a forecast.",
    }


def net_zero_pathway(base_tco2e: float, base_year: int, target_year: int, reduction_pct: float) -> list[dict]:
    steps = max(target_year - base_year, 1)
    return [{"year": base_year + i, "target_tco2e": round(base_tco2e * (1 - reduction_pct / 100 * i / steps), 1)}
            for i in range(steps + 1)]
