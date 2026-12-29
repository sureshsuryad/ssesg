"""End-to-end API tests: the full user flow, with every value entered through the API."""
from tests.conftest import CHECKER, FY, MAKER, NO_LOGIN, add_member


def test_health_and_root(client):
    health = client.get("/health").json()
    assert health["status"] == "ok" and health["admin_configured"] is True
    assert client.get("/").json()["service"] == "ESG Compass API"


def test_fresh_install_has_no_values(client):
    """Nothing is pre-filled: no factors, sectors, scenarios or companies."""
    s = client.get("/settings").json()
    assert s == {"emission_factors": {}, "sectors": {}, "scenarios": {}, "scope3_factors": {}}
    assert client.get("/companies").json() == []
    status = client.get("/settings/status").json()
    assert status["ready"] is False and len(status["steps"]) == 3


def test_settings_validation(client):
    bad_weights = {"weights": {"E": 0.5, "S": 0.5, "G": 0.5}, "benchmarks": {}}
    assert client.put("/settings/sectors/x", json=bad_weights).status_code == 422
    assert client.put("/settings/emission-factors", json=[{"metric_code": "S_EMP_TOTAL", "value": 1, "source": "abc",
                                                          "year": 2025}]).status_code == 422
    mismatched = {"label": "Bad", "source": "abc", "carbon_price_inr_per_t": {"2030": 1},
                  "grid_factor_change_pct": {"2040": 0}, "physical_risk_pct_revenue": {"2030": 0}}
    assert client.put("/settings/scenarios/bad", json=mismatched).status_code == 422


def test_analysis_before_settings_says_what_is_missing(client):
    cid = client.post("/companies", json={"name": "Early Co", "sector": "textiles"}).json()["id"]
    client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 500}]})
    dash = client.get(f"/companies/{cid}/dashboard", params={"fy": FY}).json()
    assert dash["emissions"]["complete"] is False
    assert dash["score"]["configured"] is False and "Settings" in dash["score"]["message"]
    r = client.post(f"/companies/{cid}/scenarios", json={"fy": FY})
    assert r.status_code == 409


def test_full_flow(configured):
    client = configured
    cid = client.post("/companies", json={"name": "Flow Textiles Pvt Ltd", "sector": "manufacturing"}).json()["id"]
    site = client.post(f"/companies/{cid}/sites", json={"name": "Tiruppur unit", "hazards": ["heat"]}).json()
    maker = add_member(client, cid, MAKER, "data_entry")
    checker = add_member(client, cid, CHECKER, "approver")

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
    ids = [v["id"] for v in r.json()]

    assert client.post(f"/companies/{cid}/values/submit", headers=maker,
                       json={"value_ids": ids}).status_code == 200
    assert client.post(f"/companies/{cid}/values/approve", headers=maker,
                       json={"value_ids": ids}).status_code == 403
    assert client.post(f"/companies/{cid}/values/approve", headers=checker,
                       json={"value_ids": ids}).status_code == 200
    locked = client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "E_DIESEL_L", "value": 1}]})
    assert locked.status_code == 409

    em = client.get(f"/companies/{cid}/emissions", params={"fy": FY, "approved_only": True}).json()
    assert em["scope1_tco2e"] == 53.6
    assert em["scope2_market_tco2e"] == 363.5
    dash = client.get(f"/companies/{cid}/dashboard", params={"fy": FY}).json()
    assert dash["score"]["overall"] is not None
    assert dash["quality"]["ready_to_report"] is False

    sc = client.post(f"/companies/{cid}/scenarios", json={"fy": FY, "annual_reduction_pct": 5,
                                                           "levers": {"renewable_share_pct": 50}}).json()
    assert set(sc["scenarios"]) == {"orderly", "hot_house"}

    for kind in ("brsr", "gri", "tcfd"):
        rep = client.get(f"/companies/{cid}/reports/{kind}", params={"fy": FY})
        assert rep.status_code == 200 and rep.content[:2] == b"PK"

    assert client.get("/audit/verify").json()["valid"] is True


def test_entered_numbers_match_hand_calculation(company, configured):
    assert configured.get(f"/companies/{company}/years").json() == ["FY2024-25", FY]
    d = configured.get(f"/companies/{company}/dashboard", params={"fy": FY}).json()
    assert d["emissions"]["scope1_tco2e"] == 829.4           # 265,000 x 2.68 + 40,000 x 2.98
    assert d["emissions"]["scope2_market_tco2e"] == 6470.3   # 8,900,000 x 0.727
    assert d["emissions"]["intensity_t_per_inr_crore"] == 15.368
    assert d["emissions_yoy_pct"] == -9.7


def test_validation_errors(client):
    assert client.post("/companies", json={"name": "No Sector Co"}).status_code == 422
    cid = client.post("/companies", json={"name": "Val Co", "sector": "manufacturing"}).json()["id"]
    assert client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "NOPE", "value": 1}]}).status_code == 422
    assert client.put(f"/companies/{cid}/values", json={"fy": "2025", "values": []}).status_code == 422
    assert client.put(f"/companies/{cid}/values", json={"fy": FY, "values": [{"metric_code": "G_ESG_COMMITTEE", "value": 5}]}).status_code == 422
    assert client.get("/companies/9999").status_code == 404


def test_ai_agents_offline(company, configured):
    client, cid = configured, company
    assert client.get(f"/companies/{cid}/ai/status").json()["mode"] == "offline"
    doc = client.post(f"/companies/{cid}/documents", json={
        "filename": "electricity-bill-march.txt", "doc_type": "electricity_bill",
        "text": "HT Bill March 2026. Units consumed: 742,500 kWh. Diesel issued to DG sets 18,400 litres."}).json()
    ex = client.post(f"/companies/{cid}/documents/{doc['id']}/extract").json()
    found = {i["metric_code"]: i["value"] for i in ex["items"]}
    assert found["E_ELEC_GRID_KWH"] == 742500 and found["E_DIESEL_L"] == 18400
    applied = client.post(f"/companies/{cid}/documents/{doc['id']}/apply", json={
        "fy": "FY2026-27", "items": [{"metric_code": k, "value": v} for k, v in found.items()]}).json()
    assert all(v["entry_method"] == "ai_extracted" and v["status"] == "draft" for v in applied)

    ans = client.post(f"/companies/{cid}/ai/copilot", json={"fy": FY, "question": "What are our scope 1 emissions?"}).json()
    assert "Scope 1" in ans["answer"]
    draft = client.post(f"/companies/{cid}/ai/draft", json={"fy": FY, "section": "tcfd_governance"}).json()
    assert "TO CONFIRM" in draft["text"]
    claim = client.post(f"/companies/{cid}/ai/check-claim", json={"fy": FY, "claim": "60% of our power is renewable"}).json()
    assert claim["verdict"] == "not_supported"


def test_suppliers_and_targets(company, configured):
    client, cid = configured, company
    inv = client.post(f"/companies/{cid}/suppliers", json={"name": "Kaveri Forgings", "annual_spend_inr": 1e8,
                                                           "is_msme": True}).json()
    token = inv["portal_path"].rsplit("/", 1)[-1]
    assert client.get(f"/supplier-portal/{token}").status_code == 200
    assert client.post(f"/supplier-portal/{token}", json={"scope1_tco2e": 120, "scope2_tco2e": 340,
                                                         "has_ethics_policy": True}).status_code == 200
    summary = client.get(f"/companies/{cid}/suppliers/summary").json()
    assert summary["suppliers"] == 1 and summary["reported_supplier_emissions_tco2e"] == 460

    client.post(f"/companies/{cid}/targets", json={"name": "Cut 42% by 2030", "base_fy": "FY2024-25",
                                                    "target_year": 2030, "reduction_pct": 42})
    t = client.get(f"/companies/{cid}/targets").json()[0]
    assert t["pathway"][-1]["year"] == 2030 and t["actuals"][-1]["reduction_vs_base_pct"] > 0


def test_api_key_protection(client):
    from app import config
    config.API_KEY = "secret"
    try:
        assert client.get("/companies").status_code == 401
        assert client.post("/auth/login", json={"email": "a@b.in", "password": "x"}).status_code == 401
        assert client.get("/companies", headers={"X-API-Key": "secret"}).status_code == 200
    finally:
        config.API_KEY = ""


def test_audit_detects_tampering(company, configured):
    from app.database import SessionLocal
    from app.models import AuditLog
    db = SessionLocal()
    entry = db.get(AuditLog, 3)
    entry.after = {"edited": True}
    db.commit()
    db.close()
    result = configured.get("/audit/verify").json()
    assert result["valid"] is False and result["broken_at_id"] == 3


def test_factor_library_works_on_an_empty_database(client):
    """The first thing a new platform admin does: nothing is in Settings yet."""
    r = client.post("/settings/factor-library/india/apply", json={})
    assert r.status_code == 200, r.text
    assert len(r.json()["applied"]) == 5
    assert client.get("/settings").json()["emission_factors"]["E_ELEC_GRID_KWH"]["value"] == 0.675


def test_factor_library_loads_published_factors_with_sources(client):
    lib = client.get("/settings/factor-library").json()["packs"]["india"]
    grid = next(f for f in lib["factors"] if f["metric_code"] == "E_ELEC_GRID_KWH")
    assert grid["value"] == 0.675 and "CEA" in grid["source"] and grid["in_settings"] is None
    assert {n["metric_code"] for n in lib["not_included"]} == {"E_NG_M3", "E_COAL_T"}
    client.put("/settings/emission-factors", json=[{"metric_code": "E_DIESEL_L", "value": 2.7, "source": "my supplier", "year": 2026}])
    r = client.post("/settings/factor-library/india/apply", json={}).json()
    assert r["kept_yours"] == ["E_DIESEL_L"] and "E_ELEC_GRID_KWH" in r["applied"]
    assert r["emission_factors"]["E_DIESEL_L"]["value"] == 2.7
    assert r["emission_factors"]["E_ELEC_GRID_KWH"]["source"].startswith("CEA CO2 Baseline Database")
    r = client.post("/settings/factor-library/india/apply", json={"overwrite": True}).json()
    assert r["emission_factors"]["E_DIESEL_L"]["value"] == 2.677
    assert client.post("/settings/factor-library/nowhere/apply", json={}).status_code == 404
    other = client.post("/auth/register", json={"name": "Neha", "email": "n@x.test", "password": "n-pass-1234"}).json()
    assert client.post("/settings/factor-library/india/apply", json={},
                       headers={"Authorization": f"Bearer {other['access_token']}"}).status_code == 403
