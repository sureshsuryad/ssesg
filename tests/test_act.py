"""Act: target on-track check, reduction projects against the gap, carbon credits kept apart from gross emissions."""
from app.services import act
from tests.conftest import FY, PREV_FY


def test_progress_follows_the_users_straight_line():
    assert act.expected_on_path(100, 2025, 2030, 50, 2025) == 100
    assert act.expected_on_path(100, 2025, 2030, 50, 2027) == 80
    assert act.expected_on_path(100, 2025, 2030, 50, 2040) == 50
    on = act.progress(100, 2025, 2030, 50, 2026, 85, True)
    assert on["status"] == "on_track" and on["expected_tco2e"] == 90 and on["still_to_cut_tco2e"] == 35
    off = act.progress(100, 2025, 2030, 50, 2026, 95, True)
    assert off["status"] == "off_track" and off["gap_tco2e"] == 5
    assert act.progress(100, 2025, 2030, 50, 2026, 95, False)["status"] == "no_data"
    assert act.progress(None, 2025, 2030, 50, 2026, 95, True)["status"] == "no_data"


def test_projects_cost_only_when_the_inputs_are_entered():
    s = act.projects_summary([
        {"name": "LED", "status": "done", "expected_tco2e_per_year": 10, "capex_inr": 100000, "life_years": 10,
         "annual_saving_inr": 5000},
        {"name": "Solar", "status": "planned", "expected_tco2e_per_year": 30, "capex_inr": None, "life_years": None},
        {"name": "Idea", "status": "idea", "expected_tco2e_per_year": 50},
    ], still_to_cut=80)
    assert s["committed_tco2e_per_year"] == 40 and s["covered_pct"] == 50.0
    led = next(p for p in s["projects"] if p["name"] == "LED")
    assert led["cost_inr_per_tco2e"] == 500  # (100000/10 - 5000) / 10
    assert next(p for p in s["projects"] if p["name"] == "Solar")["cost_inr_per_tco2e"] is None


def test_credits_are_beside_gross_never_subtracted():
    s = act.credits_summary([
        {"status": "retired", "retired_fy": FY, "quantity_tco2e": 100, "credit_type": "removal"},
        {"status": "retired", "retired_fy": PREV_FY, "quantity_tco2e": 50, "credit_type": "avoidance"},
        {"status": "held", "retired_fy": None, "quantity_tco2e": 20, "credit_type": "avoidance"},
    ], FY, 1000)
    assert s["gross_tco2e"] == 1000 and s["retired_tco2e"] == 100 and s["held_tco2e"] == 20
    assert s["retired_removals_tco2e"] == 100 and s["retired_vs_gross_pct"] == 10.0
    assert "never subtracted" in s["message"]


def test_act_api(client, company, team):
    cid = company
    t = client.post(f"/companies/{cid}/targets", json={"name": "Cut 50% by 2030", "base_fy": PREV_FY,
                                                       "target_year": 2030, "reduction_pct": 50}).json()
    assert client.put(f"/companies/{cid}/targets/{t['id']}/detail", headers=team["maker"],
                      json={"scope": "s12"}).status_code == 403
    d = client.put(f"/companies/{cid}/targets/{t['id']}/detail",
                   json={"scope": "s12", "kind": "near_term", "sbti_status": "committed"})
    assert d.status_code == 200
    summary = client.get(f"/companies/{cid}/act", params={"fy": FY}).json()
    tgt = summary["targets"][0]
    assert tgt["detail"]["sbti_status"] == "committed"
    assert tgt["progress"]["status"] in ("on_track", "off_track") and tgt["progress"]["year"] == 2026

    bad = client.post(f"/companies/{cid}/projects", headers=team["maker"],
                      json={"name": "Solar rooftop", "lever": "magic", "scope": 2, "expected_tco2e_per_year": 300})
    assert bad.status_code == 422
    p = client.post(f"/companies/{cid}/projects", headers=team["maker"],
                    json={"name": "Solar rooftop", "lever": "renewable_electricity", "scope": 2, "status": "planned",
                          "expected_tco2e_per_year": 300, "capex_inr": 30000000, "life_years": 25,
                          "annual_saving_inr": 900000})
    assert p.status_code == 201
    upd = client.put(f"/companies/{cid}/projects/{p.json()['id']}", headers=team["maker"],
                     json={**p.json(), "status": "in_progress"})
    assert upd.json()["status"] == "in_progress"
    s = client.get(f"/companies/{cid}/act", params={"fy": FY}).json()["projects"]
    assert s["committed_tco2e_per_year"] == 300 and s["projects"][0]["cost_inr_per_tco2e"] == 1000
    assert "covered_pct" in s

    credit = {"registry": "Verra", "project_name": "Wind farm", "serial": "VCS-1-2-3", "credit_type": "avoidance",
              "vintage": 2024, "quantity_tco2e": 500, "status": "retired", "retired_fy": FY}
    assert client.post(f"/companies/{cid}/credits", headers=team["maker"], json=credit).status_code == 403
    assert client.post(f"/companies/{cid}/credits", headers=team["checker"],
                       json={**credit, "retired_fy": None}).status_code == 422
    c = client.post(f"/companies/{cid}/credits", headers=team["checker"], json=credit)
    assert c.status_code == 201 and c.json()["registry"] == "Verra"
    assert client.put(f"/companies/{cid}/credits/{c.json()['id']}", headers=team["checker"],
                      json={**credit, "status": "held", "retired_fy": None}).status_code == 409
    after = client.get(f"/companies/{cid}/act", params={"fy": FY}).json()
    assert after["credits"]["retired_tco2e"] == 500
    gross = client.get(f"/companies/{cid}/emissions", params={"fy": FY}).json()["total_tco2e"]
    assert after["credits"]["gross_tco2e"] == gross  # gross unchanged by credits
    entities = {a["entity"] for a in client.get("/audit", params={"company_id": cid}).json()}
    assert {"target_detail", "reduction_project", "carbon_credit"} <= entities
    assert client.delete(f"/companies/{cid}/projects/{p.json()['id']}", headers=team["maker"]).status_code == 403
    assert client.delete(f"/companies/{cid}/projects/{p.json()['id']}").status_code == 204
