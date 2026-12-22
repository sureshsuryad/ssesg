"""The company's reporting journey and the ONE next step to show on Home - pure function, unit-tested.

Steps: Setup -> Collect -> Review -> Report. The next step depends on the person's role, so a data
owner is pointed at missing data, an approver at the approval queue and an admin at whatever blocks
the report. Every count comes from real records; nothing is estimated.
"""

STEPS = ("setup", "collect", "review", "report")


def _pct(n: int, d: int) -> float | None:
    return round(n / d * 100, 1) if d else None


def build(*, role: str, fy: str, setup: dict, collect: dict, review: dict, report: dict) -> dict:
    """
    setup:   {profile_done, sites, members}
    collect: {filled, total_metrics, required_missing: [labels], drafts_mine, drafts, overdue_mine}
    review:  {rows, submitted, approved, rejected_mine, quality_errors, evidence_pct}
    report:  {brsr_core_pct, ready_to_report}
    """
    steps = {
        "setup": {"done": setup["profile_done"] and setup["sites"] > 0,
                  "detail": f"{setup['sites']} site(s), {setup['members']} team member(s)"},
        "collect": {"done": collect["total_metrics"] > 0 and not collect["required_missing"],
                    "pct": _pct(collect["filled"], collect["total_metrics"]),
                    "detail": f"{collect['filled']} of {collect['total_metrics']} metrics filled"},
        "review": {"done": review["rows"] > 0 and review["approved"] == review["rows"],
                   "pct": _pct(review["approved"], review["rows"]),
                   "detail": f"{review['approved']} of {review['rows']} values approved"},
        "report": {"done": bool(report["ready_to_report"]),
                   "pct": report["brsr_core_pct"],
                   "detail": "Ready to report" if report["ready_to_report"] else "Not ready yet"},
    }
    nxt = _next(role, fy, setup, collect, review, report)
    waiting = []
    if review["submitted"]:
        waiting.append({"key": "approvals", "count": review["submitted"], "label": "values waiting for approval"})
    if review["rejected_mine"]:
        waiting.append({"key": "data", "count": review["rejected_mine"], "label": "of your values were sent back"})
    if collect.get("overdue_mine"):
        waiting.append({"key": "tasks", "count": collect["overdue_mine"], "label": "of your data tasks are overdue"})
    if review["quality_errors"]:
        waiting.append({"key": "checks", "count": review["quality_errors"], "label": "data errors to fix"})
    return {"fy": fy, "role": role, "steps": steps, "next": nxt, "waiting": waiting,
            "evidence_pct": review["evidence_pct"]}


def _step(key: str, title: str, detail: str, action: str) -> dict:
    return {"key": key, "title": title, "detail": detail, "action": action}


def _next(role, fy, setup, collect, review, report) -> dict:
    admin = role == "admin"
    if role in ("auditor", "viewer"):
        if report["ready_to_report"]:
            return _step("reports", f"The {fy} report is ready to read", "Open the reports and their evidence.",
                         "Open reports")
        return _step("dashboard", "See the latest numbers", "The team is still collecting and approving data.",
                     "Open dashboard")
    if admin and not setup["profile_done"]:
        return _step("setup", "Finish setting up your company",
                     "Country, currency, reporting year, base year and which modules you use. Takes 2 minutes.",
                     "Finish setup")
    if admin and setup["sites"] == 0:
        return _step("sites", "Add your sites", "Plants, offices and warehouses. Data and risks are tracked per site.",
                     "Add sites")
    if review["rejected_mine"]:
        return _step("data", f"{review['rejected_mine']} of your values were sent back",
                     "Read the approver's comment, correct them and send them again.", "Fix values")
    if role in ("approver", "admin") and review["submitted"]:
        return _step("approvals", f"{review['submitted']} values are waiting for approval",
                     "Check each value and its evidence, then approve or send back.", "Review now")
    if collect.get("overdue_mine"):
        return _step("tasks", f"{collect['overdue_mine']} of your data tasks are overdue",
                     "Months or yearly values you own that are past their due date.", "Open my tasks")
    if collect["required_missing"]:
        names = ", ".join(collect["required_missing"][:3])
        more = len(collect["required_missing"]) - 3
        return _step("data", f"{len(collect['required_missing'])} required values are missing for {fy}",
                     names + (f" and {more} more" if more > 0 else "") + ". Type them, upload a bill or import Excel.",
                     "Enter data")
    if collect["drafts_mine"]:
        return _step("data", f"Send your {collect['drafts_mine']} draft values for approval",
                     "Drafts are not used in approved reports until a second person approves them.", "Send for approval")
    if review["quality_errors"]:
        return _step("checks", f"Fix {review['quality_errors']} data errors",
                     "Some numbers are impossible or inconsistent. Reports are blocked until they are fixed.",
                     "See errors")
    if admin and (review["evidence_pct"] or 0) < 100 and collect["filled"]:
        return _step("evidence", "Attach bills to values without evidence",
                     f"{review['evidence_pct'] or 0}% of values are backed by a document. "
                     "Assessors ask for this first.", "Open evidence")
    if report["ready_to_report"]:
        return _step("reports", f"Download your {fy} reports", "BRSR, GRI and TCFD drafts use your approved numbers.",
                     "Open reports")
    return _step("dashboard", "All caught up", "Nothing needs you right now.", "Open dashboard")
