"""End-to-end API tests: the full user flow from sign-up to reports and audit."""
FY = "FY2025-26"


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_root_explains_itself(client):
    r = client.get("/")
    assert r.status_code == 200 and r.json()["docs"] == "/docs"


def test_full_flow(client, signup):
    maker = signup("maker@test.in")
    checker = signup("checker@test.in")

    # 1. Create company (maker becomes its admin), add the checker as approver, add a site
    cid = client.post("/companies", headers=maker, json={"name": "Test Textiles Pvt Ltd"}).json()["id"]
    assert client.post(f"/companies/{cid}/members", headers=maker,
                       json={"email": "checker@test.in", "role": "approver"}).status_code == 201
    site = client.post(f"/companies/{cid}/sites", headers=maker,
                       json={"name": "Tiruppur unit", "hazards": ["heat"]}).json()

    # 2. Enter data (site-level electricity, company-level rest)
    r = client.put(f"/companies/{cid}/values", headers=maker, json={"fy": FY, "values": [
        {"metric_code": "E_ELEC_GRID_KWH", "value": 500000, "site_id": site["id"]},
        {"metric_code": "E_DIESEL_L", "value": 20000},
        {"metric_code": "F_REVENUE_INR", "value": 300000000},
        {"metric_code": "F_EBITDA_INR", "value": 40000000},
        {"metric_code": "S_EMP_TOTAL", "value": 400},
        {"metric_code": "S_EMP_FEMALE", "value": 180},
        {"metric_code": "G_BOARD_SIZE", "value": 6},
        {"metric_code": "G_INDEP_DIRECTORS", "value": 3},
    ]})
    assert r.status_code == 200, r.text
    assert all(v["updated_by"] == "maker@test.in" for v in r.json())
    ids = [v["id"] for v in r.json()]

    # 3. Workflow: submit, four-eyes rule (even for the company admin), approve, lock
    assert client.post(f"/companies/{cid}/values/submit", headers=maker, json={"value_ids": ids}).status_code == 200
    blocked = client.post(f"/companies/{cid}/values/approve", headers=maker, json={"value_ids": ids})
    assert blocked.status_code == 403 and "four-eyes" in blocked.json()["detail"]
    assert client.post(f"/companies/{cid}/values/approve", headers=checker, json={"value_ids": ids}).status_code == 200
    locked = client.put(f"/companies/{cid}/values", headers=maker,
                        json={"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 1}]})
    assert locked.status_code == 409

    # 4. Analytics
    em = client.get(f"/companies/{cid}/emissions", headers=maker, params={"fy": FY, "approved_only": True}).json()
    assert em["scope1_tco2e"] == 53.6          # 20,000 x 2.68 / 1000
    assert em["scope2_market_tco2e"] == 363.5  # 500,000 x 0.727 / 1000
    dash = client.get(f"/companies/{cid}/dashboard", headers=maker, params={"fy": FY}).json()
    assert dash["score"]["overall"] is not None
    assert dash["quality"]["ready_to_report"] is False  # required metrics still missing

    # 5. Scenarios with what-if levers
    sc = client.post(f"/companies/{cid}/scenarios", headers=maker, json={
        "fy": FY, "annual_reduction_pct": 5, "levers": {"renewable_share_pct": 50}}).json()
    assert set(sc["scenarios"]) == {"net_zero_2050", "delayed_transition", "current_policies"}
    assert sc["base_year"] == 2026

    # 6. Reports download as Word files
    for kind in ("brsr", "gri", "tcfd"):
        rep = client.get(f"/companies/{cid}/reports/{kind}", headers=maker, params={"fy": FY})
        assert rep.status_code == 200 and rep.content[:2] == b"PK"

    # 7. Audit trail is intact, records real people, and belongs to this company
    assert client.get("/audit/verify").json()["valid"] is True
    actors = {e["actor"] for e in client.get("/audit", headers=maker, params={"company_id": cid}).json()}
    assert actors == {"maker@test.in", "checker@test.in"}


def test_years_lists_financial_years(client, demo, signup):
    assert client.get(f"/companies/{demo}/years").json() == ["FY2024-25", "FY2025-26"]
    me = signup("empty@test.in")
    empty = client.post("/companies", headers=me, json={"name": "Empty Co"}).json()["id"]
    assert client.get(f"/companies/{empty}/years", headers=me).json() == []


def test_validation_errors(client, signup):
    me = signup("val@test.in")
    cid = client.post("/companies", headers=me, json={"name": "Val Co"}).json()["id"]

    def put(values, fy=FY):
        return client.put(f"/companies/{cid}/values", headers=me, json={"fy": fy, "values": values})

    assert put([{"metric_code": "NOPE", "value": 1}]).status_code == 422
    assert put([], fy="2025").status_code == 422
    assert put([{"metric_code": "G_ESG_COMMITTEE", "value": 5}]).status_code == 422
    assert put([{"metric_code": "E_DIESEL_L", "value": -5}]).status_code == 422
    assert client.post(f"/companies/{cid}/values/submit", headers=me, json={"value_ids": []}).status_code == 422
    assert client.get("/companies/9999", headers=me).status_code == 404


def test_ai_agents_offline(client, demo, demo_entry):
    cid = demo
    assert client.get(f"/companies/{cid}/ai/status").json()["mode"] == "offline"

    doc = client.post(f"/companies/{cid}/documents", headers=demo_entry, json={
        "filename": "tneb-bill-march.txt", "doc_type": "electricity_bill",
        "text": "TANGEDCO HT Bill March 2026. Units consumed: 742,500 kWh. Diesel issued to DG sets 18,400 litres."}).json()
    ex = client.post(f"/companies/{cid}/documents/{doc['id']}/extract", headers=demo_entry).json()
    found = {i["metric_code"]: i["value"] for i in ex["items"]}
    assert found["E_ELEC_GRID_KWH"] == 742500 and found["E_DIESEL_L"] == 18400

    applied = client.post(f"/companies/{cid}/documents/{doc['id']}/apply", headers=demo_entry, json={
        "fy": "FY2026-27", "items": [{"metric_code": k, "value": v} for k, v in found.items()]}).json()
    assert all(v["entry_method"] == "ai_extracted" and v["status"] == "draft" and v["source_document_id"] == doc["id"]
               for v in applied)

    ans = client.post(f"/companies/{cid}/ai/copilot", json={"fy": FY, "question": "What are our scope 1 emissions?"}).json()
    assert "Scope 1" in ans["answer"]

    draft = client.post(f"/companies/{cid}/ai/draft", json={"fy": FY, "section": "tcfd_governance"}).json()
    assert "TO CONFIRM" in draft["text"]

    claim = client.post(f"/companies/{cid}/ai/check-claim", json={"fy": FY, "claim": "60% of our power is renewable"}).json()
    assert claim["verdict"] == "not_supported"


def test_suppliers_and_targets(client, demo, demo_entry, signup):
    cid = demo
    inv = client.post(f"/companies/{cid}/suppliers", headers=demo_entry,
                      json={"name": "Kaveri Forgings", "annual_spend_inr": 1e8, "is_msme": True}).json()
    portal = inv["portal_path"]
    assert client.get(portal).status_code == 200
    assert client.post(portal, json={"scope1_tco2e": 120, "scope2_tco2e": 340, "renewable_share_pct": 5,
                                     "has_ethics_policy": True, "has_human_rights_policy": False}).status_code == 200
    summary = client.get(f"/companies/{cid}/suppliers/summary").json()
    assert summary["suppliers"] == 4 and summary["reported_supplier_emissions_tco2e"] == 460

    targets = client.get(f"/companies/{cid}/targets").json()
    assert targets[0]["pathway"][0]["year"] == 2025 and targets[0]["pathway"][-1]["year"] == 2030
    assert targets[0]["actuals"][-1]["reduction_vs_base_pct"] > 0

    # Targets are managed by company admins
    me = signup("owner@test.in")
    own = client.post("/companies", headers=me, json={"name": "Own Co"}).json()["id"]
    bad = client.post(f"/companies/{own}/targets", headers=me,
                      json={"name": "x", "base_fy": "FY2025-26", "target_year": 2026, "reduction_pct": 10})
    assert bad.status_code == 422
    t = client.post(f"/companies/{own}/targets", headers=me,
                    json={"name": "Half by 2035", "base_fy": "FY2025-26", "target_year": 2035, "reduction_pct": 50})
    assert t.status_code == 201
    assert client.delete(f"/companies/{own}/targets/{t.json()['id']}", headers=me).status_code == 204
    assert client.get(f"/companies/{own}/targets", headers=me).json() == []


def test_api_key_protection(client):
    from app import config
    config.API_KEY = "secret"
    try:
        assert client.get("/companies").status_code == 401
        assert client.get("/companies", headers={"X-API-Key": "secret"}).status_code == 200
    finally:
        config.API_KEY = ""


def test_audit_detects_tampering(client, demo):
    from app.database import SessionLocal
    from app.models import AuditLog
    db = SessionLocal()
    entry = db.get(AuditLog, 3)
    entry.after = {"metric": "E_DIESEL_L", "value": 1}  # someone edits history directly in the database
    db.commit()
    db.close()
    result = client.get("/audit/verify").json()
    assert result["valid"] is False and result["broken_at_id"] == 3
