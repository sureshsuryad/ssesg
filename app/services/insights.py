"""Insights: unusual months, SDG view, double materiality and product footprints. Pure functions.

Unusual months use the modified z-score (Iglewicz & Hoaglin, 1993): 0.6745 x (value - median) / MAD,
flagged above 3.5. It is a statistical test, not a reference value, and it only warns: nothing is changed.
"""
from statistics import median

Z_LIMIT = 3.5
MIN_MONTHS = 6
UNUSUAL_RULE = ("A month is flagged when it is far from the other months (modified z-score above 3.5, "
                "Iglewicz & Hoaglin). Needs at least six months. It is a warning only: check the bill.")


def unusual_months(values: dict[int, float]) -> list[dict]:
    """Months far from the others for one metric. Needs at least six months to say anything."""
    if len(values) < MIN_MONTHS:
        return []
    xs = list(values.values())
    med = median(xs)
    mad = median(abs(x - med) for x in xs)
    out = []
    for month, x in sorted(values.items()):
        if mad == 0:
            if x != med:
                out.append({"month": month, "value": x, "median": med, "z": None})
            continue
        z = 0.6745 * (x - med) / mad
        if abs(z) > Z_LIMIT:
            out.append({"month": month, "value": x, "median": med, "z": round(z, 1)})
    return out


def sdg_view(sdg: dict, catalogue: dict, values: dict[str, float]) -> list[dict]:
    """For each goal, the metrics linked to it and which of them the company reports this year."""
    goals: dict[str, dict] = {k: {"goal": int(k), "title": t, "metrics": []} for k, t in sdg["goals"].items()}
    for code, linked in sdg["metrics"].items():
        for g in linked:
            goals[str(g)]["metrics"].append({"metric_code": code, "label": catalogue[code]["label"],
                                             "unit": catalogue[code]["unit"], "value": values.get(code)})
    out = []
    for g in sorted(goals.values(), key=lambda x: x["goal"]):
        reported = sum(m["value"] is not None for m in g["metrics"])
        out.append({**g, "reported": reported, "linked": len(g["metrics"])})
    return out


def materiality(topics: dict[str, dict], scores: dict[str, dict], threshold: int | None) -> dict:
    """Double materiality: a topic is material when impact OR financial score reaches the company's threshold."""
    rows = []
    for key, t in topics.items():
        s = scores.get(key)
        material = None
        if s and threshold:
            material = s["impact"] >= threshold or s["financial"] >= threshold
            basis = [n for n, v in (("impact", s["impact"]), ("financial", s["financial"])) if v >= threshold]
        rows.append({"key": key, "label": t["label"], "pillar": t["pillar"], "gri": t["gri"], "sdg": t["sdg"],
                     "impact": s["impact"] if s else None, "financial": s["financial"] if s else None,
                     "rationale": s.get("rationale") if s else None, "material": material,
                     "basis": basis if s and threshold else []})
    scored = [r for r in rows if r["impact"] is not None]
    msg = None
    if not threshold:
        msg = "Set the threshold (1-5) your board agreed: a topic at or above it on either dimension is material."
    elif not scored:
        msg = "Score each topic for its impact on people and planet and for its effect on your finances."
    return {"threshold": threshold, "topics": rows, "scored": len(scored), "total": len(rows),
            "material": [r["label"] for r in rows if r["material"]], "message": msg}


def product_footprint(product: dict, materials: list[dict], factors: dict[str, dict],
                      scope12_tco2e: float | None, scope12_complete: bool) -> dict:
    """Cradle-to-gate kgCO2e per declared unit = materials x factors + allocated share of Scope 1+2 / output."""
    lines, missing = [], []
    materials_t = 0.0
    for m in materials:
        f = factors.get(m["factor_key"])
        if f is None:
            missing.append(f"Scope 3 factor '{m['factor_key']}' (Settings) for {m['description']}")
            lines.append({**m, "tco2e_per_unit": None})
            continue
        t = m["quantity_per_unit"] * f["value"] / 1000  # Settings factors are kg CO2e per unit
        materials_t += t
        lines.append({**m, "factor_unit": f["unit"], "factor_value": f["value"], "tco2e_per_unit": t})
    own = None
    if scope12_tco2e is None or not scope12_complete:
        missing.append("Complete Scope 1+2 for the year (emission factors in Settings)")
    elif product["annual_output"] > 0:
        own = scope12_tco2e * product["allocation_pct"] / 100 / product["annual_output"]
    complete = not missing
    total = materials_t + (own or 0)
    return {"product_id": product["id"], "unit": product["unit"], "lines": lines,
            "materials_kgco2e_per_unit": round(materials_t * 1000, 3),
            "own_operations_kgco2e_per_unit": round(own * 1000, 3) if own is not None else None,
            "total_kgco2e_per_unit": round(total * 1000, 3) if complete else None,
            "complete": complete, "missing": missing,
            "boundary": "Cradle-to-gate: purchased materials plus the allocated share of own Scope 1+2. "
                        "Transport to customers, use and end of life are not included."}
