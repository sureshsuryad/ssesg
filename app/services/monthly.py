"""Monthly data: month labels for a reporting year, roll-up to the year and data-owner tasks. Pure functions."""
from datetime import date, timedelta

# Flows that add up over months. Head counts, %, rates and yes/no are entered once a year.
MONTHLY_UNITS = {"kWh", "litre", "kg", "m3", "tonne", "kL", "INR"}
MONTH_NAMES = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def months(fy: str, period: str = "apr_mar") -> list[dict]:
    """The 12 months of a reporting year: [{month: 1, label: 'Apr 2025', start, end}, ...]."""
    start_year = int(fy[2:6])
    first = 4 if period == "apr_mar" else 1
    out = []
    for i in range(12):
        m0 = first - 1 + i
        y, m = start_year + m0 // 12, m0 % 12 + 1
        start = date(y, m, 1)
        end = (date(y + (m == 12), m % 12 + 1, 1)) - timedelta(days=1)
        out.append({"month": i + 1, "label": f"{MONTH_NAMES[m - 1]} {y}", "start": start, "end": end})
    return out


def year_end(fy: str, period: str = "apr_mar") -> date:
    return months(fy, period)[-1]["end"]


def rollup(values_by_month: dict[int, float], fy: str, period: str = "apr_mar") -> dict:
    """Total of the months entered and which months are missing. complete is True only with all 12."""
    labels = months(fy, period)
    missing = [m["label"] for m in labels if m["month"] not in values_by_month]
    return {"total": sum(values_by_month.values()) if values_by_month else None,
            "filled": len(values_by_month), "missing": missing, "complete": not missing,
            "span": f"{labels[0]['label']} – {labels[-1]['label']}"}


def tasks(owners: list[dict], monthly: set[tuple], yearly: dict[tuple, str], fy: str, today: date,
          period: str = "apr_mar", soon_days: int = 14) -> list[dict]:
    """Open data tasks.

    owners:  [{id, metric_code, label, site_id, site, email, frequency, due_days}]
    monthly: {(metric_code, site_id, month)} already entered
    yearly:  {(metric_code, site_id): status} of the yearly values
    A month is due `due_days` after it ends. Overdue: due date passed and nothing entered.
    Due soon: due within `soon_days`. Months not yet due are not listed. A yearly value that was
    sent back (rejected) is always a task.
    """
    out = []
    for o in owners:
        key = (o["metric_code"], o["site_id"])
        status = yearly.get(key)
        base = {k: o[k] for k in ("metric_code", "label", "site_id", "site", "email")} | {"owner_id": o["id"]}
        if status == "rejected":
            out.append(base | {"period": fy, "due": None, "state": "sent_back"})
            continue
        if status in ("submitted", "approved"):
            continue
        if o["frequency"] == "monthly":
            for m in months(fy, period):
                due = m["end"] + timedelta(days=o["due_days"])
                if (o["metric_code"], o["site_id"], m["month"]) in monthly or due - timedelta(days=soon_days) > today:
                    continue
                out.append(base | {"period": m["label"], "month": m["month"], "due": due.isoformat(),
                                   "state": "overdue" if due < today else "due_soon"})
        elif status is None:
            due = year_end(fy, period) + timedelta(days=o["due_days"])
            if due - timedelta(days=soon_days) <= today:
                out.append(base | {"period": fy, "due": due.isoformat(),
                                   "state": "overdue" if due < today else "due_soon"})
    order = {"sent_back": 0, "overdue": 1, "due_soon": 2}
    return sorted(out, key=lambda t: (order[t["state"]], t["due"] or "", t["label"]))
