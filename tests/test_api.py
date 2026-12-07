"""End-to-end API tests: the full user flow from company creation to reports and audit."""
FY = "FY2025-26"


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_root_explains_itself(client):
    r = client.get("/")
    assert r.status_code == 200 and r.json()["docs"] == "/docs"


def test_full_flow(client):
    # 1. Create company and site
    c = client.post("/companies", json={"name": "Test Textiles Pvt Ltd", "sector": "manufacturing"}).json()
    cid = c["id"]
    site = client.post(f"/companies/{cid}/sites", json={"name": "Tiruppur unit", "hazards": ["heat"]}).json()

    # 2. Enter data (site-level electricity, company-level rest)
    r = client.put(f"/companies/{cid}/values", headers={"X-User": "maker@test"}, json={"fy": FY, "values": [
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
    ids = [v["id"] for v in r.json()]

    # 3. Workflow: submit, four-eyes rule, approve, lock
    assert client.post(f"/companies/{cid}/values/submit", headers={"X-User": "maker@test"},
                       json={"value_ids": ids}).status_code == 200
    assert client.post(f"/companies/{cid}/values/approve", headers={"X-User": "maker@test"},
                       json={"value_ids": ids}).status_code == 403
    assert client.post(f"/companies/{cid}/values/approve", headers={"X-User": "checker@test"},
                       json={"value_ids": ids}).status_code == 200
    locked = client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 1}]})
    assert locked.status_code == 409

    # 4. Analytics
    em = client.get(f"/companies/{cid}/emissions", params={"fy": FY, "approved_only": True}).json()
    assert em["scope1_tco2e"] == 53.6          # 20,000 x 2.68 / 1000
    assert em["scope2_market_tco2e"] == 363.5  # 500,000 x 0.727 / 1000
    dash = client.get(f"/companies/{cid}/dashboard", params={"fy": FY}).json()
    assert dash["score"]["overall"] is not None
    assert dash["quality"]["ready_to_report"] is False  # required metrics still missing

    # 5. Scenarios with what-if levers
    sc = client.post(f"/companies/{cid}/scenarios", json={"fy": FY, "annual_reduction_pct": 5,
                                                           "levers": {"renewable_share_pct": 50}}).json()
    assert set(sc["scenarios"]) == {"net_zero_2050", "delayed_transition", "current_policies"}

    # 6. Reports download as Word files
    for kind in ("brsr", "gri", "tcfd"):
        rep = client.get(f"/companies/{cid}/reports/{kind}", params={"fy": FY})
        assert rep.status_code == 200 and rep.content[:2] == b"PK"

    # 7. Audit trail is intact
    assert client.get("/audit/verify").json()["valid"] is True


def test_years_lists_financial_years(client, demo):
    assert client.get(f"/companies/{demo}/years").json() == ["FY2024-25", "FY2025-26"]
    empty = client.post("/companies", json={"name": "Empty Co"}).json()["id"]
    assert client.get(f"/companies/{empty}/years").json() == []


def test_validation_errors(client):
    cid = client.post("/companies", json={"name": "Val Co"}).json()["id"]
    bad_metric = client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "NOPE", "value": 1}]})
    assert bad_metric.status_code == 422
    bad_fy = client.put(f"/companies/{cid}/values", json={"fy": "2025", "values": []})
    assert bad_fy.status_code == 422
    bad_bool = client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "G_ESG_COMMITTEE", "value": 5}]})
    assert bad_bool.status_code == 422
    assert client.get("/companies/9999").status_code == 404


def test_ai_agents_offline(client, demo):
    cid = demo
    assert client.get(f"/companies/{cid}/ai/status").json()["mode"] == "offline"

    doc = client.post(f"/companies/{cid}/documents", json={
        "filename": "tneb-bill-march.txt", "doc_type": "electricity_bill",
        "text": "TANGEDCO HT Bill March 2026. Units consumed: 742,500 kWh. Diesel issued to DG sets 18,400 litres."}).json()
    ex = client.post(f"/companies/{cid}/documents/{doc['id']}/extract").json()
    found = {i["metric_code"]: i["value"] for i in ex["items"]}
    assert found["E_ELEC_GRID_KWH"] == 742500 and found["E_DIESEL_L"] == 18400

    applied = client.post(f"/companies/{cid}/documents/{doc['id']}/apply", json={
        "fy": "FY2026-27", "items": [{"metric_code": k, "value": v} for k, v in found.items()]}).json()
    assert all(v["entry_method"] == "ai_extracted" and v["status"] == "draft" and v["source_document_id"] == doc["id"]
               for v in applied)

    ans = client.post(f"/companies/{cid}/ai/copilot", json={"fy": FY, "question": "What are our scope 1 emissions?"}).json()
    assert "Scope 1" in ans["answer"]

    draft = client.post(f"/companies/{cid}/ai/draft", json={"fy": FY, "section": "tcfd_governance"}).json()
    assert "TO CONFIRM" in draft["text"]

    claim = client.post(f"/companies/{cid}/ai/check-claim", json={"fy": FY, "claim": "60% of our power is renewable"}).json()
    assert claim["verdict"] == "not_supported"


def test_suppliers_and_targets(client, demo):
    cid = demo
    inv = client.post(f"/companies/{cid}/suppliers", json={"name": "Kaveri Forgings", "annual_spend_inr": 1e8,
                                                           "is_msme": True}).json()
    portal = inv["portal_path"]
    assert client.get(portal).status_code == 200
    assert client.post(portal, json={"scope1_tco2e": 120, "scope2_tco2e": 340, "renewable_share_pct": 5,
                                     "has_ethics_policy": True, "has_human_rights_policy": False}).status_code == 200
    summary = client.get(f"/companies/{cid}/suppliers/summary").json()
    assert summary["suppliers"] == 4 and summary["reported_supplier_emissions_tco2e"] == 460

    targets = client.get(f"/companies/{cid}/targets").json()
    assert targets[0]["pathway"][-1]["year"] == 2030
    assert targets[0]["actuals"][-1]["reduction_vs_base_pct"] > 0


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
