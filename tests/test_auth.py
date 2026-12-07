"""Sign-in, roles, per-company access, admin-only Settings and the read-only switch."""
import time

import jwt

from app import config
from tests.conftest import FY, NO_LOGIN, PASSWORD, TEST_FACTORS, TEST_SECTOR, login, signup


def test_register_login_me(client):
    signup(client, "Asha@Test.in", name="Asha")
    headers = login(client, "asha@test.in")  # email is case-insensitive
    me = client.get("/auth/me", headers=headers).json()
    assert me["email"] == "asha@test.in" and me["companies"] == [] and me["is_admin"] is False
    assert client.post("/auth/register", json={"name": "Asha", "email": "asha@test.in",
                                               "password": "another-pass"}).status_code == 409
    assert client.post("/auth/login", json={"email": "asha@test.in", "password": "wrong"}).status_code == 401
    assert client.get("/auth/me", headers=NO_LOGIN).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401


def test_everything_needs_sign_in(client):
    for path in ("/companies", "/settings", "/settings/status", "/metrics", "/audit/verify"):
        assert client.get(path, headers=NO_LOGIN).status_code == 401, path
    assert client.post("/companies", headers=NO_LOGIN, json={"name": "X Co", "sector": "it"}).status_code == 401
    # These stay open: health, the API's root and the supplier's own link
    assert client.get("/health", headers=NO_LOGIN).status_code == 200
    assert client.get("/supplier-portal/no-such-token", headers=NO_LOGIN).status_code == 404


def test_short_password_and_bad_email_rejected(client):
    assert client.post("/auth/register", json={"name": "A B", "email": "a@b.co", "password": "short"}).status_code == 422
    assert client.post("/auth/register", json={"name": "A B", "email": "nope", "password": "long-enough"}).status_code == 422


def test_signup_can_be_closed(client, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_SIGNUP", False)
    r = client.post("/auth/register", json={"name": "A B", "email": "a@b.co", "password": "long-enough"})
    assert r.status_code == 403


def test_password_guessing_is_slowed(client):
    signup(client, "target@test.in")
    codes = [client.post("/auth/login", json={"email": "target@test.in", "password": f"guess{i}"}).status_code
             for i in range(9)]
    assert codes[:8] == [401] * 8 and codes[8] == 429


def test_only_platform_admin_changes_settings(client):
    user = signup(client, "user@test.in")
    assert client.get("/settings", headers=user).status_code == 200  # everyone signed in may read them
    assert client.put("/settings/emission-factors", headers=user, json=TEST_FACTORS).status_code == 403
    assert client.put("/settings/sectors/manufacturing", headers=user, json=TEST_SECTOR).status_code == 403
    assert client.delete("/settings/scenarios/x", headers=user).status_code == 403
    # The platform admin (the client's default sign-in) may, and the change is audited under their email
    assert client.put("/settings/emission-factors", json=TEST_FACTORS).status_code == 200
    entries = client.get("/audit/settings").json()
    assert entries and entries[0]["actor"] == "admin@test.in"


def test_companies_are_private(client):
    a, b = signup(client, "a@test.in"), signup(client, "b@test.in")
    cid = client.post("/companies", headers=a, json={"name": "A Co", "sector": "it"}).json()["id"]

    assert [c["id"] for c in client.get("/companies", headers=a).json()] == [cid]
    assert client.get("/companies", headers=b).json() == []
    assert [c["id"] for c in client.get("/companies").json()] == [cid]  # platform admin sees all

    # An outsider cannot read, report on, audit or change another company: it looks missing
    for path in (f"/companies/{cid}", f"/companies/{cid}/dashboard?fy={FY}", f"/companies/{cid}/reports/brsr?fy={FY}",
                 f"/audit?company_id={cid}", f"/companies/{cid}/values", f"/companies/{cid}/sites"):
        assert client.get(path, headers=b).status_code == 404, path
    assert client.put(f"/companies/{cid}/values", headers=b, json={"fy": FY, "values": []}).status_code == 404
    assert client.post(f"/companies/{cid}/scenarios", headers=b, json={"fy": FY}).status_code == 404


def test_roles_limit_what_members_can_do(client):
    owner, viewer, entry = signup(client, "owner@test.in"), signup(client, "viewer@test.in"), signup(client, "entry@test.in")
    cid = client.post("/companies", headers=owner, json={"name": "Roles Co", "sector": "it"}).json()["id"]
    for email, role in (("viewer@test.in", "viewer"), ("entry@test.in", "data_entry")):
        assert client.post(f"/companies/{cid}/members", headers=owner,
                           json={"email": email, "role": role}).status_code == 201

    body = {"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 100}]}
    assert client.put(f"/companies/{cid}/values", headers=viewer, json=body).status_code == 403
    ids = [v["id"] for v in client.put(f"/companies/{cid}/values", headers=entry, json=body).json()]
    assert client.post(f"/companies/{cid}/values/submit", headers=entry, json={"value_ids": ids}).status_code == 200
    # Data entry may not approve; the company admin (who did not enter it) may
    assert client.post(f"/companies/{cid}/values/approve", headers=entry, json={"value_ids": ids}).status_code == 403
    assert client.post(f"/companies/{cid}/values/approve", headers=owner, json={"value_ids": ids}).status_code == 200
    # Only admins manage sites, targets and members
    assert client.post(f"/companies/{cid}/sites", headers=entry, json={"name": "X"}).status_code == 403
    assert client.post(f"/companies/{cid}/targets", headers=entry, json={
        "name": "T", "base_fy": FY, "target_year": 2030, "reduction_pct": 10}).status_code == 403
    assert client.post(f"/companies/{cid}/members", headers=entry,
                       json={"email": "z@test.co", "role": "viewer"}).status_code == 403
    # The audit trail names the real people
    actors = {e["actor"] for e in client.get(f"/audit?company_id={cid}", headers=viewer).json()}
    assert {"owner@test.in", "entry@test.in"} <= actors


def test_members_management(client):
    boss = signup(client, "boss@test.in")
    cid = client.post("/companies", headers=boss, json={"name": "Team Co", "sector": "it"}).json()["id"]
    assert client.get(f"/companies/{cid}/my-role", headers=boss).json()["role"] == "admin"
    # A new person needs a name and first password
    assert client.post(f"/companies/{cid}/members", headers=boss,
                       json={"email": "new@test.co", "role": "data_entry"}).status_code == 422
    r = client.post(f"/companies/{cid}/members", headers=boss, json={
        "email": "new@test.co", "role": "data_entry", "name": "New Person", "password": "first-pass-1"})
    assert r.status_code == 201 and r.json()["new_account"] is True
    new_headers = login(client, "new@test.co", "first-pass-1")
    assert client.get("/auth/me", headers=new_headers).json()["companies"][0]["role"] == "data_entry"
    assert client.post(f"/companies/{cid}/members", headers=boss,
                       json={"email": "new@test.co", "role": "viewer"}).status_code == 409

    uid = r.json()["user_id"]
    assert client.put(f"/companies/{cid}/members/{uid}", headers=boss, json={"role": "approver"}).status_code == 200
    members = {m["email"]: m["role"] for m in client.get(f"/companies/{cid}/members", headers=boss).json()}
    assert members == {"boss@test.in": "admin", "new@test.co": "approver"}

    # The last admin cannot be demoted or removed
    boss_id = client.get("/auth/me", headers=boss).json()["id"]
    assert client.put(f"/companies/{cid}/members/{boss_id}", headers=boss, json={"role": "viewer"}).status_code == 409
    assert client.delete(f"/companies/{cid}/members/{boss_id}", headers=boss).status_code == 409
    assert client.delete(f"/companies/{cid}/members/{uid}", headers=boss).status_code == 204
    assert client.get(f"/companies/{cid}", headers=new_headers).status_code == 404


def test_platform_admin_from_environment(client, monkeypatch):
    from app.main import ensure_admin
    other = signup(client, "someone@test.in")
    cid = client.post("/companies", headers=other, json={"name": "Private Co", "sector": "it"}).json()["id"]
    monkeypatch.setattr(config, "ADMIN_EMAIL", "root@test.in")
    monkeypatch.setattr(config, "ADMIN_PASSWORD", "root-pass-123")
    assert ensure_admin() is True
    root = login(client, "root@test.in", "root-pass-123")
    assert client.get(f"/companies/{cid}", headers=root).status_code == 200
    assert client.get("/auth/me", headers=root).json()["is_admin"] is True
    monkeypatch.setattr(config, "ADMIN_EMAIL", "")
    assert ensure_admin() is False


def test_expired_or_forged_token_is_refused(client):
    signup(client, "late@test.in")
    old = int(time.time()) - 13 * 3600
    token = jwt.encode({"sub": "1", "iat": old, "exp": old + 12 * 3600}, config.JWT_SECRET, algorithm="HS256")
    r = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401 and "expired" in r.json()["detail"]
    forged = jwt.encode({"sub": "1", "iat": int(time.time()), "exp": int(time.time()) + 60},
                        "a-different-secret-that-is-long-enough-123", algorithm="HS256")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_read_only_blocks_changes_but_allows_reading(client, monkeypatch):
    user = signup(client, "ro@test.in")
    cid = client.post("/companies", headers=user, json={"name": "RO Co", "sector": "it"}).json()["id"]
    monkeypatch.setattr(config, "READ_ONLY", True)
    assert client.get("/health").json()["read_only"] is True
    assert client.get(f"/companies/{cid}", headers=user).status_code == 200
    assert client.post("/auth/login", json={"email": "ro@test.in", "password": PASSWORD}).status_code == 200
    blocked = [
        client.post("/companies", headers=user, json={"name": "New Co", "sector": "it"}),
        client.put(f"/companies/{cid}/values", headers=user, json={"fy": FY, "values": []}),
        client.put("/settings/emission-factors", json=TEST_FACTORS),
        client.post("/auth/register", json={"name": "A B", "email": "a@b.co", "password": "long-enough"}),
    ]
    assert [r.status_code for r in blocked] == [403] * len(blocked)
    assert "read-only" in blocked[0].json()["detail"]
