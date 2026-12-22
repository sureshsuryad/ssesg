"""Scope 3 (value chain) engine - pure function, unit-tested.

Each entry is one line of the GHG Protocol Scope 3 inventory:
  supplier  -> quantity is already tCO2e (the supplier's own figure for what it supplied to you)
  activity  -> quantity (tonnes, tonne-km, kWh, ...) x the activity factor from Settings
  spend     -> quantity (INR) x the spend-based factor from Settings
Factors are only ever the ones the user entered. An entry whose factor is missing is listed in
`missing_factors` and left out of the total, which is then marked incomplete. Nothing is guessed.
"""
from app.reference import scope3_categories, scope3_factors, scope3_methods


def entry_tco2e(entry: dict, factors: dict) -> float | None:
    """tCO2e of one entry, or None when its factor is missing."""
    if entry["method"] == "supplier":
        return entry["quantity"]
    f = factors.get(entry.get("factor_key") or "")
    if f is None or f.get("method") != entry["method"]:
        return None
    return entry["quantity"] * f["value"] / 1000


def calculate(entries: list[dict], factors: dict | None = None) -> dict:
    """entries: dicts with id, category, method, description, quantity, unit, factor_key, status."""
    factors = scope3_factors() if factors is None else factors
    cats, methods = scope3_categories(), scope3_methods()
    by_cat: dict[int, dict] = {}
    by_method = {m: 0.0 for m in methods}
    lines, missing = [], {}
    total = 0.0

    for e in entries:
        t = entry_tco2e(e, factors)
        f = factors.get(e.get("factor_key") or "") if e["method"] != "supplier" else None
        lines.append({
            "id": e.get("id"), "category": e["category"], "category_label": cats[e["category"]]["label"],
            "method": e["method"], "description": e["description"], "quantity": e["quantity"], "unit": e["unit"],
            "factor_key": e.get("factor_key"), "factor": f["value"] if f else None,
            "factor_unit": f"kgCO2e/{f['unit']}" if f else None,
            "source": f.get("source") if f else None, "factor_year": f.get("year") if f else None,
            "status": e.get("status"), "tco2e": round(t, 3) if t is not None else None,
        })
        if t is None:
            key = e.get("factor_key") or "(none)"
            missing.setdefault(key, {"factor_key": key, "method": e["method"], "entries": 0})
            missing[key]["entries"] += 1
            continue
        total += t
        by_method[e["method"]] += t
        c = by_cat.setdefault(e["category"], {"tco2e": 0.0, "entries": 0,
                                              "methods": {m: 0.0 for m in methods}})
        c["tco2e"] += t
        c["entries"] += 1
        c["methods"][e["method"]] += t

    categories = []
    for n in sorted(by_cat):
        c = by_cat[n]
        categories.append({
            "category": n, "label": cats[n]["label"], "direction": cats[n]["direction"],
            "tco2e": round(c["tco2e"], 2), "entries": c["entries"],
            "share_pct": round(c["tco2e"] / total * 100, 1) if total else None,
            "methods": {m: round(v, 2) for m, v in c["methods"].items()},
        })
    method_mix = [{
        "method": m, "label": meta["label"], "quality": meta["quality"], "uncertainty": meta["uncertainty"],
        "tco2e": round(by_method[m], 2), "share_pct": round(by_method[m] / total * 100, 1) if total else None,
    } for m, meta in methods.items()]
    reported = {e["category"] for e in entries}

    return {
        "total_tco2e": round(total, 2),
        "entries": len(entries),
        "complete": not missing,
        "missing_factors": list(missing.values()),
        "categories": categories,
        "categories_reported": sorted(reported),
        "categories_not_reported": [{"category": n, "label": c["label"]}
                                    for n, c in cats.items() if n not in reported],
        "method_mix": method_mix,
        "lines": lines,
        "note": ("Scope 3 is reported separately from Scope 1 and 2 (GHG Protocol). Categories with no entries "
                 "are not reported, not zero. Spend-based lines are rough estimates."),
    }
