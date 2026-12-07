"""Sign-in, roles and per-company access."""
from app import config

FY = "FY2025-26"


def test_register_login_me(client, signup, login):
    signup("Asha@Test.in", name="Asha")
    headers = login("asha@test.in")  # email is case-insensitive
    me = client.get("/auth/me", headers=headers).json()
    assert me["email"] == "asha@test.in" and me["companies"] == []
    assert client.post("/auth/register", json={"name": "Asha", "email": "asha@test.in",
                                               "password": "another-pass"}).status_code == 409
    assert client.post("/auth/login", json={"email": "asha@test.in", "password": "wrong"}).status_code == 401
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401


def test_short_password_and_bad_email_rejected(client):
    assert client.post("/auth/register", json={"name": "A B", "email": "a@b.co", "password": "short"}).status_code == 422
    assert client.post("/auth/register", json={"name": "A B", "email": "nope", "password": "long-enough"}).status_code == 422


def test_signup_can_be_closed(client, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_SIGNUP", False)
    r = client.post("/auth/register", json={"name": "A B", "email": "a@b.co", "password": "long-enough"})
    assert r.status_code == 403


def test_password_guessing_is_slowed(client, signup):
    signup("target@test.in")
    codes = [client.post("/auth/login", json={"email": "target@test.in", "password": f"guess{i}"}).status_code
             for i in range(9)]
    assert codes[:8] == [401] * 8 and codes[8] == 429


def test_companies_are_private(client, demo, signup):
    a, b = signup("a@test.in"), signup("b@test.in")
    cid = client.post("/companies", headers=a, json={"name": "A Co"}).json()["id"]

    # Visitors see only the demo; members see the demo plus their own
    assert [c["id"] for c in client.get("/companies").json()] == [demo]
    assert {c["id"] for c in client.get("/companies", headers=a).json()} == {demo, cid}
    assert [c["id"] for c in client.get("/companies", headers=b).json()] == [demo]

    # An outsider cannot read, report on, audit or change another company: it looks missing
    for path in (f"/companies/{cid}", f"/companies/{cid}/dashboard?fy={FY}", f"/companies/{cid}/reports/brsr?fy={FY}",
                 f"/audit?company_id={cid}", f"/companies/{cid}/values"):
        assert client.get(path, headers=b).status_code == 404, path
        assert client.get(path).status_code == 404, path
    assert client.put(f"/companies/{cid}/values", headers=b, json={"fy": FY, "values": []}).status_code == 404
    assert client.post(f"/companies/{cid}/scenarios", headers=b, json={"fy": FY}).status_code == 404


def test_roles_limit_what_members_can_do(client, signup):
    admin, viewer, entry = signup("admin@test.in"), signup("viewer@test.in"), signup("entry@test.in")
    cid = client.post("/companies", headers=admin, json={"name": "Roles Co"}).json()["id"]
    for email, role in (("viewer@test.in", "viewer"), ("entry@test.in", "data_entry")):
        assert client.post(f"/companies/{cid}/members", headers=admin,
                           json={"email": email, "role": role}).status_code == 201

    body = {"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 100}]}
    assert client.put(f"/companies/{cid}/values", headers=viewer, json=body).status_code == 403
    ids = [v["id"] for v in client.put(f"/companies/{cid}/values", headers=entry, json=body).json()]
    assert client.post(f"/companies/{cid}/values/submit", headers=entry, json={"value_ids": ids}).status_code == 200
    # Data entry may not approve; the admin (who did not enter it) may
    assert client.post(f"/companies/{cid}/values/approve", headers=entry, json={"value_ids": ids}).status_code == 403
    assert client.post(f"/companies/{cid}/values/approve", headers=admin, json={"value_ids": ids}).status_code == 200
    # Only admins manage sites and members
    assert client.post(f"/companies/{cid}/sites", headers=entry, json={"name": "X"}).status_code == 403
    assert client.post(f"/companies/{cid}/members", headers=entry,
                       json={"email": "z@test.co", "role": "viewer"}).status_code == 403


def test_members_management(client, signup, login):
    admin = signup("boss@test.in")
    cid = client.post("/companies", headers=admin, json={"name": "Team Co"}).json()["id"]
    # A new person needs a name and first password
    assert client.post(f"/companies/{cid}/members", headers=admin,
                       json={"email": "new@test.co", "role": "data_entry"}).status_code == 422
    r = client.post(f"/companies/{cid}/members", headers=admin, json={
        "email": "new@test.co", "role": "data_entry", "name": "New Person", "password": "first-pass-1"})
    assert r.status_code == 201 and r.json()["new_account"] is True
    new_headers = login("new@test.co", "first-pass-1")
    assert client.get("/auth/me", headers=new_headers).json()["companies"][0]["role"] == "data_entry"
    assert client.post(f"/companies/{cid}/members", headers=admin,
                       json={"email": "new@test.co", "role": "viewer"}).status_code == 409

    uid = r.json()["user_id"]
    assert client.put(f"/companies/{cid}/members/{uid}", headers=admin, json={"role": "approver"}).status_code == 200
    members = {m["email"]: m["role"] for m in client.get(f"/companies/{cid}/members", headers=admin).json()}
    assert members == {"boss@test.in": "admin", "new@test.co": "approver"}

    # The last admin cannot be demoted or removed
    boss_id = client.get("/auth/me", headers=admin).json()["id"]
    assert client.put(f"/companies/{cid}/members/{boss_id}", headers=admin, json={"role": "viewer"}).status_code == 409
    assert client.delete(f"/companies/{cid}/members/{boss_id}", headers=admin).status_code == 409
    assert client.delete(f"/companies/{cid}/members/{uid}", headers=admin).status_code == 204
    assert client.get(f"/companies/{cid}", headers=new_headers).status_code == 404


def test_demo_company_is_public_to_read_but_only_demo_members_change_it(client, demo, demo_entry, demo_approver,
                                                                       signup):
    assert client.get(f"/companies/{demo}/dashboard", params={"fy": FY}).status_code == 200
    assert client.get(f"/companies/{demo}/my-role").json()["role"] is None
    assert client.get(f"/companies/{demo}/my-role", headers=demo_entry).json()["role"] == "data_entry"

    stranger = signup("stranger@test.in")
    body = {"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 1}]}
    r = client.put(f"/companies/{demo}/values", headers=stranger, json=body)
    assert r.status_code == 403 and "demo" in r.json()["detail"]
    assert client.put(f"/companies/{demo}/values", json=body).status_code == 401

    # The seeded queue: submitted by the demo data-entry person, approvable by the demo approver
    submitted = client.get(f"/companies/{demo}/values", params={"fy": FY, "status": "submitted"}).json()
    assert submitted and all(v["updated_by"] == "entry@esgcompass.demo" for v in submitted)
    ids = [v["id"] for v in submitted[:3]]
    assert client.post(f"/companies/{demo}/values/approve", headers=demo_entry, json={"value_ids": ids}).status_code == 403
    assert client.post(f"/companies/{demo}/values/approve", headers=demo_approver,
                       json={"value_ids": ids}).status_code == 200


def test_platform_admin_from_environment(client, monkeypatch, login, signup):
    from app.main import ensure_admin
    other = signup("someone@test.in")
    cid = client.post("/companies", headers=other, json={"name": "Private Co"}).json()["id"]
    monkeypatch.setattr(config, "ADMIN_EMAIL", "root@test.in")
    monkeypatch.setattr(config, "ADMIN_PASSWORD", "root-pass-123")
    assert ensure_admin() is True
    root = login("root@test.in", "root-pass-123")
    assert client.get(f"/companies/{cid}", headers=root).status_code == 200
    assert client.get("/auth/me", headers=root).json()["is_admin"] is True


def test_expired_token_is_refused(client, signup):
    import time

    import jwt
    signup("late@test.in")
    old = int(time.time()) - 13 * 3600
    token = jwt.encode({"sub": "1", "iat": old, "exp": old + 12 * 3600}, config.JWT_SECRET, algorithm="HS256")
    r = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401 and "expired" in r.json()["detail"]
    forged = jwt.encode({"sub": "1", "iat": int(time.time()), "exp": int(time.time()) + 60}, "a-different-secret-that-is-long-enough-123",
                        algorithm="HS256")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
