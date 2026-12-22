"""ESG consulting firms: team, clients, access through the firm, and the portfolio board."""
from datetime import date, timedelta

from app.services import portfolio
from tests.conftest import FY, login

TODAY = date(2026, 6, 1)


def h(**kw):
    base = {"deadline": TODAY + timedelta(days=60), "today": TODAY, "ready": False, "required_missing": 0,
            "waiting_approval": 0, "overdue_tasks": 0}
    return portfolio.health(**{**base, **kw})


def test_health_rules_use_counts_and_the_firms_deadline():
    assert h(ready=True)["level"] == "done"
    assert h(deadline=TODAY - timedelta(days=3))["reason"] == "Deadline passed 3 day(s) ago"
    assert h(deadline=TODAY + timedelta(days=10), required_missing=4)["level"] == "red"
    assert h(deadline=TODAY + timedelta(days=10))["level"] == "amber"
    assert h(deadline=None)["reason"] == "No deadline set"
    assert h(overdue_tasks=2)["level"] == "amber"
    assert h(waiting_approval=5)["reason"].startswith("5 value")
    assert h(started=False)["reason"] == "No data entered yet"
    assert h()["level"] == "green" and h()["reason"] == "60 day(s) left"


def test_portfolio_sorts_most_urgent_first():
    rows = [{"name": "B", "health": {"level": "green", "days_left": 50}, "waiting_approval": 0},
            {"name": "A", "health": {"level": "red", "days_left": -2}, "waiting_approval": 3},
            {"name": "C", "health": {"level": "amber", "days_left": 20}, "waiting_approval": 1}]
    out = portfolio.sort_rows(rows)
    assert [r["name"] for r in out] == ["A", "C", "B"]
    s = portfolio.summary(out)
    assert s["red"] == 1 and s["waiting_approval"] == 4 and s["due_30_days"] == 1


def _signup(client, email, name="Person"):
    r = client.post("/auth/register", json={"name": name, "email": email, "password": "firm-pass-123"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_firm_runs_clients_end_to_end(client):
    partner = _signup(client, "partner@firm.test", "Priya Partner")
    assert client.get("/firms/mine", headers=partner).json()["firm"] is None
    fid = client.post("/firms", headers=partner, json={"name": "Green Advisors LLP"}).json()["firm"]["id"]
    assert client.post("/firms", headers=partner, json={"name": "Again"}).status_code == 409

    r = client.post(f"/firms/{fid}/members", headers=partner,
                    json={"email": "consultant@firm.test", "role": "consultant", "name": "Kiran", "password": "kiran-pass-123"})
    assert r.status_code == 201 and r.json()["new_account"]
    consultant = login(client, "consultant@firm.test", "kiran-pass-123")
    assert client.post(f"/firms/{fid}/members", headers=consultant,
                       json={"email": "x@firm.test", "role": "partner"}).status_code == 403

    deadline = (date.today() + timedelta(days=45)).isoformat()
    new = client.post(f"/firms/{fid}/clients", headers=partner, json={
        "name": "Client One Ltd", "sector": "manufacturing", "service": "brsr", "deadline": deadline,
        "lead_email": "consultant@firm.test", "contact_email": "cfo@clientone.test", "contact_name": "Asha CFO",
        "contact_password": "asha-pass-123", "contact_role": "data_entry"})
    assert new.status_code == 201, new.text
    cid = new.json()["company_id"]
    assert client.post(f"/firms/{fid}/clients", headers=partner, json={
        "name": "Bad lead", "sector": "manufacturing", "lead_email": "cfo@clientone.test"}).status_code == 422

    # the consultant reaches the client through the firm, as approver, and sees it in their list
    assert client.get(f"/companies/{cid}/my-role", headers=consultant).json()["role"] == "approver"
    assert [c["id"] for c in client.get("/companies", headers=consultant).json()] == [cid]
    assert client.get("/auth/me", headers=partner).json()["companies"][0]["role"] == "admin"
    # the client's contact sees only their own company, not the firm
    cfo = login(client, "cfo@clientone.test", "asha-pass-123")
    assert client.get(f"/firms/{fid}/portfolio", headers=cfo, params={"fy": FY}).status_code == 404
    # an outsider sees nothing
    outsider = _signup(client, "out@else.test")
    assert client.get(f"/companies/{cid}", headers=outsider).status_code == 404

    # the client enters data; the consultant approves it (four-eyes still applies)
    rows = client.put(f"/companies/{cid}/values", headers=cfo,
                      json={"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 1000}]}).json()
    client.post(f"/companies/{cid}/values/submit", headers=cfo, json={"value_ids": [rows[0]["id"]]})
    board = client.get(f"/firms/{fid}/portfolio", headers=consultant, params={"fy": FY}).json()
    row = board["clients"][0]
    assert row["name"] == "Client One Ltd" and row["lead"] == "Kiran" and row["waiting_approval"] == 1
    assert row["health"]["level"] == "amber" and board["summary"]["clients"] == 1
    assert client.post(f"/companies/{cid}/values/approve", headers=consultant,
                       json={"value_ids": [rows[0]["id"]]}).status_code == 200

    # partner updates the engagement; consultant may not
    body = {"service": "ghg", "deadline": None}
    assert client.put(f"/firms/{fid}/clients/{cid}", headers=consultant, json=body).status_code == 403
    assert client.put(f"/firms/{fid}/clients/{cid}", headers=partner, json=body).json()["service"] == "ghg"

    # link a company the partner already runs
    own = client.post("/companies", headers=partner, json={"name": "Own Co", "sector": "services"}).json()["id"]
    assert client.post(f"/firms/{fid}/clients/link", headers=partner, json={"company_id": own}).status_code == 201
    assert client.post(f"/firms/{fid}/clients/link", headers=partner, json={"company_id": own}).status_code == 409
    assert len(client.get(f"/firms/{fid}/portfolio", headers=partner, params={"fy": FY}).json()["clients"]) == 2

    # removing a consultant removes their access to clients
    kid = client.get("/firms/mine", headers=partner).json()["team"]
    kiran = next(t for t in kid if t["email"] == "consultant@firm.test")["user_id"]
    assert client.delete(f"/firms/{fid}/members/{kiran}", headers=partner).status_code == 204
    assert client.get(f"/companies/{cid}", headers=consultant).status_code == 404
