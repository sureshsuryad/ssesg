"""Grounding check for AI-extracted values - pure function, unit-tested, no AI.

Idea from google/langextract: every extracted value must point to the exact text it came from.
Here the check is deterministic: the quoted evidence must really occur in the document text, and the
number must really occur in that evidence (directly, or after a x1000 unit conversion such as
MWh -> kWh or kL -> litre). Anything that fails is flagged so a person looks at it before saving.
"""
import re

_NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().lower()


def _locate(evidence: str, text: str) -> tuple[int, int] | None:
    """Start and end of `evidence` in `text`, ignoring case and runs of whitespace."""
    ev = _norm(evidence)
    if len(ev) < 3:
        return None
    parts = [re.escape(p) for p in ev.split(" ")]
    m = re.search(r"\s+".join(parts), text, re.I)
    return (m.start(), m.end()) if m else None


def numbers_in(s: str) -> list[float]:
    """Numbers written in the text, including Indian grouping (1,23,456) and decimals."""
    out = []
    for raw in _NUM.findall(s):
        try:
            out.append(float(raw.replace(",", "")))
        except ValueError:
            continue
    return out


def value_in_evidence(value: float, evidence: str) -> bool:
    for n in numbers_in(evidence):
        for candidate in (n, n * 1000, n / 1000):
            if abs(candidate - value) <= max(1e-9, abs(value) * 1e-6):
                return True
    return False


def ground(items: list[dict], text: str) -> list[dict]:
    """Adds start, end, grounded and (when it fails) a warning to each extracted item."""
    out = []
    for item in items:
        evidence = str(item.get("evidence") or "")
        span = _locate(evidence, text) if evidence else None
        has_value = value_in_evidence(float(item.get("value", 0)), evidence) if span else False
        g = {**item, "start": span[0] if span else None, "end": span[1] if span else None,
             "grounded": bool(span and has_value), "warning": None}
        if not span:
            g["warning"] = "The quoted text was not found in the document. Check this value by hand."
        elif not has_value:
            g["warning"] = "The number is not in the quoted text. Check this value by hand."
        if not g["grounded"]:
            g["confidence"] = min(float(item.get("confidence") or 0), 0.3)
        out.append(g)
    return out
