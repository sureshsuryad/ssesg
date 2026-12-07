"""Unit tests for the calculation engines, with hand-calculated expected values."""
import pytest

from app.services import emissions, quality, scenarios, scoring
from tests.conftest import DATA_NOW, FY, TEST_SCENARIOS, TEST_SECTOR

FACTORS = {
    "E_DIESEL_L": {"scope": 1, "value": 2.68, "source": "t"},
    "E_LPG_KG": {"scope": 1, "value": 2.98, "source": "t"},
    "E_ELEC_GRID_KWH": {"scope": 2, "value": 0.727, "source": "t"},
    "E_ELEC_RE_KWH": {"scope": 2, "value": 0.0, "source": "t"},
}


def test_scope1_and_scope2_by_hand():
    v = {"E_DIESEL_L": 10_000, "E_ELEC_GRID_KWH": 100_000, "E_ELEC_RE_KWH": 50_000, "F_REVENUE_INR": 20_000_000}
    r = emissions.calculate(v, FACTORS)
    assert r["scope1_tco2e"] == pytest.approx(26.8)            # 10,000 x 2.68 / 1000
    assert r["scope2_market_tco2e"] == pytest.approx(72.7)     # 100,000 x 0.727 / 1000
    assert r["scope2_location_tco2e"] == pytest.approx(109.05) # 150,000 x 0.727 / 1000
    assert r["total_tco2e"] == pytest.approx(99.5)
    assert r["intensity_t_per_inr_crore"] == pytest.approx(49.75)
    assert r["renewable_share_pct"] == pytest.approx(33.3)
    assert r["complete"] is True


def test_missing_factor_is_reported_not_guessed():
    r = emissions.calculate({"E_DIESEL_L": 1000, "E_COAL_T": 5}, FACTORS)
    assert r["complete"] is False
    assert [m["metric"] for m in r["missing_factors"]] == ["E_COAL_T"]
    assert r["scope1_tco2e"] == pytest.approx(2.68)


def test_no_factors_at_all():
    r = emissions.calculate({"E_DIESEL_L": 1000}, {})
    assert r["total_tco2e"] == 0 and r["complete"] is False


def test_normalise_clips_and_inverts():
    assert scoring.normalise(50, 0, 100) == 50
    assert scoring.normalise(150, 0, 100) == 100
    assert scoring.normalise(1.0, 2.0, 0.0) == 50
    assert scoring.normalise(5, 2.0, 0.0) == 0


def test_score_needs_sector_settings():
    s = scoring.score(DATA_NOW, "pharma", {}, FACTORS)
    assert s["overall"] is None and s["configured"] is False


def test_score_with_settings():
    s = scoring.score(DATA_NOW, "manufacturing", TEST_SECTOR, FACTORS)
    assert 0 <= s["overall"] <= 100 and s["configured"]
    assert len(s["top_gaps"]) == 5
    better = dict(DATA_NOW, E_ELEC_RE_KWH=DATA_NOW["E_ELEC_RE_KWH"] * 3, E_ELEC_GRID_KWH=DATA_NOW["E_ELEC_GRID_KWH"] / 3)
    assert scoring.score(better, "manufacturing", TEST_SECTOR, FACTORS)["pillars"]["E"] > s["pillars"]["E"]


def test_quality_catches_errors_and_anomalies():
    q = quality.check({"S_EMP_TOTAL": 10, "S_EMP_FEMALE": 20, "E_DIESEL_L": 300, "E_COAL_T": 4},
                      {"E_DIESEL_L": 100}, FACTORS)
    messages = " ".join(i["message"] for i in q["issues"])
    assert "Female employees exceed total" in messages
    assert "+200%" in messages
    assert "No emission factor entered for Coal" in messages
    assert q["ready_to_report"] is False


def test_scenarios_need_settings():
    with pytest.raises(scenarios.ScenarioError):
        scenarios.run(DATA_NOW, FY, scenario_cfg={}, factors=FACTORS)


def test_levers_reduce_cost_and_need_inputs():
    plain = scenarios.run(DATA_NOW, FY, scenario_cfg=TEST_SCENARIOS, factors=FACTORS)
    green = scenarios.run(DATA_NOW, FY, 4, {"renewable_share_pct": 80, "efficiency_gain_pct": 10},
                          scenario_cfg=TEST_SCENARIOS, factors=FACTORS)
    assert green["after_levers_tco2e"] < plain["after_levers_tco2e"]
    assert green["scenarios"]["orderly"]["rows"][0]["carbon_cost_inr"] < plain["scenarios"]["orderly"]["rows"][0]["carbon_cost_inr"]
    with pytest.raises(scenarios.ScenarioError):
        scenarios.run(DATA_NOW, FY, 0, {"fuel_to_electric_pct": 50}, scenario_cfg=TEST_SCENARIOS, factors=FACTORS)


def test_scenario_cost_by_hand():
    v = {"E_DIESEL_L": 1000, "F_REVENUE_INR": 1e8, "F_EBITDA_INR": 1e7}
    cfg = {"x": {"label": "X", "carbon_price_inr_per_t": {"2030": 1000}, "grid_factor_change_pct": {"2030": 0},
                 "physical_risk_pct_revenue": {"2030": 1.0}}}
    row = scenarios.run(v, FY, scenario_cfg=cfg, factors=FACTORS)["scenarios"]["x"]["rows"][0]
    assert row["emissions_tco2e"] == pytest.approx(2.7, abs=0.05)   # 1000 L x 2.68 kg
    assert row["carbon_cost_inr"] == 2680                            # 2.68 t x 1000
    assert row["physical_risk_cost_inr"] == 1_000_000                # 1% of 10 crore


def test_pathway_hits_target():
    path = scenarios.net_zero_pathway(1000, 2025, 2030, 42)
    assert path[0]["target_tco2e"] == 1000 and path[-1]["target_tco2e"] == 580
