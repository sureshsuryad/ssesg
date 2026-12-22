"""Home: company profile, the auditor role and the one next step per person."""
from app.services import journey
from tests.conftest import FY, add_member

BASE = dict(setup={"profile_done": True, "sites": 1, "members": 2},
            collect={"filled": 10, "total_metrics": 30, "required_missing": [], "drafts_mine": 0, "drafts": 0},
            review={"rows": 10, "submitted": 0, "approved": 10, "rejected_mine": 0, "quality_errors": 0,
                    "evidence_pct": 100.0},
            report={"brsr_core_pct": 80.0, "ready_to_report": True})


def _with(**over):
    out = {k: dict(v) for k, v in BASE.items()}
    for k, v in over.items():
        out[k].update(v)
    return out


def test_next_step_follows_the_journey_and_the_role():
    assert journey.build(role="admin", fy=FY, **_with(setup={"profile_done": False}))["next"]["key"] == "setup"
    assert journey.build(role="admin", fy=FY, **_with(setup={"sites": 0}))["next"]["key"] == "sites"
    queue = _with(review={"submitted": 4})
    assert journey.build(role="approver", fy=FY, **queue)["next"]["key"] == "approvals"
    assert journey.build(role="data_entry", fy=FY, **queue)["next"]["key"] != "approvals"
    missing = journey.build(role="data_entry", fy=FY, **_with(collect={"required_missing": list("ABCDE")}))
    assert missing["next"]["key"] == "data" and "and 2 more" in missing["next"]["detail"]
    sent_back = journey.build(role="data_entry", fy=FY, **_with(review={"rejected_mine": 2}))
    assert sent_back["next"]["title"].startswith("2 of your values were sent back")
    assert journey.build(role="admin", fy=FY, **_with(review={"evidence_pct": 40.0}))["next"]["key"] == "evidence"
    assert journey.build(role="auditor", fy=FY, **_with())["next"]["key"] == "reports"
    done = journey.build(role="admin", fy=FY, **_with())
    assert done["next"]["key"] == "reports" and all(s["done"] for s in done["steps"].values())


def test_profile_is_admin_only_and_audited(client, company, team):
    p = client.get(f"/companies/{company}/profile").json()
    assert p["setup_done"] is False and p["currency"] == "INR" and "scope3" in p["modules"]
    body = {"country": "GB", "currency": "GBP", "reporting_period": "jan_dec", "base_year": "FY2024-25",
            "boundary": "financial_control", "modules": ["scope3"]}
    assert client.put(f"/companies/{company}/profile", json=body, headers=team["maker"]).status_code == 403
    saved = client.put(f"/companies/{company}/profile", json=body).json()
    assert saved["setup_done"] is True and saved["modules"] == ["scope3"] and saved["currency"] == "GBP"
    bad = client.put(f"/companies/{company}/profile", json={**body, "modules": ["magic"]})
    assert bad.status_code == 422
    assert any(a["entity"] == "company_profile" for a in client.get("/audit", params={"company_id": company}).json())


def test_home_for_each_person(client, company, team):
    admin = client.get(f"/companies/{company}/home", params={"fy": FY}).json()
    assert admin["role"] == "admin" and admin["next"]["key"] == "setup"
    assert admin["steps"]["collect"]["detail"].endswith("metrics filled")
    maker = client.get(f"/companies/{company}/home", params={"fy": FY}, headers=team["maker"]).json()
    assert maker["next"]["key"] == "data" and maker["next"]["title"].startswith("Send your")
    ids = [v["id"] for v in client.get(f"/companies/{company}/values", params={"fy": FY}).json()]
    client.post(f"/companies/{company}/values/submit", json={"value_ids": ids}, headers=team["maker"])
    checker = client.get(f"/companies/{company}/home", params={"fy": FY}, headers=team["checker"]).json()
    assert checker["next"]["key"] == "approvals" and checker["waiting"][0]["key"] == "approvals"

    auditor = add_member(client, company, "auditor@test.in", "auditor")
    seen = client.get(f"/companies/{company}/home", params={"fy": FY}, headers=auditor).json()
    assert seen["role"] == "auditor" and seen["next"]["key"] in ("dashboard", "reports")
    assert client.get(f"/companies/{company}/dashboard", params={"fy": FY}, headers=auditor).status_code == 200
    r = client.put(f"/companies/{company}/values", headers=auditor,
                   json={"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 1}]})
    assert r.status_code == 403


def test_simple_mode_is_the_default_and_can_be_switched_off(client, company):
    url = f"/companies/{company}/profile"
    assert client.get(url).json()["simple"] is True
    body = {"country": "IN", "currency": "INR", "reporting_period": "apr_mar", "boundary": "operational_control",
            "modules": ["scope3", "act"], "simple": False}
    saved = client.put(url, json=body).json()
    assert saved["simple"] is False and saved["modules"] == ["scope3", "act"]
    assert client.put(url, json={**body, "simple": True}).json()["simple"] is True


def test_home_counts_for_the_welcome_guide(client, company):
    start = client.get(f"/companies/{company}/home", params={"fy": "FY2025-26"}).json()["start"]
    assert start["sites"] == 1 and start["members"] >= 2 and start["values"] > 0 and start["sent"] == 0
