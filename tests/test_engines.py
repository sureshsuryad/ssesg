"""Unit tests for the calculation engines, with hand-calculated expected values."""
import pytest

from app.services import emissions, quality, scenarios, scoring

FACTORS = {
    "E_DIESEL_L": {"scope": 1, "value": 2.68, "unit": "kgCO2e/litre", "source": "t"},
    "E_ELEC_GRID_KWH": {"scope": 2, "value": 0.727, "unit": "kgCO2e/kWh", "source": "t"},
    "E_ELEC_RE_KWH": {"scope": 2, "value": 0.0, "unit": "kgCO2e/kWh", "source": "t"},
}


def test_scope1_and_scope2_by_hand():
    v = {"E_DIESEL_L": 10_000, "E_ELEC_GRID_KWH": 100_000, "E_ELEC_RE_KWH": 50_000, "F_REVENUE_INR": 20_000_000}
    r = emissions.calculate(v, FACTORS)
    assert r["scope1_tco2e"] == pytest.approx(26.8)            # 10,000 x 2.68 / 1000
    assert r["scope2_market_tco2e"] == pytest.approx(72.7)     # 100,000 x 0.727 / 1000
    assert r["scope2_location_tco2e"] == pytest.approx(109.05) # 150,000 x 0.727 / 1000
    assert r["total_tco2e"] == pytest.approx(99.5)
    assert r["intensity_t_per_inr_crore"] == pytest.approx(49.75)  # 99.5 / 2 crore
    assert r["renewable_share_pct"] == pytest.approx(33.3)
    assert "residual-mix" in r["scope2_market_note"]


def test_emissions_with_no_data():
    r = emissions.calculate({}, FACTORS)
    assert r["total_tco2e"] == 0 and r["intensity_t_per_inr_crore"] is None


def test_normalise_clips_and_inverts():
    assert scoring.normalise(50, 0, 100) == 50
    assert scoring.normalise(150, 0, 100) == 100
    assert scoring.normalise(1.0, 2.0, 0.0) == 50   # lower-is-better metric
    assert scoring.normalise(5, 2.0, 0.0) == 0


def test_score_range_and_gaps():
    from scripts.seed_demo import FY25
    s = scoring.score(FY25, "manufacturing")
    assert 0 <= s["overall"] <= 100
    assert set(s["pillars"]) == {"E", "S", "G"}
    assert len(s["top_gaps"]) == 5
    assert s["top_gaps"][0]["potential_points"] >= s["top_gaps"][-1]["potential_points"]


def test_better_data_gives_better_score():
    from scripts.seed_demo import FY25
    better = dict(FY25, E_ELEC_RE_KWH=FY25["E_ELEC_RE_KWH"] * 3, E_ELEC_GRID_KWH=FY25["E_ELEC_GRID_KWH"] / 3)
    assert scoring.score(better, "manufacturing")["pillars"]["E"] > scoring.score(FY25, "manufacturing")["pillars"]["E"]


def test_quality_catches_errors_and_anomalies():
    q = quality.check({"S_EMP_TOTAL": 10, "S_EMP_FEMALE": 20, "E_DIESEL_L": 300}, {"E_DIESEL_L": 100})
    messages = " ".join(i["message"] for i in q["issues"])
    assert "Female employees exceed total" in messages
    assert "+200%" in messages
    assert q["ready_to_report"] is False


def test_levers_reduce_emissions():
    from scripts.seed_demo import FY25
    plain = scenarios.run(FY25)
    green = scenarios.run(FY25, 4, {"renewable_share_pct": 80, "efficiency_gain_pct": 10})
    assert green["after_levers_tco2e"] < plain["after_levers_tco2e"]
    nz_plain = plain["scenarios"]["net_zero_2050"]["rows"][0]["carbon_cost_inr"]
    nz_green = green["scenarios"]["net_zero_2050"]["rows"][0]["carbon_cost_inr"]
    assert nz_green < nz_plain


def test_pathway_hits_target():
    path = scenarios.net_zero_pathway(1000, 2025, 2030, 42)
    assert path[0]["target_tco2e"] == 1000 and path[-1]["target_tco2e"] == 580
