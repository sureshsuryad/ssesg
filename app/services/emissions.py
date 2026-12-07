"""GHG Protocol Scope 1 and Scope 2 engine (pure functions, unit-tested)."""
from app.reference import emission_factors

CRORE = 1e7
SCOPE2_MARKET_NOTE = (
    "Market-based Scope 2 counts renewable electricity at zero only when it is backed by valid "
    "instruments (RECs, green tariff or PPA). Remaining grid electricity uses the CEA grid-average "
    "factor because India has no published residual-mix factor (GHG Protocol Scope 2 Guidance)."
)


def calculate(values: dict[str, float], factors: dict[str, dict] | None = None) -> dict:
    factors = factors or emission_factors()
    lines = []
    scope1_kg = 0.0
    scope2_location_kg = 0.0
    scope2_market_kg = 0.0
    grid = factors["E_ELEC_GRID_KWH"]["value"]

    for code, f in factors.items():
        qty = values.get(code)
        if qty is None:
            continue
        kg = qty * f["value"]
        if f["scope"] == 1:
            scope1_kg += kg
        elif code == "E_ELEC_GRID_KWH":
            scope2_location_kg += kg
            scope2_market_kg += kg
        elif code == "E_ELEC_RE_KWH":
            # Location-based counts all electricity at the grid average;
            # market-based uses the contractual (renewable) factor.
            scope2_location_kg += qty * grid
            scope2_market_kg += kg
        lines.append({
            "metric": code, "quantity": qty, "factor": f["value"], "factor_unit": f["unit"],
            "scope": f["scope"], "tco2e": round(kg / 1000, 3), "source": f["source"], "verify": f.get("verify", False),
        })

    s1 = scope1_kg / 1000
    s2_loc = scope2_location_kg / 1000
    s2_mkt = scope2_market_kg / 1000
    total = s1 + s2_mkt
    revenue = values.get("F_REVENUE_INR")
    employees = values.get("S_EMP_TOTAL")
    grid_kwh = values.get("E_ELEC_GRID_KWH", 0.0)
    re_kwh = values.get("E_ELEC_RE_KWH", 0.0)
    elec = grid_kwh + re_kwh

    return {
        "scope1_tco2e": round(s1, 2),
        "scope2_location_tco2e": round(s2_loc, 2),
        "scope2_market_tco2e": round(s2_mkt, 2),
        "total_tco2e": round(total, 2),
        "intensity_t_per_inr_crore": round(total / (revenue / CRORE), 3) if revenue else None,
        "intensity_t_per_employee": round(total / employees, 3) if employees else None,
        "renewable_share_pct": round(re_kwh / elec * 100, 1) if elec else None,
        "lines": lines,
        "method": "GHG Protocol; total uses market-based Scope 2",
        "scope2_market_note": SCOPE2_MARKET_NOTE,
    }
