"""BRSR workbook: every question with its answer, where it comes from and its state. Pure function.

Numbers are never typed into the workbook: metric questions read the approved (or pending) data,
GHG reads the emissions engine and Scope 3 its module. Only written answers are stored here.
"""

STATES = ("missing", "draft", "submitted", "approved", "rejected")


def _metric_state(statuses: list[str | None]) -> str:
    if not statuses or any(s is None for s in statuses):
        return "missing"
    for s in ("rejected", "draft", "submitted"):
        if s in statuses:
            return s
    return "approved"


def build(structure: dict, catalogue: dict, values: dict[str, float], statuses: dict[str, str],
          emissions: dict, scope3: dict, answers: dict[str, dict], scope3_statuses: list[str]) -> dict:
    """
    values:   metric_code -> rolled-up value (drafts included)
    statuses: metric_code -> worst status among that metric's rows ("approved" only if all are)
    answers:  question_id -> {text, status, owner, copied_from, updated_by}
    """
    out_sections = []
    totals = {s: 0 for s in STATES}
    core = {k: {"attribute": v, "questions": 0, "approved": 0} for k, v in structure["core_attributes"].items()}
    by_section: dict[str, list] = {}
    for q in structure["questions"]:
        item = {k: q.get(k) for k in ("id", "section", "principle", "indicator", "ref", "text", "kind", "core")}
        item["voluntary"] = bool(q.get("voluntary"))
        if q["kind"] == "metric":
            item["values"] = [{"metric_code": c, "label": catalogue[c]["label"], "unit": catalogue[c]["unit"],
                               "value": values.get(c), "status": statuses.get(c)} for c in q["metrics"]]
            got = [statuses.get(c) for c in q["metrics"]]
            if q.get("any_of"):  # energy sources: a company that burns no coal leaves coal empty
                got = [g for g in got if g is not None]
            item["state"] = _metric_state(got)
            item["source"] = "Data entry"
        elif q["kind"] == "emissions":
            parts = ("E_ELEC_GRID_KWH", "E_ELEC_RE_KWH", "E_DIESEL_L", "E_PETROL_L", "E_LPG_KG", "E_NG_M3", "E_COAL_T")
            entered = [statuses[c] for c in parts if c in statuses]
            item["values"] = [
                {"label": "Scope 1", "unit": "tCO2e", "value": emissions.get("scope1_tco2e") if entered else None},
                {"label": "Scope 2 (market-based)", "unit": "tCO2e",
                 "value": emissions.get("scope2_market_tco2e") if entered else None},
                {"label": "Intensity", "unit": "tCO2e per INR crore", "value": emissions.get("intensity_t_per_inr_crore")},
            ]
            item["state"] = _metric_state(entered) if entered and emissions.get("complete") else "missing"
            item["source"] = "Emissions (factors from Settings)"
            if entered and not emissions.get("complete"):
                item["message"] = "Emission factors missing in Settings: " + ", ".join(
                    m if isinstance(m, str) else str(m.get("label", m)) for m in emissions.get("missing_factors", []))
        elif q["kind"] == "scope3":
            item["values"] = [{"label": "Scope 3", "unit": "tCO2e",
                               "value": scope3.get("total_tco2e") if scope3.get("entries") else None}]
            item["state"] = _metric_state(scope3_statuses) if scope3_statuses else "missing"
            item["source"] = "Scope 3 module"
        else:
            a = answers.get(q["id"])
            item["answer"] = a
            item["state"] = a["status"] if a and a["text"].strip() else "missing"
            item["source"] = "Written answer"
        totals[item["state"]] += 1
        if q.get("core"):
            c = core[str(q["core"])]
            c["questions"] += 1
            c["approved"] += item["state"] == "approved"
        by_section.setdefault(q["section"], []).append(item)
    for key, title in structure["sections"].items():
        qs = by_section.get(key, [])
        out_sections.append({"key": key, "title": title, "questions": qs,
                             "answered": sum(q["state"] != "missing" for q in qs),
                             "approved": sum(q["state"] == "approved" for q in qs)})
    n = len(structure["questions"])
    return {"sections": out_sections, "principles": structure["principles"], "counts": totals,
            "total": n, "answered_pct": round((n - totals["missing"]) / n * 100, 1) if n else 0.0,
            "approved_pct": round(totals["approved"] / n * 100, 1) if n else 0.0,
            "core": [{"key": k, **v} for k, v in core.items()]}
