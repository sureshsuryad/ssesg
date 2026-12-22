"""Excel / CSV import of metric values - parsing and checks are pure functions, unit-tested.

One template covers every metric. A row is: metric_code, metric (label, ignored), unit (ignored), site
(blank = whole company), value, note. Rows with a blank value are skipped. Every row is checked before
anything is saved; the import is all-or-nothing.
"""
import csv
from io import BytesIO, StringIO

HEADERS = ["metric_code", "metric", "unit", "site", "value", "note"]
MAX_ROWS = 5000


class ImportError_(ValueError):
    pass


def template_xlsx(catalogue: dict, sites: list[str], fy: str, current: dict) -> bytes:
    """An .xlsx with every metric. `current` maps (metric_code, site_name or '') -> value to pre-fill."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.worksheet.datavalidation import DataValidation

    wb = Workbook()
    ws = wb.active
    ws.title = "Values"
    ws.append(HEADERS)
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.fill = PatternFill("solid", fgColor="DDEBDD")
    for code, m in sorted(catalogue.items(), key=lambda kv: (kv[1].get("pillar", ""), kv[0])):
        ws.append([code, m["label"], m["unit"], "", current.get((code, "")), None])
    for (code, site), value in sorted(current.items()):
        if site and code in catalogue:
            ws.append([code, catalogue[code]["label"], catalogue[code]["unit"], site, value, None])
    for col, width in zip("ABCDEF", (26, 60, 10, 24, 14, 40)):
        ws.column_dimensions[col].width = width
    ws.freeze_panes = "A2"
    if sites:
        sheet = wb.create_sheet("Sites")
        sheet.append(["Site names you can use in the 'site' column"])
        for s in sites:
            sheet.append([s])
        dv = DataValidation(type="list", formula1=f"=Sites!$A$2:$A${len(sites) + 1}", allow_blank=True)
        ws.add_data_validation(dv)
        dv.add(f"D2:D{MAX_ROWS}")
    help_ = wb.create_sheet("How to use")
    for line in [
        f"ESG Compass import template for {fy}",
        "1. Fill the 'value' column in the Values sheet. Leave it blank to skip a metric.",
        "2. Use the unit shown in the 'unit' column (for yes/no metrics use 1 for yes and 0 for no).",
        "3. Leave 'site' blank for a company-wide number, or pick a site to enter a value for one site.",
        "   To enter one metric for several sites, copy the row once per site.",
        "4. Upload the file on the Data entry page. You will see a preview with any errors before saving.",
        "5. Everything is saved as a draft and must be sent for approval. Approved values cannot be overwritten.",
    ]:
        help_.append([line])
    help_.column_dimensions["A"].width = 100
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def read_rows(raw: bytes) -> list[tuple[int, dict]]:
    """(row number, {header: value}) from an .xlsx or .csv file. Row numbers match what the user sees."""
    if raw[:2] == b"PK":
        from openpyxl import load_workbook

        try:
            wb = load_workbook(BytesIO(raw), read_only=True, data_only=True)
        except Exception:
            raise ImportError_("This Excel file could not be opened. Save it as .xlsx and try again.") from None
        ws = wb["Values"] if "Values" in wb.sheetnames else wb.worksheets[0]
        rows = list(ws.iter_rows(values_only=True))
    else:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ImportError_("Use the .xlsx template or a UTF-8 .csv file.") from None
        rows = list(csv.reader(StringIO(text)))
    if not rows:
        raise ImportError_("The file is empty.")
    header = [str(h or "").strip().lower() for h in rows[0]]
    for required in ("metric_code", "value"):
        if required not in header:
            raise ImportError_(f"Column '{required}' is missing. Download the template and keep its first row.")
    if len(rows) - 1 > MAX_ROWS:
        raise ImportError_(f"Too many rows (max {MAX_ROWS}).")
    out = []
    for n, row in enumerate(rows[1:], start=2):
        cells = {h: row[i] if i < len(row) else None for i, h in enumerate(header) if h}
        out.append((n, cells))
    return out


def _number(v) -> float | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    if s.lower() in ("yes", "y", "true"):
        return 1.0
    if s.lower() in ("no", "n", "false"):
        return 0.0
    return float(s)  # raises ValueError


def check(rows: list[tuple[int, dict]], catalogue: dict, sites: dict[str, int]) -> tuple[list[dict], list[dict]]:
    """Returns (items, errors). Items: {row, metric_code, label, unit, site, site_id, value, note}."""
    items, errors, seen = [], [], {}
    lower_sites = {k.strip().lower(): (k, v) for k, v in sites.items()}
    for n, cells in rows:
        code = str(cells.get("metric_code") or "").strip()
        raw_value = cells.get("value")
        if not code and (raw_value is None or str(raw_value).strip() == ""):
            continue  # empty line
        try:
            value = _number(raw_value)
        except ValueError:
            errors.append({"row": n, "metric_code": code, "error": f"'{raw_value}' is not a number"})
            continue
        if value is None:
            continue  # metric left blank on purpose
        meta = catalogue.get(code)
        if meta is None:
            errors.append({"row": n, "metric_code": code, "error": "Unknown metric_code. Use the codes in the template"})
            continue
        if value < 0:
            errors.append({"row": n, "metric_code": code, "error": "Value cannot be negative"})
            continue
        if meta["unit"] == "bool" and value not in (0, 1):
            errors.append({"row": n, "metric_code": code, "error": "Use 1 for yes and 0 for no"})
            continue
        site_name = str(cells.get("site") or "").strip()
        site_id = None
        if site_name:
            match = lower_sites.get(site_name.lower())
            if match is None:
                errors.append({"row": n, "metric_code": code, "error": f"Site '{site_name}' does not exist. Add it under Sites first"})
                continue
            site_name, site_id = match
        key = (code, site_id)
        if key in seen:
            errors.append({"row": n, "metric_code": code,
                           "error": f"Same metric and site already in row {seen[key]}. Keep one row"})
            continue
        seen[key] = n
        note = cells.get("note")
        items.append({"row": n, "metric_code": code, "label": meta["label"], "unit": meta["unit"],
                      "site": site_name or None, "site_id": site_id, "value": value,
                      "note": str(note).strip()[:500] if note not in (None, "") else None})
    return items, errors
