"""Evidence quality: the level of every value, the summary, attaching bills, and the report section."""
import io

from docx import Document as Docx

from app.services import provenance
from tests.conftest import FY, NO_LOGIN, signup

CAT = {"E_DIESEL_L": {"label": "Diesel", "pillar": "E", "emission_scope": "1"},
       "S_EMP_TOTAL": {"label": "Employees", "pillar": "S"}}


def test_levels_follow_what_backs_the_number():
    assert provenance.level("approved", "manual", True) == "verified"
    assert provenance.level("submitted", "ai_extracted", True) == "evidenced"
    assert provenance.level("approved", "import", False) == "entered"
    assert provenance.level("approved", "copied", True) == "estimated"  # last year's bill is not this year's


def test_summary_counts_shares_and_puts_emission_inputs_first():
    rows = [
        {"id": 1, "metric_code": "S_EMP_TOTAL", "status": "draft", "entry_method": "manual", "has_evidence": False},
        {"id": 2, "metric_code": "E_DIESEL_L", "status": "draft", "entry_method": "manual", "has_evidence": False},
        {"id": 3, "metric_code": "S_EMP_TOTAL", "status": "approved", "entry_method": "manual", "has_evidence": True},
        {"id": 4, "metric_code": "S_EMP_TOTAL", "status": "draft", "entry_method": "copied", "has_evidence": False},
    ]
    s = provenance.summarise(rows, CAT)
    assert s["counts"] == {"verified": 1, "evidenced": 0, "entered": 2, "estimated": 1}
    assert s["evidence_coverage_pct"] == 25.0 and s["verified_pct"] == 25.0
    assert [r["id"] for r in s["to_improve"]] == [2, 4, 1]
    assert (s["emission_inputs"], s["emission_inputs_evidenced"]) == (1, 0)
    empty = provenance.summarise([], CAT)
    assert empty["evidence_coverage_pct"] is None and empty["message"]


def test_attach_a_bill_raises_the_level_and_approval_verifies_it(client, company, team):
    q = client.get(f"/companies/{company}/evidence-quality", params={"fy": FY}).json()
    assert q["counts"]["entered"] == q["total"] > 0 and q["evidence_coverage_pct"] == 0.0
    assert q["to_improve"][0]["drives_emissions"] is True

    doc = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                      files={"file": ("diesel.txt", b"Diesel issued 265,000 litres", "text/plain")}).json()
    diesel = next(v for v in q["values"] if v["metric_code"] == "E_DIESEL_L")
    r = client.put(f"/companies/{company}/values/{diesel['id']}/evidence", json={"document_id": doc["id"]},
                   headers=team["maker"])
    assert r.status_code == 200 and r.json()["source_document_id"] == doc["id"]
    q = client.get(f"/companies/{company}/evidence-quality", params={"fy": FY}).json()
    assert q["counts"]["evidenced"] == 1

    client.post(f"/companies/{company}/values/submit", json={"value_ids": [diesel["id"]]}, headers=team["maker"])
    client.post(f"/companies/{company}/values/approve", json={"value_ids": [diesel["id"]]}, headers=team["checker"])
    dash = client.get(f"/companies/{company}/dashboard", params={"fy": FY}).json()["evidence"]
    verified = next(lv for lv in dash["levels"] if lv["level"] == "verified")
    assert verified["count"] == 1 and dash["emission_inputs_evidenced"] == 1

    # Evidence cannot be taken off an approved value; the link is in the audit trail
    off = client.put(f"/companies/{company}/values/{diesel['id']}/evidence", json={"document_id": None},
                     headers=team["maker"])
    assert off.status_code == 409
    audit = client.get("/audit", params={"company_id": company}).json()
    assert any(a["action"] == "link_evidence" for a in audit)


def test_import_files_are_not_evidence_and_documents_stay_private(client, company, team):
    up = b"metric_code,metric,unit,site,value,note\nE_PETROL_L,,,,10,\n"
    saved = client.post(f"/companies/{company}/import", params={"fy": FY, "dry_run": "false"},
                        files={"file": ("v.csv", up)}, headers=team["maker"]).json()
    q = client.get(f"/companies/{company}/evidence-quality", params={"fy": FY}).json()
    petrol = next(v for v in q["values"] if v["metric_code"] == "E_PETROL_L")
    assert petrol["level"] == "entered" and petrol["source_document_id"] == saved["document_id"]
    bad = client.put(f"/companies/{company}/values/{petrol['id']}/evidence",
                     json={"document_id": saved["document_id"]}, headers=team["maker"])
    assert bad.status_code == 422

    other = client.post("/companies", json={"name": "Other Co", "sector": "manufacturing"}).json()["id"]
    foreign = client.post(f"/companies/{other}/documents", json={"filename": "x", "text": "Diesel 5 litres"}).json()
    r = client.put(f"/companies/{company}/values/{petrol['id']}/evidence", json={"document_id": foreign["id"]},
                   headers=team["maker"])
    assert r.status_code == 404
    stranger = signup(client, "nosy@test.in")
    assert client.get(f"/companies/{company}/evidence-quality", params={"fy": FY}, headers=stranger).status_code == 404
    assert client.get(f"/companies/{company}/evidence-quality", params={"fy": FY}, headers=NO_LOGIN).status_code == 401


def test_brsr_report_has_the_assurance_readiness_section(client, company):
    r = client.get(f"/companies/{company}/reports/brsr", params={"fy": FY})
    text = "\n".join(p.text for p in Docx(io.BytesIO(r.content)).paragraphs)
    assert "Data assurance readiness" in text and "Evidence coverage: 0.0%" in text
    assert "Emission inputs without evidence:" in text
