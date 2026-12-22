"""AI agents: copilot, data extraction, disclosure drafting, claim checker.

Every agent:
- is grounded ONLY in the company's own computed data (passed as JSON context),
- returns suggestions that a person approves (AI never writes approved data),
- works offline with rule-based logic when ANTHROPIC_API_KEY is not set, so the
  product runs end to end without an API key and tests are deterministic.
"""
import json
import re

from app import config
from app.reference import metrics

SYSTEM = (
    "You are ESG Compass, an ESG analyst for Indian companies (BRSR, BRSR Core, GRI, TCFD / IFRS S2). "
    "Use ONLY the JSON data provided. If a number is not in the data, say it is not available. "
    "Never invent figures, targets or achievements. Be concise and practical. Amounts are in INR."
)


def ai_enabled() -> bool:
    return bool(config.ANTHROPIC_API_KEY)


def _claude(prompt: str, max_tokens: int = 1200) -> str:
    import anthropic  # imported lazily so offline mode needs no key

    client = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY)
    msg = client.messages.create(
        model=config.ANTHROPIC_MODEL,
        max_tokens=max_tokens,
        system=SYSTEM,
        messages=[{"role": "user", "content": prompt}],
    )
    return "".join(block.text for block in msg.content if getattr(block, "type", "") == "text").strip()


TRANSCRIBE_SYSTEM = (
    "You transcribe documents (utility bills, fuel invoices, registers) into plain text, like OCR. "
    "Copy the text exactly as printed, including every number, unit, date and label, in reading order. "
    "Keep tables as rows with ' | ' between cells. Mark anything you cannot read as [unreadable]. "
    "Do not summarise, calculate, convert units, correct or add anything."
)


def transcribe(raw: bytes, media_type: str) -> str:
    """Read a scanned PDF or a photo into text with Claude (idea from getomni-ai/zerox: OCR to text).

    The transcription is stored as the document's text; extraction then runs on that text and every
    extracted value is checked against it (services/grounding.py).
    """
    import base64

    import anthropic

    data = base64.standard_b64encode(raw).decode("ascii")
    kind = "document" if media_type == "application/pdf" else "image"
    client = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY)
    msg = client.messages.create(
        model=config.ANTHROPIC_MODEL,
        max_tokens=16000,
        system=TRANSCRIBE_SYSTEM,
        messages=[{"role": "user", "content": [
            {"type": kind, "source": {"type": "base64", "media_type": media_type, "data": data}},
            {"type": "text", "text": "Transcribe this document."},
        ]}],
    )
    if msg.stop_reason == "refusal":
        raise ValueError("The AI declined to read this file. Enter the values by hand.")
    return "".join(b.text for b in msg.content if getattr(b, "type", "") == "text").strip()


def _json_from(text: str):
    match = re.search(r"\{.*\}|\[.*\]", text, re.S)
    if not match:
        raise ValueError("AI response contained no JSON")
    return json.loads(match.group(0))


# ---------------------------------------------------------------- 1. Copilot (analytics agent)
def copilot(question: str, context: dict) -> dict:
    if ai_enabled():
        prompt = f"Company data (JSON):\n{json.dumps(context, default=str)[:60000]}\n\nQuestion: {question}"
        return {"mode": "claude", "answer": _claude(prompt)}
    return {"mode": "offline", "answer": _offline_copilot(question.lower(), context)}


def _offline_copilot(q: str, ctx: dict) -> str:
    em, sc, qa = ctx["emissions"], ctx["score"], ctx["quality"]
    if not ctx["values"]:
        return f"No data has been entered for {ctx['fy']} yet. Enter it on the Data entry screen."
    if any(w in q for w in ("scope", "emission", "carbon", "ghg")):
        if em["missing_factors"]:
            return ("Emissions are incomplete. Enter emission factors in Settings for: "
                    + ", ".join(m["label"] for m in em["missing_factors"]) + ".")
        return (f"Scope 1 is {em['scope1_tco2e']:,} tCO2e and Scope 2 (market-based) is {em['scope2_market_tco2e']:,} tCO2e, "
                f"total {em['total_tco2e']:,} tCO2e. Intensity is {em['intensity_t_per_inr_crore']} tCO2e per INR crore.")
    if not sc["configured"]:
        return sc["message"]
    if any(w in q for w in ("improve", "gap", "action", "increase")):
        lines = [f"{i + 1}. {g['label']}: {g['action']} (+{g['potential_points']} points)" for i, g in enumerate(sc["top_gaps"])]
        return "Top actions to raise the score:\n" + "\n".join(lines)
    if any(w in q for w in ("missing", "complete", "ready", "error")):
        return (f"Data completeness is {qa['completeness_pct']}% with {qa['errors']} errors and {qa['warnings']} warnings. "
                f"Ready to report: {'yes' if qa['ready_to_report'] else 'no'}.")
    return (f"ESG score is {sc['overall']} ({sc['band']}). Pillars: E {sc['pillars']['E']}, S {sc['pillars']['S']}, "
            f"G {sc['pillars']['G']}. Ask about emissions, gaps or data readiness. "
            "(Offline mode: set ANTHROPIC_API_KEY for full answers.)")


# ---------------------------------------------------------------- 2. Data extraction agent
def extract(document_text: str) -> dict:
    catalogue = metrics()
    if ai_enabled():
        allowed = {c: {"label": m["label"], "unit": m["unit"]} for c, m in catalogue.items()}
        prompt = (
            "Extract ESG activity data from this document. Allowed metrics (code -> label, unit):\n"
            f"{json.dumps(allowed)}\n\nReturn JSON only: {{\"items\": [{{\"metric_code\": str, \"value\": number, "
            "\"unit\": str, \"confidence\": 0-1, \"evidence\": str}}]}}. \"evidence\" must be copied character "
            "for character from the document: the shortest line or phrase that contains the number you used, never "
            "reworded - it is checked against the document. Convert units to the allowed unit (e.g. MWh -> kWh x1000) "
            "but keep the original number in the evidence. Skip anything you are not sure about.\n\nDOCUMENT:\n"
            f"{document_text[:150000]}"
        )
        items = _json_from(_claude(prompt, 4000)).get("items", [])
        items = [i for i in items if i.get("metric_code") in catalogue]
        return {"mode": "claude", "items": items}
    return {"mode": "offline", "items": _offline_extract(document_text)}


_PATTERNS = [
    ("E_ELEC_GRID_KWH", r"(?:units?\s+consumed|electricity|energy\s+consumed)[^\d\n]{0,40}([\d,]+(?:\.\d+)?)[ \t]*(kwh|mwh|units?)", "kWh"),
    ("E_DIESEL_L", r"(?:diesel|hsd)[^\d\n]{0,40}([\d,]+(?:\.\d+)?)[ \t]*(kl|litres?|liters?|l\b)", "litre"),
    ("E_PETROL_L", r"petrol[^\d\n]{0,40}([\d,]+(?:\.\d+)?)[ \t]*(kl|litres?|liters?|l\b)", "litre"),
    ("E_WATER_WITHDRAWAL_KL", r"water[^\d\n]{0,40}([\d,]+(?:\.\d+)?)[ \t]*(kl|m3|cubic\s*met(?:re|er)s?)", "kL"),
    ("E_WASTE_GEN_T", r"waste[^\d\n]{0,40}([\d,]+(?:\.\d+)?)[ \t]*(tonnes?|tons?|mt|kg)", "tonne"),
]


def _offline_extract(text: str) -> list[dict]:
    out = []
    lower = text.lower()
    for code, pattern, unit in _PATTERNS:
        m = re.search(pattern, lower)
        if not m:
            continue
        value = float(m.group(1).replace(",", ""))
        found_unit = m.group(2)
        if found_unit == "mwh" or (found_unit == "kl" and unit == "litre"):
            value *= 1000
        if found_unit == "kg" and unit == "tonne":
            value /= 1000
        out.append({"metric_code": code, "value": value, "unit": unit, "confidence": 0.7,
                    "evidence": text[max(m.start() - 10, 0):m.end() + 10].strip()})
    return out


# ---------------------------------------------------------------- 3. Disclosure drafting agent
SECTIONS = {
    "brsr_section_b": "BRSR Section B (management and process disclosures): policies, governance and oversight",
    "tcfd_governance": "TCFD / IFRS S2 Governance: board and management oversight of climate risk",
    "tcfd_strategy": "TCFD / IFRS S2 Strategy: climate risks, opportunities and scenario analysis results",
    "tcfd_risk_management": "TCFD / IFRS S2 Risk management: how climate risks are identified and managed",
    "sustainability_summary": "One-page sustainability performance summary for the annual report",
}


def draft(section: str, context: dict, tone: str = "formal") -> dict:
    if section not in SECTIONS:
        raise ValueError(f"Unknown section. Choose one of: {', '.join(SECTIONS)}")
    if ai_enabled():
        prompt = (f"Write a {tone} draft for: {SECTIONS[section]}.\nUse only this data:\n"
                  f"{json.dumps(context, default=str)[:60000]}\n\nWhere information is missing, insert "
                  "[TO CONFIRM: what is needed]. 250-400 words. Plain text, short paragraphs.")
        return {"mode": "claude", "section": section, "text": _claude(prompt, 1500)}
    em, sc = context["emissions"], context["score"]
    text = (
        f"[Offline template - set ANTHROPIC_API_KEY for an AI-written draft]\n\n"
        f"{SECTIONS[section]}.\n\n"
        f"In {context['fy']}, {context['company']} reported Scope 1 emissions of {em['scope1_tco2e']:,} tCO2e and "
        f"Scope 2 (market-based) emissions of {em['scope2_market_tco2e']:,} tCO2e. Renewable electricity made up "
        f"{em['renewable_share_pct']}% of electricity use."
        + (f" The company's ESG Compass score is {sc['overall']} ({sc['band']})." if sc.get("overall") is not None else "")
        + "\n\n[TO CONFIRM: board oversight process, responsible committee, and frequency of review.]"
    )
    return {"mode": "offline", "section": section, "text": text}


# ---------------------------------------------------------------- 4. Claim checker (greenwashing guard)
def check_claim(claim: str, context: dict) -> dict:
    if ai_enabled():
        prompt = (f"Check this public sustainability claim against the data.\nClaim: \"{claim}\"\nData:\n"
                  f"{json.dumps(context, default=str)[:60000]}\n\nReturn JSON only: {{\"verdict\": \"supported\"|"
                  "\"partly_supported\"|\"not_supported\"|\"cannot_verify\", \"reason\": str, \"safer_wording\": str}}")
        result = _json_from(_claude(prompt, 800))
        return {"mode": "claude", **result}
    return {"mode": "offline", **_offline_claim(claim.lower(), context)}


def _offline_claim(claim: str, ctx: dict) -> dict:
    em = ctx["emissions"]
    pct = re.search(r"(\d+(?:\.\d+)?)\s*%", claim)
    if "renewable" in claim and pct:
        claimed, actual = float(pct.group(1)), em["renewable_share_pct"] or 0
        ok = actual >= claimed
        return {"verdict": "supported" if ok else "not_supported",
                "reason": f"Data shows {actual}% renewable electricity; claim says {claimed}%.",
                "safer_wording": f"{actual:.0f}% of our electricity came from renewable sources in {ctx['fy']}."}
    if any(w in claim for w in ("net zero", "carbon neutral", "climate neutral")):
        return {"verdict": "cannot_verify",
                "reason": "Net-zero or neutrality claims need a verified inventory, a target pathway and offset evidence.",
                "safer_wording": "We have set a target to reduce Scope 1 and 2 emissions and report progress annually."}
    if any(w in claim for w in ("reduc", "cut", "lower")) and pct and ctx.get("previous_emissions"):
        prev, now = ctx["previous_emissions"]["total_tco2e"], em["total_tco2e"]
        actual = (prev - now) / prev * 100 if prev else 0
        ok = actual >= float(pct.group(1))
        return {"verdict": "supported" if ok else "not_supported",
                "reason": f"Scope 1+2 changed {actual:.1f}% vs last year ({prev:,} -> {now:,} tCO2e).",
                "safer_wording": f"Scope 1 and 2 emissions fell {actual:.1f}% compared with the previous year."}
    return {"verdict": "cannot_verify", "reason": "No matching data found for this claim in offline mode.",
            "safer_wording": "Use specific, measured figures with the reporting year and scope."}
