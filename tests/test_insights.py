"""Insights: unusual months, SDG view, double materiality and product footprints."""
import pytest

from app.reference import materiality_topics, metrics, sdg_map
from app.services import insights
from tests.conftest import FY, TEST_SCOPE3_FACTORS


def test_unusual_months_use_a_robust_test_and_need_six_months():
    assert insights.unusual_months({1: 100, 2: 5000}) == []
    normal = {m: 100 + m for m in range(1, 12)}
    assert insights.unusual_months(normal) == []
    spike = insights.unusual_months({**normal, 12: 1000})
    assert [u["month"] for u in spike] == [12] and spike[0]["z"] > 3.5
    flat = insights.unusual_months({**{m: 50 for m in range(1, 12)}, 12: 51})
    assert [u["month"] for u in flat] == [12]


def test_sdg_view_links_only_known_metrics():
    view = insights.sdg_view(sdg_map(), metrics(), {"E_WATER_WITHDRAWAL_KL": 10})
    water = next(g for g in view if g["goal"] == 6)
    assert water["reported"] == 1 and water["linked"] == 2
    assert all(m["metric_code"] in metrics() for g in view for m in g["metrics"])


def test_double_materiality_needs_the_companys_threshold():
    topics = materiality_topics()
    none = insights.materiality(topics, {"climate": {"impact": 5, "financial": 2}}, None)
    assert none["material"] == [] and "threshold" in none["message"]
    r = insights.materiality(topics, {"climate": {"impact": 5, "financial": 2},
                                      "water": {"impact": 2, "financial": 4},
                                      "air": {"impact": 2, "financial": 2}}, 4)
    assert r["material"] == ["Climate change (GHG emissions)", "Water and effluents"]
    assert next(t for t in r["topics"] if t["key"] == "water")["basis"] == ["financial"]


def test_product_footprint_adds_materials_and_allocated_own_emissions():
    factors = {"steel_kg": {"value": 2, "unit": "kg"}}  # kg CO2e per kg, as entered in Settings
    fp = insights.product_footprint({"id": 1, "unit": "pump", "annual_output": 1000, "allocation_pct": 10},
                                    [{"description": "Steel", "factor_key": "steel_kg", "quantity_per_unit": 50}],
                                    factors, 500, True)
    # materials 50 kg x 2 kgCO2e/kg = 100 kg = 0.1 t; own 500 x 10% / 1000 = 0.05 t per pump
    assert fp["materials_kgco2e_per_unit"] == pytest.approx(100)
    assert fp["own_operations_kgco2e_per_unit"] == pytest.approx(50)
    assert fp["total_kgco2e_per_unit"] == pytest.approx(150)
    missing = insights.product_footprint({"id": 1, "unit": "pump", "annual_output": 1000, "allocation_pct": 10},
                                         [{"description": "Copper", "factor_key": "nope", "quantity_per_unit": 1}],
                                         factors, 500, False)
    assert missing["total_kgco2e_per_unit"] is None and len(missing["missing"]) == 2


def test_insights_api(client, company, team):
    cid = company
    assert len(client.get(f"/companies/{cid}/sdg", params={"fy": FY}).json()["goals"]) == len(sdg_map()["goals"])

    url = f"/companies/{cid}/materiality"
    assert client.get(url, params={"fy": FY}).json()["message"].startswith("Set the threshold")
    body = {"fy": FY, "threshold": 4, "topics": [{"topic_key": "climate", "impact": 5, "financial": 4,
                                                  "rationale": "Coal-heavy grid"}]}
    assert client.put(url, json=body, headers=team["maker"]).status_code == 403
    assert client.put(url, json={**body, "topics": [{"topic_key": "magic", "impact": 1, "financial": 1}]}).status_code == 422
    saved = client.put(url, json=body).json()
    assert saved["threshold"] == 4 and saved["material"] == ["Climate change (GHG emissions)"]

    for f in TEST_SCOPE3_FACTORS:
        assert client.put("/settings/scope3-factors", json=f).status_code == 200
    p = client.post(f"/companies/{cid}/products", headers=team["maker"],
                    json={"name": "Cotton yarn", "unit": "tonne of yarn", "fy": FY, "annual_output": 2000,
                          "allocation_pct": 60})
    assert p.status_code == 201
    pid = p.json()["id"]
    bad = client.post(f"/companies/{cid}/products/{pid}/materials", headers=team["maker"],
                      json={"description": "Fibre", "factor_key": "nope", "quantity_per_unit": 1})
    assert bad.status_code == 422
    fp = client.post(f"/companies/{cid}/products/{pid}/materials", headers=team["maker"],
                     json={"description": "Inbound trucking", "factor_key": "road_freight_tkm",
                           "quantity_per_unit": 300}).json()["footprint"]
    assert fp["materials_kgco2e_per_unit"] == pytest.approx(30)  # 300 tonne-km x 0.1 kg
    listed = client.get(f"/companies/{cid}/products").json()
    assert listed["products"][0]["name"] == "Cotton yarn" and listed["factors"]
    assert client.delete(f"/companies/{cid}/products/{pid}", headers=team["maker"]).status_code == 403
    assert client.delete(f"/companies/{cid}/products/{pid}").status_code == 204


def test_monthly_sheet_flags_an_unusual_month(client, company, team):
    url = f"/companies/{company}/monthly"
    entries = [{"metric_code": "E_DIESEL_L", "month": m, "value": 1000 + m} for m in range(1, 12)]
    entries.append({"metric_code": "E_DIESEL_L", "month": 12, "value": 90000})
    assert client.put(url, headers=team["maker"], json={"fy": "FY2023-24", "entries": entries}).status_code == 200
    sheet = client.get(url, params={"fy": "FY2023-24"}).json()
    diesel = next(m for m in sheet["metrics"] if m["metric_code"] == "E_DIESEL_L")
    assert [u["month"] for u in diesel["unusual"]] == [12] and "modified z-score" in sheet["unusual_rule"]
