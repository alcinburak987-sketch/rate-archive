"""The "what if I had bought it then?" calculation. No database, no web."""

from decimal import ROUND_HALF_UP, Decimal


def what_if(amount: Decimal, rate_then: Decimal, rate_now: Decimal) -> dict[str, Decimal]:
    """Compare the price of an amount of currency at two rates."""
    cent = Decimal("0.01")
    # Calculated from the rates, not from the rounded values: a tiny amount
    # rounds to 0.00 and could not be divided by.
    change = (rate_now - rate_then) / rate_then * 100
    return {
        "value_then": (amount * rate_then).quantize(cent, ROUND_HALF_UP),
        "value_now": (amount * rate_now).quantize(cent, ROUND_HALF_UP),
        "change_percent": change.quantize(Decimal("0.1"), ROUND_HALF_UP),
    }
