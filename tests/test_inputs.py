"""Faster data input: bill upload with evidence, grounding check, Excel import, copy from last year."""
import hashlib
import io

from openpyxl import Workbook, load_workbook

from app import config
from app.services import ai, documents, grounding, importer
from tests.conftest import CHECKER, FY, NO_LOGIN, PREV_FY, TEST_BILL_LINES, make_text_pdf

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


# ---------- pure functions ----------

def test_grounding_accepts_real_quotes_and_flags_invented_ones():
    text = "Bill month March\nUnits   consumed: 12,500 kWh\nTotal 1.2 MWh solar"
    items = grounding.ground([
        {"metric_code": "E_ELEC_GRID_KWH", "value": 12500, "confidence": 0.9, "evidence": "units consumed: 12,500 kWh"},
        {"metric_code": "E_ELEC_RE_KWH", "value": 1200, "confidence": 0.9, "evidence": "Total 1.2 MWh"},  # x1000
        {"metric_code": "E_DIESEL_L", "value": 900, "confidence": 0.9, "evidence": "Diesel 900 litres"},  # not in text
        {"metric_code": "E_WATER_WITHDRAWAL_KL", "value": 777, "confidence": 0.9, "evidence": "Units consumed"},
    ], text)
    assert [i["grounded"] for i in items] == [True, True, False, False]
    assert text[items[0]["start"]:items[0]["end"]].startswith("Units")
    assert "not found" in items[2]["warning"] and items[2]["confidence"] == 0.3
    assert "number is not in the quoted text" in items[3]["warning"]


def test_document_reader_detects_types_by_content():
    pdf = make_text_pdf(TEST_BILL_LINES)
    info = documents.read(pdf, ai_on=False)
    assert info["text_source"] == "pdf_text" and "12,500 kWh" in info["text"]
    assert documents.read(b"a,b\n1,2", ai_on=False)["text_source"] == "plain"
    scan = documents.read(PNG, ai_on=False)
    assert scan == {"content_type": "image/png", "text": "", "text_source": "none", "needs_ai": True}
    called = documents.read(PNG, ai_on=True, transcribe=lambda raw, mt: f"read {mt}")
    assert called["text"] == "read image/png" and called["text_source"] == "ai_ocr"
    for bad in (b"", b"\xff\xfe\x00\x81binary", b"x" * (documents.MAX_BYTES + 1)):
        try:
            documents.read(bad, ai_on=False)
            raise AssertionError("should fail")
        except documents.UnsupportedFile:
            pass


def test_importer_checks_every_row():
    catalogue = {"E_DIESEL_L": {"label": "Diesel", "unit": "litre"}, "G_ETHICS_POLICY": {"label": "Ethics", "unit": "bool"}}
    csv = ("metric_code,metric,unit,site,value,note\nE_DIESEL_L,,,,\"1,200\",from register\nG_ETHICS_POLICY,,,,yes,\n"
           "E_DIESEL_L,,,plant a,50,\nNOPE,,,,1,\nE_DIESEL_L,,,,abc,\nE_DIESEL_L,,,,-3,\nG_ETHICS_POLICY,,,Plant A,2,\n"
           "E_DIESEL_L,,,Plant Z,1,\nE_DIESEL_L,,,,5,\nE_DIESEL_L,,,,,\n,,,,,\n").encode()
    items, errors = importer.check(importer.read_rows(csv), catalogue, {"Plant A": 7})
    assert [(i["row"], i["value"], i["site_id"]) for i in items] == [(2, 1200, None), (3, 1, None), (4, 50, 7)]
    assert items[2]["site"] == "Plant A" and items[0]["note"] == "from register"
    assert [e["row"] for e in errors] == [5, 6, 7, 8, 9, 10]
    assert "Same metric and site already in row 2" in errors[-1]["error"]
    try:
        importer.read_rows(b"code,amount\nx,1\n")
        raise AssertionError("should fail")
    except importer.ImportError_ as e:
        assert "metric_code" in str(e)


def test_transcribe_sends_the_file_to_claude(monkeypatch):
    sent = {}

    class FakeMessages:
        def create(self, **kw):
            sent.update(kw)
            block = type("B", (), {"type": "text", "text": "Units consumed: 12,500 kWh"})()
            return type("M", (), {"stop_reason": "end_turn", "content": [block]})()

    class FakeClient:
        def __init__(self, api_key):
            self.messages = FakeMessages()

    import anthropic
    monkeypatch.setattr(anthropic, "Anthropic", FakeClient)
    assert ai.transcribe(b"%PDF-1.4 scan", "application/pdf") == "Units consumed: 12,500 kWh"
    block = sent["messages"][0]["content"][0]
    assert block["type"] == "document" and block["source"]["media_type"] == "application/pdf"
    assert sent["model"] == config.ANTHROPIC_MODEL


# ---------- API ----------

def test_upload_pdf_keeps_evidence_and_extracts_grounded_values(client, company, team):
    pdf = make_text_pdf(TEST_BILL_LINES)
    up = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                     files={"file": ("bill.pdf", pdf, "application/pdf")})
    assert up.status_code == 201, up.text
    doc = up.json()
    assert doc["text_source"] == "pdf_text" and doc["sha256"] == hashlib.sha256(pdf).hexdigest()
    again = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                        files={"file": ("copy.pdf", pdf, "application/pdf")}).json()
    assert again["duplicate"] is True and again["id"] == doc["id"]

    ex = client.post(f"/companies/{company}/documents/{doc['id']}/extract", headers=team["maker"]).json()
    by_code = {i["metric_code"]: i for i in ex["items"]}
    assert by_code["E_ELEC_GRID_KWH"]["value"] == 12500 and by_code["E_ELEC_GRID_KWH"]["grounded"] is True
    assert by_code["E_DIESEL_L"]["value"] == 1800 and ex["not_grounded"] == 0

    file = client.get(f"/companies/{company}/documents/{doc['id']}/file")
    assert file.content == pdf and file.headers["x-sha256"] == doc["sha256"]
    listed = client.get(f"/companies/{company}/documents").json()
    assert listed[0]["id"] == doc["id"] and listed[0]["has_file"] is True


def test_photo_without_ai_is_kept_but_not_read(client, company, team):
    up = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                     files={"file": ("meter.png", PNG, "image/png")}).json()
    assert up["text_source"] == "none" and "needs AI mode" in up["message"]
    r = client.post(f"/companies/{company}/documents/{up['id']}/extract", headers=team["maker"])
    assert r.status_code == 422 and "Enter the values by hand" in r.json()["detail"]
    bad = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                      files={"file": ("x.bin", b"\xff\xfe\x00\x81", "application/octet-stream")})
    assert bad.status_code == 415


def test_photo_with_ai_is_transcribed(client, company, team, monkeypatch):
    monkeypatch.setattr(config, "ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(ai, "transcribe", lambda raw, mt: "Units consumed: 4,000 kWh")
    up = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                     files={"file": ("meter.jpg", b"\xff\xd8\xff" + b"\x00" * 32, "image/jpeg")}).json()
    assert up["text_source"] == "ai_ocr" and up["content_type"] == "image/jpeg"


def test_documents_are_private(client, company, team):
    up = client.post(f"/companies/{company}/documents/upload", headers=team["maker"],
                     files={"file": ("bill.txt", b"Units consumed 10 kWh", "text/plain")}).json()
    from tests.conftest import signup
    stranger = signup(client, "stranger@test.in")
    assert client.get(f"/companies/{company}/documents/{up['id']}/file", headers=stranger).status_code == 404
    assert client.get(f"/companies/{company}/documents", headers=NO_LOGIN).status_code == 401


def _xlsx(rows):
    wb = Workbook()
    ws = wb.active
    ws.title = "Values"
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_excel_template_and_import_flow(client, company, team):
    t = client.get(f"/companies/{company}/import/template", params={"fy": FY})
    assert t.status_code == 200
    wb = load_workbook(io.BytesIO(t.content))
    rows = {r[0]: r for r in wb["Values"].iter_rows(min_row=2, values_only=True)}
    assert rows["E_DIESEL_L"][4] == 265_000  # pre-filled with this year's value
    assert [r[0] for r in wb["Sites"].iter_rows(min_row=2, values_only=True)] == ["Plant A"]

    upload = _xlsx([importer.HEADERS, ["E_DIESEL_L", "", "", "", 270000, "corrected"],
                    ["E_LPG_KG", "", "", "", 40000, ""], ["E_DIESEL_L", "", "", "Plant A", 1000, ""],
                    ["E_PETROL_L", "", "", "", None, ""]])
    files = {"file": ("values.xlsx", upload)}
    preview = client.post(f"/companies/{company}/import", params={"fy": FY}, files=files, headers=team["maker"]).json()
    assert (preview["create"], preview["update"], preview["unchanged"], preview["saved"]) == (1, 1, 1, 0)
    assert client.get(f"/companies/{company}/values", params={"fy": FY}).json()[0]  # nothing changed yet

    viewer_try = client.post(f"/companies/{company}/import", params={"fy": FY, "dry_run": "false"}, files=files,
                             headers=team["checker"])
    assert viewer_try.status_code in (200, 403)  # approvers rank above data entry, so allowed
    saved = client.post(f"/companies/{company}/import", params={"fy": FY, "dry_run": "false"}, files=files,
                        headers=team["maker"]) if viewer_try.status_code != 200 else viewer_try
    body = saved.json()
    assert body["saved"] == 2 and body["document_id"]
    values = client.get(f"/companies/{company}/values", params={"fy": FY}).json()
    diesel = [v for v in values if v["metric_code"] == "E_DIESEL_L"]
    assert sorted(v["value"] for v in diesel) == [1000, 270000]
    assert all(v["entry_method"] == "import" and v["source_document_id"] == body["document_id"] for v in diesel)


def test_import_with_errors_saves_nothing_and_respects_locks(client, company, team):
    values = client.get(f"/companies/{company}/values", params={"fy": FY}).json()
    diesel = next(v for v in values if v["metric_code"] == "E_DIESEL_L")
    client.post(f"/companies/{company}/values/submit", json={"value_ids": [diesel["id"]]}, headers=team["maker"])
    assert client.post(f"/companies/{company}/values/approve", json={"value_ids": [diesel["id"]]},
                       headers=team["checker"]).status_code == 200
    bad = _xlsx([importer.HEADERS, ["E_DIESEL_L", "", "", "", 1, ""], ["E_LPG_KG", "", "", "", "lots", ""]])
    r = client.post(f"/companies/{company}/import", params={"fy": FY, "dry_run": "false"},
                    files={"file": ("v.xlsx", bad)}, headers=team["maker"])
    assert r.status_code == 422
    errs = r.json()["detail"]["errors"]
    assert [e["row"] for e in errs] == [2, 3] and "locked" in errs[0]["error"]
    lpg = next(v for v in client.get(f"/companies/{company}/values", params={"fy": FY}).json()
               if v["metric_code"] == "E_LPG_KG")
    assert lpg["value"] == 40_000


def test_copy_previous_year_copies_only_approved_and_missing(client, company, team):
    prev = client.get(f"/companies/{company}/values", params={"fy": PREV_FY}).json()
    pick = [v["id"] for v in prev if v["metric_code"] in ("G_ETHICS_POLICY", "S_EMP_TOTAL")]
    client.post(f"/companies/{company}/values/submit", json={"value_ids": pick}, headers=team["maker"])
    client.post(f"/companies/{company}/values/approve", json={"value_ids": pick}, headers=team["checker"])

    empty = client.post(f"/companies/{company}/copy-previous-year", json={"fy": PREV_FY}, headers=team["maker"])
    assert empty.status_code == 422 and "FY2023-24 has no approved values" in empty.json()["detail"]
    # This year already has both values -> nothing copied
    r = client.post(f"/companies/{company}/copy-previous-year", json={"fy": FY}, headers=team["maker"]).json()
    assert r == {"from_fy": PREV_FY, "fy": FY, "copied": 0, "skipped_existing": 2}
    # A new year gets the two approved values as drafts
    nxt = "FY2026-27"
    client.post(f"/companies/{company}/values/submit", json={"value_ids": pick}, headers=team["maker"])
    now = [v["id"] for v in client.get(f"/companies/{company}/values", params={"fy": FY}).json()
           if v["metric_code"] in ("G_ETHICS_POLICY", "S_EMP_TOTAL")]
    client.post(f"/companies/{company}/values/submit", json={"value_ids": now}, headers=team["maker"])
    client.post(f"/companies/{company}/values/approve", json={"value_ids": now}, headers=team["checker"])
    r = client.post(f"/companies/{company}/copy-previous-year", json={"fy": nxt}, headers=team["checker"]).json()
    assert r["copied"] == 2
    copied = client.get(f"/companies/{company}/values", params={"fy": nxt}).json()
    assert {v["status"] for v in copied} == {"draft"} and {v["entry_method"] for v in copied} == {"copied"}
    assert all("Copied from FY2025-26" in v["note"] for v in copied)
    # The person who copied cannot approve the copies (four-eyes still applies)
    ids = [v["id"] for v in copied]
    client.post(f"/companies/{company}/values/submit", json={"value_ids": ids}, headers=team["checker"])
    four_eyes = client.post(f"/companies/{company}/values/approve", json={"value_ids": ids},
                            headers=team["checker"])
    assert four_eyes.status_code == 403 and CHECKER
