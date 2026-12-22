"""Scope 3: categories, factors from Settings, three methods, approval, supplier answers, reports.

Every number is a test input typed in through the API (see conftest)."""
import pytest

from app.services import scope3
from tests.conftest import FY, NO_LOGIN, TEST_SCOPE3_FACTORS, signup

FACTORS = {f["key"]: {k: v for k, v in f.items() if k != "key"} for f in TEST_SCOPE3_FACTORS}


def _entry(**kw):
    base = {"id": 1, "category": 1, "method": "supplier", "description": "x", "quantity": 1.0, "unit": "tCO2e",
            "factor_key": None, "status": "draft"}
    return {**base, **kw}


# ---------- engine (pure function) ----------

def test_engine_hand_calculation():
    entries = [
        _entry(id=1, category=4, method="activity", quantity=200_000, unit="tonne-km", factor_key="road_freight_tkm"),
        _entry(id=2, category=1, method="spend", quantity=10_000_000, unit="INR", factor_key="steel_spend"),
        _entry(id=3, category=1, method="supplier", quantity=12.5),
    ]
    r = scope3.calculate(entries, FACTORS)
    assert r["total_tco2e"] == 37.5            # 200,000 x 0.1 / 1000 = 20 ; 10,000,000 x 0.0005 / 1000 = 5 ; 12.5
    assert r["complete"] is True
    cats = {c["category"]: c for c in r["categories"]}
    assert cats[1]["tco2e"] == 17.5 and cats[4]["tco2e"] == 20.0
    assert cats[4]["share_pct"] == 53.3
    mix = {m["method"]: m for m in r["method_mix"]}
    assert mix["supplier"]["share_pct"] == 33.3 and mix["spend"]["share_pct"] == 13.3
    assert mix["spend"]["uncertainty"] == "high" and mix["supplier"]["uncertainty"] == "low"
    assert len(r["categories_not_reported"]) == 13
    line = next(x for x in r["lines"] if x["id"] == 1)
    assert line["source"] == "test input" and line["factor_unit"] == "kgCO2e/tonne-km"


def test_engine_never_guesses_a_missing_factor():
    entries = [_entry(method="activity", quantity=100, unit="tonne-km", factor_key="road_freight_tkm"),
               _entry(id=2, quantity=3.0)]
    r = scope3.calculate(entries, {})
    assert r["complete"] is False and r["total_tco2e"] == 3.0
    assert r["missing_factors"] == [{"factor_key": "road_freight_tkm", "method": "activity", "entries": 1}]
    assert r["lines"][0]["tco2e"] is None


def test_engine_empty_inventory():
    r = scope3.calculate([], {})
    assert r["total_tco2e"] == 0 and r["entries"] == 0 and r["categories"] == []
    assert all(m["share_pct"] is None for m in r["method_mix"])


# ---------- API ----------

@pytest.fixture()
def s3(company, configured, team):
    for f in TEST_SCOPE3_FACTORS:
        assert configured.put("/settings/scope3-factors", json=f).status_code == 200
    return company


def _add(c, cid, headers, **kw):
    body = {"fy": FY, "category": 1, "method": "supplier", "description": "Test line", "quantity": 1, **kw}
    return c.post(f"/companies/{cid}/scope3/entries", headers=headers, json=body)


def test_categories_are_structure_only(client):
    r = client.get("/scope3/categories").json()
    assert [c["category"] for c in r["categories"]] == list(range(1, 16))
    assert {m["method"] for m in r["methods"]} == {"supplier", "activity", "spend"}
    assert client.get("/scope3/categories", headers=NO_LOGIN).status_code == 401


def test_only_platform_admin_sets_scope3_factors(client):
    user = signup(client, "s3user@test.in")
    f = TEST_SCOPE3_FACTORS[0]
    assert client.put("/settings/scope3-factors", headers=user, json=f).status_code == 403
    assert client.put("/settings/scope3-factors", json={**TEST_SCOPE3_FACTORS[1], "unit": "kg"}).status_code == 422
    assert client.put("/settings/scope3-factors", json={**f, "source": ""}).status_code == 422
    assert client.put("/settings/scope3-factors", json=f).status_code == 200
    assert client.get("/settings").json()["scope3_factors"]["road_freight_tkm"]["value"] == 0.1
    assert client.delete("/settings/scope3-factors/road_freight_tkm", headers=user).status_code == 403
    assert client.delete("/settings/scope3-factors/road_freight_tkm").status_code == 200


def test_full_scope3_flow_with_four_eyes(s3, configured, team):
    c, cid, maker, checker = configured, s3, team["maker"], team["checker"]
    # Inputs are checked: activity needs a factor of the right method; supplier needs none
    assert _add(c, cid, maker, method="activity", quantity=5).status_code == 422
    assert _add(c, cid, maker, method="activity", factor_key="steel_spend", quantity=5).status_code == 422
    assert _add(c, cid, maker, method="activity", factor_key="nope", quantity=5).status_code == 422
    assert _add(c, cid, maker, factor_key="steel_spend").status_code == 422
    assert _add(c, cid, maker, category=16).status_code == 422

    ids = [
        _add(c, cid, maker, category=4, method="activity", factor_key="road_freight_tkm", quantity=200_000,
             description="Inbound coil transport").json()["id"],
        _add(c, cid, maker, category=1, method="spend", factor_key="steel_spend", quantity=10_000_000,
             description="Steel bought").json()["id"],
        _add(c, cid, maker, category=1, method="supplier", quantity=12.5, description="Kaveri Forgings").json()["id"],
    ]
    entry = next(e for e in c.get(f"/companies/{cid}/scope3/entries", params={"fy": FY}).json() if e["id"] == ids[0])
    assert entry["unit"] == "tonne-km" and entry["status"] == "draft" and entry["updated_by"] == "maker@test.in"

    # Draft numbers count in the working view; nothing is approved yet
    summary = c.get(f"/companies/{cid}/scope3", params={"fy": FY}).json()
    assert summary["total_tco2e"] == 37.5 and summary["complete"] is True
    assert c.get(f"/companies/{cid}/scope3", params={"fy": FY, "approved_only": True}).json()["total_tco2e"] == 0

    assert c.post(f"/companies/{cid}/scope3/entries/submit", headers=maker, json={"entry_ids": ids}).status_code == 200
    assert c.post(f"/companies/{cid}/scope3/entries/approve", headers=maker, json={"entry_ids": ids}).status_code == 403
    assert c.post(f"/companies/{cid}/scope3/entries/approve", headers=checker, json={"entry_ids": ids}).status_code == 200

    # Approved entries are locked
    locked = c.put(f"/companies/{cid}/scope3/entries/{ids[0]}", headers=maker, json={
        "fy": FY, "category": 4, "method": "activity", "factor_key": "road_freight_tkm", "quantity": 1,
        "description": "changed"})
    assert locked.status_code == 409
    assert c.delete(f"/companies/{cid}/scope3/entries/{ids[0]}", headers=maker).status_code == 409

    approved = c.get(f"/companies/{cid}/scope3", params={"fy": FY, "approved_only": True}).json()
    assert approved["total_tco2e"] == 37.5
    dash = c.get(f"/companies/{cid}/dashboard", params={"fy": FY}).json()
    assert dash["scope3"]["total_tco2e"] == 37.5 and dash["scope3"]["entries"] == 3

    # Deleting the factor never makes up a number: the line drops out and the total is marked incomplete
    assert c.delete("/settings/scope3-factors/steel_spend").status_code == 200
    after = c.get(f"/companies/{cid}/scope3", params={"fy": FY}).json()
    assert after["complete"] is False and after["total_tco2e"] == 32.5
    assert after["missing_factors"][0]["factor_key"] == "steel_spend"

    # Every step is in the audit trail under the real people
    actions = {(e["actor"], e["action"]) for e in c.get(f"/audit?company_id={cid}").json() if e["entity"] == "scope3_entry"}
    assert ("maker@test.in", "create") in actions and ("checker@test.in", "approve") in actions


def test_edit_and_delete_drafts(s3, configured, team):
    c, cid, maker = configured, s3, team["maker"]
    eid = _add(c, cid, maker, quantity=4).json()["id"]
    r = c.put(f"/companies/{cid}/scope3/entries/{eid}", headers=maker, json={
        "fy": FY, "category": 6, "method": "supplier", "quantity": 6, "description": "Air travel (agency figure)"})
    assert r.status_code == 200 and r.json()["category"] == 6 and r.json()["quantity"] == 6
    assert c.delete(f"/companies/{cid}/scope3/entries/{eid}", headers=maker).status_code == 204
    assert c.get(f"/companies/{cid}/scope3/entries").json() == []


def test_roles_and_privacy(s3, configured, team):
    c, cid = configured, s3
    viewer = signup(c, "s3viewer@test.in")
    assert c.post(f"/companies/{cid}/members", json={"email": "s3viewer@test.in", "role": "viewer"}).status_code == 201
    assert _add(c, cid, viewer).status_code == 403
    outsider = signup(c, "s3outsider@test.in")
    assert c.get(f"/companies/{cid}/scope3", headers=outsider, params={"fy": FY}).status_code == 404
    assert _add(c, cid, outsider).status_code == 404


def test_supplier_answer_becomes_a_draft_entry(s3, configured, team):
    c, cid, maker = configured, s3, team["maker"]
    inv = c.post(f"/companies/{cid}/suppliers", headers=maker, json={"name": "Kaveri Forgings", "annual_spend_inr": 1e8}).json()
    sid, token = inv["id"], inv["portal_token"]
    body = {"fy": FY, "category": 1}
    assert c.post(f"/companies/{cid}/suppliers/{sid}/scope3", headers=maker, json=body).status_code == 409  # no answer yet
    assert c.post(f"/supplier-portal/{token}", headers=NO_LOGIN, json={"scope1_tco2e": 900,
                                                                     "allocated_tco2e": 42.5}).status_code == 200
    r = c.post(f"/companies/{cid}/suppliers/{sid}/scope3", headers=maker, json=body)
    assert r.status_code == 201
    e = r.json()
    assert e["method"] == "supplier" and e["quantity"] == 42.5 and e["status"] == "draft" and e["supplier_id"] == sid
    assert c.post(f"/companies/{cid}/suppliers/{sid}/scope3", headers=maker, json=body).status_code == 409  # no double count


def test_reports_include_scope3(s3, configured, team):
    import io

    from docx import Document

    c, cid, maker = configured, s3, team["maker"]
    _add(c, cid, maker, category=4, method="activity", factor_key="road_freight_tkm", quantity=200_000)
    for kind, needle in (("gri", "305-3"), ("brsr", "Scope 3 category 4")):
        rep = c.get(f"/companies/{cid}/reports/{kind}", params={"fy": FY})
        assert rep.status_code == 200
        doc = Document(io.BytesIO(rep.content))
        text = "\n".join(cell.text for t in doc.tables for row in t.rows for cell in row.cells)
        text += "\n".join(p.text for p in doc.paragraphs)
        assert needle in text, kind
        assert "Scope 3 categories not reported" in text
