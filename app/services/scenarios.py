"""Climate scenario analysis (TCFD / IFRS S2 style) and what-if levers.

Transition risk: carbon cost = projected Scope 1+2 x carbon price.
Physical risk: simple cost as % of revenue, scaled up when sites carry hazard tags.
What-if levers (idea from Microsoft what-if analysis and Watershed reduction modelling):
  renewable_share_pct, efficiency_gain_pct, fuel_to_electric_pct.
"""
from app.reference import emission_factors, scenarios as scenario_data
from app.services import emissions

HAZARD_MULTIPLIER = {"flood": 0.25, "heat": 0.15, "water_stress": 0.2, "cyclone": 0.25}


def apply_levers(values: dict[str, float], levers: dict | None) -> dict[str, float]:
    """Return a copy of the activity data with reduction levers applied."""
    if not levers:
        return dict(values)
    v = dict(values)
    eff = levers.get("efficiency_gain_pct", 0) / 100
    for code in ("E_ELEC_GRID_KWH", "E_ELEC_RE_KWH", "E_DIESEL_L", "E_PETROL_L", "E_LPG_KG", "E_NG_M3", "E_COAL_T"):
        if code in v:
            v[code] *= (1 - eff)

    # Switch part of fuel use to electricity (approx. 3 kWh electric replaces 1 litre diesel in boilers/vehicles)
    shift = levers.get("fuel_to_electric_pct", 0) / 100
    if shift and "E_DIESEL_L" in v:
        moved = v["E_DIESEL_L"] * shift
        v["E_DIESEL_L"] -= moved
        v["E_ELEC_GRID_KWH"] = v.get("E_ELEC_GRID_KWH", 0) + moved * 3.0

    target_re = levers.get("renewable_share_pct")
    if target_re is not None:
        total = v.get("E_ELEC_GRID_KWH", 0) + v.get("E_ELEC_RE_KWH", 0)
        v["E_ELEC_RE_KWH"] = total * target_re / 100
        v["E_ELEC_GRID_KWH"] = total - v["E_ELEC_RE_KWH"]
    return v


def fy_end_year(fy: str) -> int:
    """FY2025-26 ends in March 2026, so its data describes the year 2026."""
    return int(fy[2:6]) + 1


def hazard_factor(site_hazards: list[list[str]] | None) -> float:
    """Physical-risk multiplier for the company: the AVERAGE uplift across its sites.

    Averaging (not summing) means adding a low-risk site lowers the multiplier and adding
    sites never inflates it on its own. Without site data the multiplier is 1.
    """
    sites = site_hazards or []
    if not sites:
        return 1.0
    uplifts = [sum(HAZARD_MULTIPLIER.get(h, 0) for h in set(hazards)) for hazards in sites]
    return 1 + sum(uplifts) / len(uplifts)


def run(values: dict[str, float], annual_reduction_pct: float = 0.0, levers: dict | None = None,
        site_hazards: list[list[str]] | None = None, fy: str = "FY2024-25") -> dict:
    """Project emissions and climate costs. `fy` is the year of the data; reductions compound from its end."""
    data = scenario_data()
    fx = data["usd_to_inr"]
    factors = emission_factors()
    adjusted = apply_levers(values, levers)

    base = emissions.calculate(values)
    after_levers = emissions.calculate(adjusted)
    revenue = values.get("F_REVENUE_INR") or 0
    ebitda = values.get("F_EBITDA_INR") or 0

    base_year = fy_end_year(fy)
    physical_factor = hazard_factor(site_hazards)

    results = {}
    for key, sc in data["scenarios"].items():
        rows = []
        for year in data["years"]:
            y = str(year)
            years_out = max(year - base_year, 0)
            decay = (1 - annual_reduction_pct / 100) ** years_out
            # Scope 1 follows the company's own reduction path; Scope 2 also falls as the grid decarbonises.
            grid_change = 1 + sc["grid_factor_change_pct"][y] / 100
            s1 = after_levers["scope1_tco2e"] * decay
            grid_kwh = adjusted.get("E_ELEC_GRID_KWH", 0)
            s2 = grid_kwh * factors["E_ELEC_GRID_KWH"]["value"] * grid_change / 1000 * decay
            total = s1 + s2
            price_inr = sc["carbon_price_usd"][y] * fx
            carbon_cost = total * price_inr
            physical = revenue * sc["physical_risk_cost_pct_revenue"][y] / 100 * physical_factor
            bau_total = base["scope1_tco2e"] + base["scope2_market_tco2e"] * grid_change
            rows.append({
                "year": year,
                "emissions_tco2e": round(total, 1),
                "carbon_price_inr_per_t": round(price_inr),
                "carbon_cost_inr": round(carbon_cost),
                "physical_risk_cost_inr": round(physical),
                "total_climate_cost_inr": round(carbon_cost + physical),
                "pct_of_ebitda": round((carbon_cost + physical) / ebitda * 100, 2) if ebitda else None,
                "saving_vs_no_action_inr": round(max(bau_total - total, 0) * price_inr),
            })
        results[key] = {"label": sc["label"], "type": sc["type"], "rows": rows, "verify_inputs": sc.get("verify", False)}

    worst = max(results.items(), key=lambda kv: kv[1]["rows"][0]["total_climate_cost_inr"])
    return {
        "base_year_emissions_tco2e": base["total_tco2e"],
        "after_levers_tco2e": after_levers["total_tco2e"],
        "levers": levers or {},
        "annual_reduction_pct": annual_reduction_pct,
        "base_year": base_year,
        "physical_risk_multiplier": round(physical_factor, 3),
        "scenarios": results,
        "headline": (f"Highest near-term exposure: {worst[1]['label']} - about INR "
                     f"{worst[1]['rows'][0]['total_climate_cost_inr'] / 1e7:,.2f} crore a year by 2030."),
        "note": "Scenario inputs are illustrative until replaced with NGFS data. Not a forecast.",
    }


def net_zero_pathway(base_tco2e: float, base_year: int, target_year: int, reduction_pct: float) -> list[dict]:
    """Straight-line pathway from the base year to the target (for target tracking charts)."""
    steps = target_year - base_year
    out = []
    for i in range(steps + 1):
        out.append({"year": base_year + i,
                    "target_tco2e": round(base_tco2e * (1 - reduction_pct / 100 * i / steps), 1)})
    return out
