"""ESG score engine: 0-100 overall, E/S/G pillars, completeness and ranked gaps.

Method (transparent so clients and raters can follow it):
1. Compute KPIs from raw data.
2. Normalise each KPI to 0-100 between a 'worst' and 'best' benchmark (linear, clipped).
3. Pillar score = weighted average of the KPIs that have data (weights re-scaled).
4. Overall = sector-weighted average of pillars.
5. A data-completeness penalty is reported separately, never hidden inside the score.
"""
from app.reference import benchmarks
from app.services import emissions


def _pct(a, b):
    return a / b * 100 if (a is not None and b) else None


def compute_kpis(values: dict[str, float]) -> dict[str, float | None]:
    em = emissions.calculate(values)
    return {
        "ghg_intensity_t_per_cr": em["intensity_t_per_inr_crore"],
        "renewable_share_pct": em["renewable_share_pct"],
        "water_recycling_pct": _pct(values.get("E_WATER_RECYCLED_KL"), values.get("E_WATER_WITHDRAWAL_KL")),
        "waste_recycling_pct": _pct(values.get("E_WASTE_RECYCLED_T"), values.get("E_WASTE_GEN_T")),
        "women_workforce_pct": _pct(values.get("S_EMP_FEMALE"), values.get("S_EMP_TOTAL")),
        "women_mgmt_pct": values.get("S_WOMEN_MGMT_PCT"),
        "ltifr": values.get("S_LTIFR"),
        "fatalities": values.get("S_FATALITIES"),
        "training_hours": values.get("S_TRAINING_HRS_PER_EMP"),
        "wage_parity": values.get("S_WAGE_RATIO_FM"),
        "independent_director_pct": _pct(values.get("G_INDEP_DIRECTORS"), values.get("G_BOARD_SIZE")),
        "women_director_pct": _pct(values.get("G_WOMEN_DIRECTORS"), values.get("G_BOARD_SIZE")),
        "esg_committee": values.get("G_ESG_COMMITTEE"),
        "ethics_policy": values.get("G_ETHICS_POLICY"),
        "climate_target": values.get("G_CLIMATE_TARGET"),
        "data_breaches": values.get("G_DATA_BREACHES"),
    }


def _bound(spec, key: str, sector: str) -> float:
    v = spec[key]
    return v.get(sector, v["default"]) if isinstance(v, dict) else v


def normalise(value: float, worst: float, best: float) -> float:
    if best == worst:
        return 100.0
    score = (value - worst) / (best - worst) * 100
    return max(0.0, min(100.0, score))


def band(score: float) -> str:
    if score >= 80:
        return "Leader"
    if score >= 65:
        return "Strong"
    if score >= 50:
        return "Average"
    if score >= 35:
        return "Below average"
    return "Laggard"


def _overall(pillar_acc: dict[str, list[float]], weights: dict[str, float]) -> float | None:
    """Sector-weighted average of the pillars that have data (unrounded)."""
    pillars = {p: acc[0] / acc[1] for p, acc in pillar_acc.items() if acc[1]}
    used = {p: w for p, w in weights.items() if p in pillars}
    if not used:
        return None
    return sum(pillars[p] * w for p, w in used.items()) / sum(used.values())


def score(values: dict[str, float], sector: str = "default") -> dict:
    bm = benchmarks()
    sector_key = sector if sector in bm["sector_weights"] else "default"
    kpis = compute_kpis(values)
    detail = []
    pillar_acc = {"E": [0.0, 0.0], "S": [0.0, 0.0], "G": [0.0, 0.0]}  # [weighted sum, weight used]

    for key, spec in bm["kpis"].items():
        p = spec["pillar"]
        val = kpis.get(key)
        worst, best = _bound(spec, "worst", sector_key), _bound(spec, "best", sector_key)
        if val is None:
            detail.append({"kpi": key, "label": spec["label"], "pillar": p, "value": None, "score": None,
                           "weight": spec["weight"], "action": spec["action"], "missing": True})
            continue
        s = normalise(val, worst, best)
        pillar_acc[p][0] += s * spec["weight"]
        pillar_acc[p][1] += spec["weight"]
        detail.append({"kpi": key, "label": spec["label"], "pillar": p, "value": round(val, 2), "score": round(s, 1),
                       "weight": spec["weight"], "action": spec["action"], "missing": False})

    weights = bm["sector_weights"][sector_key]
    pillars = {p: (round(acc[0] / acc[1], 1) if acc[1] else None) for p, acc in pillar_acc.items()}
    raw_overall = _overall(pillar_acc, weights)
    overall = round(raw_overall, 1) if raw_overall is not None else None

    # Gap ranking: exactly how many overall points the score would gain if this KPI reached 'best'.
    # For a missing KPI this re-runs the same weighting the score uses (weights are re-scaled over
    # the KPIs that have data), so the gain is not overstated as if the KPI scored zero today.
    gaps = []
    for d in detail:
        p = d["pillar"]
        trial = {k: list(v) for k, v in pillar_acc.items()}
        if d["missing"]:
            trial[p][0] += 100 * d["weight"]
            trial[p][1] += d["weight"]
        else:
            trial[p][0] += (100 - d["score"]) * d["weight"]
        new_overall = _overall(trial, weights)
        gain = (new_overall - (raw_overall or 0.0)) if new_overall is not None else 0.0
        if gain >= 0.5:
            gaps.append({"kpi": d["kpi"], "label": d["label"], "pillar": p,
                         "potential_points": round(gain, 1), "missing_data": d["missing"], "action": d["action"]})
    gaps.sort(key=lambda g: g["potential_points"], reverse=True)

    filled = sum(1 for d in detail if not d["missing"])
    return {
        "overall": overall,
        "band": band(overall) if overall is not None else None,
        "pillars": pillars,
        "sector": sector_key,
        "sector_weights": weights,
        "kpi_coverage_pct": round(filled / len(detail) * 100, 1),
        "kpis": detail,
        "top_gaps": gaps[:5],
        "gaps": gaps,
        "scale": "0-100, higher is better (same direction as SEBI's ESG rating scale)",
    }
