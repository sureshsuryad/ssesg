"""Consulting firm portfolio: how each client stands against its deadline - pure functions, unit-tested.

Health is a rule on real counts and the firm's own deadline, not a score:
  done   - the year's data is ready to report
  red    - deadline passed, or 14 days or less left with required values still missing
  amber  - no data entered yet, 30 days or less left, overdue data tasks, values waiting for approval, or no deadline set
  green  - none of the above
"""
from datetime import date

SERVICES = {"brsr": "BRSR report", "ghg": "GHG inventory (Scope 1-3)", "full": "Full ESG programme",
            "assurance_prep": "Assurance readiness"}


def health(*, deadline: date | None, today: date, ready: bool, required_missing: int,
           waiting_approval: int, overdue_tasks: int, started: bool = True) -> dict:
    days = (deadline - today).days if deadline else None
    if ready:
        return {"level": "done", "days_left": days, "reason": "Ready to report"}
    if days is not None and days < 0:
        return {"level": "red", "days_left": days, "reason": f"Deadline passed {-days} day(s) ago"}
    if days is not None and days <= 14 and required_missing:
        return {"level": "red", "days_left": days,
                "reason": f"{days} day(s) left and {required_missing} required value(s) missing"}
    if days is None:
        return {"level": "amber", "days_left": None, "reason": "No deadline set"}
    if days <= 30:
        return {"level": "amber", "days_left": days, "reason": f"{days} day(s) left"}
    if not started:
        return {"level": "amber", "days_left": days, "reason": "No data entered yet"}
    if overdue_tasks:
        return {"level": "amber", "days_left": days, "reason": f"{overdue_tasks} overdue data task(s) at the client"}
    if waiting_approval:
        return {"level": "amber", "days_left": days, "reason": f"{waiting_approval} value(s) waiting for approval"}
    return {"level": "green", "days_left": days, "reason": f"{days} day(s) left"}


def summary(rows: list[dict]) -> dict:
    levels = ("red", "amber", "green", "done")
    return {"clients": len(rows), **{lv: sum(r["health"]["level"] == lv for r in rows) for lv in levels},
            "waiting_approval": sum(r["waiting_approval"] for r in rows),
            "due_30_days": sum(1 for r in rows if r["health"]["days_left"] is not None
                               and 0 <= r["health"]["days_left"] <= 30)}


ORDER = {"red": 0, "amber": 1, "green": 2, "done": 3}


def sort_rows(rows: list[dict]) -> list[dict]:
    """Most urgent first: health, then nearest deadline, then name."""
    return sorted(rows, key=lambda r: (ORDER[r["health"]["level"]],
                                       r["health"]["days_left"] if r["health"]["days_left"] is not None else 10**6,
                                       r["name"].lower()))
