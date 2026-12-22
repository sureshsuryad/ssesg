"""BRSR workbook question by question, written answers with four-eyes approval, and the assurance pack."""
import io
import json
import zipfile

from app.reference import brsr_structure, metrics
from app.services import brsr
from tests.conftest import FY, PREV_FY, add_member


def test_structure_covers_all_core_attributes_and_known_metrics():
    s = brsr_structure()
    codes = set(metrics())
    assert {str(q["core"]) for q in s["questions"] if q.get("core")} == set(s["core_attributes"])
    assert all(c in codes for q in s["questions"] for c in q.get("metrics", []))
    assert len({q["id"] for q in s["questions"]}) == len(s["questions"])


def test_metric_state_is_the_weakest_value():
    s = {"core_attributes": {"3": "Energy"}, "sections": {"C": "C"}, "principles": {},
         "questions": [{"id": "Q", "section": "C", "ref": "r", "text": "t", "kind": "metric",
                        "metrics": ["E_ELEC_GRID_KWH", "E_DIESEL_L"], "core": 3}]}
    cat = metrics()
    one = brsr.build(s, cat, {"E_ELEC_GRID_KWH": 5}, {"E_ELEC_GRID_KWH": "approved"}, {}, {}, {}, [])
    assert one["sections"][0]["questions"][0]["state"] == "missing"
    both = brsr.build(s, cat, {}, {"E_ELEC_GRID_KWH": "approved", "E_DIESEL_L": "submitted"}, {}, {}, {}, [])
    assert both["sections"][0]["questions"][0]["state"] == "submitted"
    done = brsr.build(s, cat, {}, {"E_ELEC_GRID_KWH": "approved", "E_DIESEL_L": "approved"}, {}, {}, {}, [])
    assert done["core"][0]["approved"] == 1 and done["approved_pct"] == 100.0


def _q(wb, qid):
    return next(q for s in wb["sections"] for q in s["questions"] if q["id"] == qid)


def test_workbook_reads_the_data_and_written_answers_need_four_eyes(client, company, team):
    url = f"/companies/{company}/brsr"
    wb = client.get(url, params={"fy": FY}).json()
    energy = _q(wb, "C6_ENERGY")
    assert energy["kind"] == "metric" and energy["state"] == "draft" and energy["core"] == 3
    assert any(v["value"] is not None for v in energy["values"])
    assert _q(wb, "C6_GHG")["values"][0]["value"] is not None
    assert _q(wb, "C6_SCOPE3")["state"] == "missing"
    assert _q(wb, "C6_GREEN_CREDITS")["voluntary"] is True
    assert wb["total"] == len(brsr_structure()["questions"])

    assert client.put(f"{url}/C6_ENERGY", headers=team["maker"], json={"fy": FY, "text": "x"}).status_code == 422
    text = "We engage employees, suppliers and investors quarterly."
    r = client.put(f"{url}/C4_STAKEHOLDERS", headers=team["maker"],
                   json={"fy": FY, "text": text, "owner_email": "maker@test.in"})
    assert r.status_code == 200 and r.json()["owner"] == "maker@test.in"
    bad_owner = client.put(f"{url}/C4_STAKEHOLDERS", headers=team["maker"],
                           json={"fy": FY, "text": text, "owner_email": "stranger@x.in"})
    assert bad_owner.status_code == 422
    act = f"{url}/answers"
    assert client.post(f"{act}/submit", headers=team["maker"],
                       json={"fy": FY, "question_ids": ["C4_STAKEHOLDERS"]}).status_code == 200
    assert client.post(f"{act}/approve", headers=team["maker"],
                       json={"fy": FY, "question_ids": ["C4_STAKEHOLDERS"]}).status_code == 403
    ok = client.post(f"{act}/approve", headers=team["checker"], json={"fy": FY, "question_ids": ["C4_STAKEHOLDERS"]})
    assert ok.status_code == 200 and ok.json()[0]["status"] == "approved"
    locked = client.put(f"{url}/C4_STAKEHOLDERS", headers=team["maker"], json={"fy": FY, "text": "new"})
    assert locked.status_code == 409
    assert _q(client.get(url, params={"fy": FY}).json(), "C4_STAKEHOLDERS")["state"] == "approved"

    nxt = "FY2026-27"
    copied = client.post(f"{url}/copy-previous", headers=team["maker"], json={"fy": nxt}).json()
    assert copied["copied"] == ["C4_STAKEHOLDERS"]
    a = _q(client.get(url, params={"fy": nxt}).json(), "C4_STAKEHOLDERS")["answer"]
    assert a["status"] == "draft" and a["copied_from"] == FY and a["text"] == text
    again = client.post(f"{url}/copy-previous", headers=team["maker"], json={"fy": nxt}).json()
    assert again["copied"] == []
    none = client.post(f"{url}/copy-previous", headers=team["maker"], json={"fy": PREV_FY}).json()
    assert "has no approved written answers" in none["message"]


def test_assurance_pack_for_an_auditor(client, company, team):
    up = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                     files={"file": ("march-bill.txt", b"Units consumed 1000 kWh", "text/plain")})
    assert up.status_code == 201, up.text
    elec = next(v for v in client.get(f"/companies/{company}/values", params={"fy": FY}).json()
                if v["metric_code"] == "E_ELEC_GRID_KWH")
    linked = client.put(f"/companies/{company}/values/{elec['id']}/evidence", headers=team["maker"],
                        json={"document_id": up.json()["id"]})
    assert linked.status_code == 200, linked.text
    auditor = add_member(client, company, "auditor@test.in", "auditor")
    r = client.get(f"/companies/{company}/assurance-pack", params={"fy": FY}, headers=auditor)
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(r.content))
    names = set(z.namelist())
    assert {"README.txt", "values.csv", "brsr_workbook.csv", "audit_trail.csv", "audit_check.json"} <= names
    assert "E_ELEC_GRID_KWH" in z.read("values.csv").decode()
    assert "P6 Essential 7" in z.read("brsr_workbook.csv").decode()
    assert json.loads(z.read("audit_check.json"))["valid"] is True
    assert any(n.startswith("evidence/") and n.endswith("march-bill.txt") for n in names)
    assert up.json()["sha256"] in z.read("values.csv").decode()
    assert "nothing in this pack is estimated" in z.read("README.txt").decode()
    trail = client.get("/audit", params={"company_id": company}).json()
    assert trail[0]["action"] == "export" and trail[0]["actor"] == "auditor@test.in"
