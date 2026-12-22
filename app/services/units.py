"""Unit conversion by definition only (1 MWh = 1000 kWh, 1 GJ = 1e9 J / 3.6e6 J per kWh, 1 crore = 10^7).

These are exact definitions, not reference data, so they live in code. Fuel heat contents or
densities (litre of diesel -> kWh) are NOT here: those are reference values for Settings.
"""

UNITS: dict[str, dict[str, float]] = {
    "kWh": {"kWh": 1.0, "MWh": 1000.0, "GJ": 1e9 / 3.6e6},
    "litre": {"litre": 1.0, "kL": 1000.0},
    "kL": {"kL": 1.0, "litre": 0.001, "m3": 1.0, "ML": 1000.0},
    "m3": {"m3": 1.0, "kL": 1.0},
    "kg": {"kg": 1.0, "tonne": 1000.0},
    "tonne": {"tonne": 1.0, "kg": 0.001},
    "INR": {"INR": 1.0, "lakh": 1e5, "crore": 1e7},
}


def choices(unit: str) -> list[str]:
    """Units a person may type a value in for a metric stored in `unit` (the metric's own unit first)."""
    return list(UNITS.get(unit, {unit: 1.0}))


def convert(value: float, from_unit: str, to_unit: str) -> float:
    """value in from_unit -> value in to_unit. Raises ValueError for a pair with no definition."""
    if from_unit == to_unit:
        return value
    table = UNITS.get(to_unit, {})
    if from_unit not in table:
        raise ValueError(f"Cannot convert {from_unit} to {to_unit}. Use one of: {', '.join(choices(to_unit))}")
    return value * table[from_unit]
