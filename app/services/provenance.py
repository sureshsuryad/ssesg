"""Evidence quality of every reported number - pure functions, unit-tested.

Each value gets a level from what backs it. There are no weights or made-up scores: the summary is
counts and shares of real values, so nothing here needs a reference number from Settings.

  verified   linked to an evidence document (bill, invoice, register) AND approved by a second person
  evidenced  linked to an evidence document, not yet approved
  entered    typed in or imported from a spreadsheet, with no evidence document
  estimated  copied from last year and not yet checked (the number may not be this year's)

A filled-in import spreadsheet is not evidence (it is just another way of typing), so values whose
only document is an import file count as "entered".
"""

LEVELS = {
    "verified": {"label": "Verified", "help": "Backed by a document and approved by a second person"},
    "evidenced": {"label": "Backed by a document", "help": "Linked to a bill or register, waiting for approval"},
    "entered": {"label": "Typed, no document", "help": "Typed in or imported, with no bill or register attached"},
    "estimated": {"label": "Estimate", "help": "Copied from last year and not yet checked"},
}
ORDER = list(LEVELS)


def level(status: str, entry_method: str, has_evidence: bool) -> str:
    if entry_method == "copied":
        return "estimated"
    if has_evidence:
        return "verified" if status == "approved" else "evidenced"
    return "entered"


def summarise(values: list[dict], catalogue: dict) -> dict:
    """values: [{id, metric_code, site_id, value, status, entry_method, has_evidence, source_document_id}]."""
    counts = {k: 0 for k in ORDER}
    by_pillar: dict[str, dict[str, int]] = {}
    rows, to_improve = [], []
    for v in values:
        meta = catalogue.get(v["metric_code"], {})
        lv = level(v["status"], v["entry_method"], v["has_evidence"])
        counts[lv] += 1
        pillar = meta.get("pillar", "?")
        by_pillar.setdefault(pillar, {k: 0 for k in ORDER})[lv] += 1
        row = {**v, "level": lv, "label": meta.get("label", v["metric_code"]), "unit": meta.get("unit"),
               "pillar": pillar, "drives_emissions": bool(meta.get("emission_scope"))}
        rows.append(row)
        if lv in ("entered", "estimated"):
            to_improve.append(row)
    total = len(values)

    def pct(n: int) -> float | None:
        return round(n / total * 100, 1) if total else None

    # Fix first: numbers that feed the emissions calculation, then estimates, then the rest.
    to_improve.sort(key=lambda r: (not r["drives_emissions"], r["level"] != "estimated", r["metric_code"]))
    emission_rows = [r for r in rows if r["drives_emissions"]]
    return {
        "total": total,
        "counts": counts,
        "levels": [{"level": k, **LEVELS[k], "count": counts[k], "share_pct": pct(counts[k])} for k in ORDER],
        "evidence_coverage_pct": pct(counts["verified"] + counts["evidenced"]),
        "verified_pct": pct(counts["verified"]),
        "emission_inputs": len(emission_rows),
        "emission_inputs_evidenced": sum(r["level"] in ("verified", "evidenced") for r in emission_rows),
        "by_pillar": by_pillar,
        "values": rows,
        "to_improve": to_improve,
        "message": None if total else "No values entered for this year yet.",
    }
