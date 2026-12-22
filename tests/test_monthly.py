"""Monthly data by site, unit conversion, roll-up to the year, data owners and tasks."""
from datetime import date

import pytest

from app.services import monthly, units
from tests.conftest import FY, MAKER

OLD_FY = "FY2023-24"  # a year with no yearly values, so every month is open


def test_units_convert_by_definition_only():
    assert units.convert(2, "MWh", "kWh") == 2000
    assert units.convert(36, "GJ", "kWh") == pytest.approx(10000)
    assert units.convert(1.5, "crore", "INR") == 15_000_000
    assert units.convert(3, "kL", "litre") == 3000
    with pytest.raises(ValueError, match="Use one of"):
        units.convert(1, "litre", "kWh")  # needs a heat content: a reference value, not a definition
    assert units.choices("count") == ["count"]


def test_months_follow_the_reporting_year():
    india = monthly.months("FY2025-26")
    assert india[0]["label"] == "Apr 2025" and india[-1]["label"] == "Mar 2026"
    assert india[-1]["end"] == date(2026, 3, 31) and india[10]["end"] == date(2026, 2, 28)
    cal = monthly.months("FY2025-26", "jan_dec")
    assert cal[0]["label"] == "Jan 2025" and cal[-1]["label"] == "Dec 2025"


def test_rollup_needs_every_month():
    part = monthly.rollup({1: 10.0, 2: 5.0}, FY)
    assert part["complete"] is False and part["filled"] == 2 and "Jun 2025" in part["missing"]
    full = monthly.rollup({m: 1.0 for m in range(1, 13)}, FY)
    assert full["complete"] and full["total"] == 12 and full["span"] == "Apr 2025 – Mar 2026"


def test_tasks_overdue_due_soon_and_sent_back():
    owner = {"id": 1, "metric_code": "E_DIESEL_L", "label": "Diesel", "site_id": None, "site": None,
             "email": "a@b.in", "frequency": "monthly", "due_days": 10}
    today = date(2025, 6, 5)  # April due 10 May (overdue), May due 10 June (due soon), June not yet listed
    out = monthly.tasks([owner], set(), {}, FY, today)
    assert [(t["period"], t["state"]) for t in out] == [("Apr 2025", "overdue"), ("May 2025", "due_soon")]
    assert monthly.tasks([owner], {("E_DIESEL_L", None, 1)}, {}, FY, today)[0]["period"] == "May 2025"
    assert monthly.tasks([owner], set(), {("E_DIESEL_L", None): "approved"}, FY, today) == []
    assert monthly.tasks([owner], set(), {("E_DIESEL_L", None): "rejected"}, FY, today)[0]["state"] == "sent_back"
    yearly = owner | {"frequency": "yearly", "metric_code": "S_EMP_TOTAL"}
    assert monthly.tasks([yearly], set(), {}, FY, date(2026, 4, 1))[0]["state"] == "due_soon"
    assert monthly.tasks([yearly], set(), {}, FY, date(2026, 5, 1))[0]["state"] == "overdue"


def _site(client, cid):
    return client.get(f"/companies/{cid}/sites").json()[0]["id"]


def test_monthly_worksheet_and_rollup(client, company, team):
    site = _site(client, company)
    url = f"/companies/{company}/monthly"
    sheet = client.get(url, params={"fy": OLD_FY, "site_id": site}).json()
    assert sheet["months"][0]["label"] == "Apr 2023"
    codes = [m["metric_code"] for m in sheet["metrics"]]
    assert "E_ELEC_GRID_KWH" in codes and "S_EMP_TOTAL" not in codes
    elec = next(m for m in sheet["metrics"] if m["metric_code"] == "E_ELEC_GRID_KWH")
    assert elec["units"] == ["kWh", "MWh", "GJ"] and elec["rollup"]["total"] is None

    entries = [{"metric_code": "E_ELEC_GRID_KWH", "month": m, "value": 2, "unit": "MWh"} for m in range(1, 12)]
    r = client.put(url, headers=team["maker"], json={"fy": OLD_FY, "site_id": site, "entries": entries})
    assert r.status_code == 200 and r.json()["saved"] == 11
    bad_unit = client.put(url, headers=team["maker"], json={"fy": OLD_FY, "site_id": site, "entries": [
        {"metric_code": "E_ELEC_GRID_KWH", "month": 12, "value": 1, "unit": "litre"}]})
    assert bad_unit.status_code == 422
    yearly_only = client.put(url, headers=team["maker"], json={"fy": OLD_FY, "entries": [
        {"metric_code": "S_EMP_TOTAL", "month": 1, "value": 1}]})
    assert yearly_only.status_code == 422

    roll = f"{url}/rollup"
    missing = client.post(roll, headers=team["maker"], json={"fy": OLD_FY, "site_id": site,
                                                             "metric_codes": ["E_ELEC_GRID_KWH"]})
    assert missing.status_code == 422 and "Mar 2024" in missing.json()["detail"]["errors"][0]
    client.put(url, headers=team["maker"], json={"fy": OLD_FY, "site_id": site, "entries": [
        {"metric_code": "E_ELEC_GRID_KWH", "month": 12, "value": 2000}]})
    done = client.post(roll, headers=team["maker"], json={"fy": OLD_FY, "site_id": site,
                                                          "metric_codes": ["E_ELEC_GRID_KWH"]})
    assert done.status_code == 200 and done.json()["saved"][0] == {
        "metric_code": "E_ELEC_GRID_KWH", "value": 24000, "status": "draft"}
    values = client.get(f"/companies/{company}/values", params={"fy": OLD_FY}).json()
    row = next(v for v in values if v["metric_code"] == "E_ELEC_GRID_KWH")
    assert row["entry_method"] == "monthly" and row["site_id"] == site and "Sum of 12 months" in row["note"]

    # approved year locks its months
    client.post(f"/companies/{company}/values/submit", headers=team["maker"], json={"value_ids": [row["id"]]})
    client.post(f"/companies/{company}/values/approve", headers=team["checker"], json={"value_ids": [row["id"]]})
    locked = client.put(url, headers=team["maker"], json={"fy": OLD_FY, "site_id": site, "entries": [
        {"metric_code": "E_ELEC_GRID_KWH", "month": 1, "value": None}]})
    assert locked.status_code == 409
    assert any(a["entity"] == "monthly_value" for a in client.get("/audit", params={"company_id": company}).json())


def test_owners_tasks_and_home(client, company, team):
    url = f"/companies/{company}/owners"
    body = {"metric_code": "E_DIESEL_L", "email": MAKER, "frequency": "monthly", "due_days": 10}
    assert client.put(url, json=body, headers=team["maker"]).status_code == 403
    assert client.put(url, json={**body, "email": "nobody@x.in"}).status_code == 422
    assert client.put(url, json={**body, "metric_code": "S_EMP_TOTAL"}).status_code == 422
    owner = client.put(url, json=body).json()
    assert owner["email"] == MAKER and owner["frequency"] == "monthly"
    assert client.put(url, json={**body, "due_days": 20}).json()["id"] == owner["id"]  # same metric: updated

    t = client.get(f"/companies/{company}/tasks", params={"fy": OLD_FY}, headers=team["maker"]).json()
    assert t["counts"]["overdue"] == 12 and t["tasks"][0]["period"] == "Apr 2023"
    assert client.get(f"/companies/{company}/tasks", params={"fy": OLD_FY}, headers=team["checker"]).json()["tasks"] == []
    team_view = client.get(f"/companies/{company}/tasks", params={"fy": OLD_FY, "mine": False},
                           headers=team["checker"]).json()
    assert len(team_view["tasks"]) == 12

    home = client.get(f"/companies/{company}/home", params={"fy": OLD_FY}, headers=team["maker"]).json()
    assert home["next"]["key"] == "tasks" and home["next"]["title"].startswith("12 of your data tasks")

    assert client.delete(f"{url}/{owner['id']}").status_code == 204
    assert client.get(url).json() == []
