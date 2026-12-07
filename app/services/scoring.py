"""ESG score engine: 0-100 overall, E/S/G pillars, completeness and ranked gaps.

All numbers (worst/best benchmark and weight per KPI, pillar weights) come from the
sector settings the user entered. Method:
1. Compute KPIs from raw data.
2. Normalise each KPI to 0-100 between the user's 'worst' and 'best' values (linear, clipped).
3. Pillar score = weighted average of the KPIs that have data and a benchmark.
4. Overall = sector-weighted average of pillars.
5. Gaps ranked by the overall points each KPI would add if it reached 'best'.
"""
from app.reference import kpis as kpi_defs, sectors as sector_settings
from app.services import emissions


def _pct(a, b):
    return a / b * 100 if (a is not None and b) else None


def compute_kpis(values: dict[str, float], factors: dict | None = None) -> dict[str, float | None]:
    em = emissions.calculate(values, factors)
    return {
        "ghg_intensity_t_per_cr": em["intensity_t_per_inr_crore"] if em["complete"] else None,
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


def normalise(value: float, worst: float, best: float) -> float:
    if best == worst:
        return 100.0
    return max(0.0, min(100.0, (value - worst) / (best - worst) * 100))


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


def score(values: dict[str, float], sector: str, sector_cfg: dict | None = None, factors: dict | None = None) -> dict:
    cfg = sector_cfg if sector_cfg is not None else sector_settings().get(sector)
    if not cfg or not cfg.get("weights") or not cfg.get("benchmarks"):
        return {"overall": None, "band": None, "pillars": {"E": None, "S": None, "G": None}, "sector": sector,
                "configured": False, "kpi_coverage_pct": 0.0, "kpis": [], "top_gaps": [],
                "message": f"No scoring settings for sector '{sector}'. Add weights and benchmarks in Settings."}

    defs = kpi_defs()
    bm = cfg["benchmarks"]
    weights = cfg["weights"]
    values_kpi = compute_kpis(values, factors)
    detail, unconfigured = [], []
    acc = {"E": [0.0, 0.0], "S": [0.0, 0.0], "G": [0.0, 0.0]}
    pillar_weight = {"E": 0.0, "S": 0.0, "G": 0.0}

    for key, d in defs.items():
        b = bm.get(key)
        if not b:
            unconfigured.append(key)
            continue
        p = d["pillar"]
        pillar_weight[p] += b["weight"]
        val = values_kpi.get(key)
        row = {"kpi": key, "label": d["label"], "pillar": p, "weight": b["weight"], "action": d["action"],
               "worst": b["worst"], "best": b["best"]}
        if val is None:
            detail.append({**row, "value": None, "score": None, "missing": True})
            continue
        s = normalise(val, b["worst"], b["best"])
        acc[p][0] += s * b["weight"]
        acc[p][1] += b["weight"]
        detail.append({**row, "value": round(val, 2), "score": round(s, 1), "missing": False})

    pillars = {p: (round(a[0] / a[1], 1) if a[1] else None) for p, a in acc.items()}
    used = {p: w for p, w in weights.items() if pillars.get(p) is not None and w > 0}
    overall = round(sum(pillars[p] * w for p, w in used.items()) / sum(used.values()), 1) if used else None

    gaps = []
    for d in detail:
        p = d["pillar"]
        if not pillar_weight[p]:
            continue
        current = d["score"] if d["score"] is not None else 0.0
        gain = (100 - current) * d["weight"] / pillar_weight[p] * weights.get(p, 0)
        if gain >= 0.5:
            gaps.append({"kpi": d["kpi"], "label": d["label"], "pillar": p, "potential_points": round(gain, 1),
                         "missing_data": d["missing"], "action": d["action"]})
    gaps.sort(key=lambda g: g["potential_points"], reverse=True)
    filled = sum(1 for d in detail if not d["missing"])

    return {
        "overall": overall, "band": band(overall) if overall is not None else None, "pillars": pillars,
        "sector": sector, "configured": True, "sector_weights": weights,
        "kpi_coverage_pct": round(filled / len(detail) * 100, 1) if detail else 0.0,
        "unconfigured_kpis": unconfigured, "kpis": detail, "top_gaps": gaps[:5],
        "scale": "0-100, higher is better",
    }
