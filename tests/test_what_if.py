import json
from decimal import Decimal
from pathlib import Path

import pytest

from rate_archive.what_if import what_if

CASES = json.loads((Path(__file__).parent / "what_if_cases.json").read_text(encoding="utf-8"))


def test_check_value():
    result = what_if(Decimal("1000"), Decimal("5.959"), Decimal("51.604"))
    assert result == {
        "value_then": Decimal("5959.00"),
        "value_now": Decimal("51604.00"),
        "change_percent": Decimal("766.0"),
    }


def test_half_a_cent_rounds_up():
    result = what_if(Decimal("1"), Decimal("1.005"), Decimal("1.005"))
    assert result["value_then"] == Decimal("1.01")


def test_tiny_amount_does_not_divide_by_zero():
    result = what_if(Decimal("0.000001"), Decimal("2"), Decimal("1"))
    assert result["value_then"] == 0
    assert result["change_percent"] == Decimal("-50.0")


# web/src/whatIf.js does the same calculation and is tested with the same file.
@pytest.mark.parametrize("case", CASES, ids=lambda case: case["why"])
def test_shared_cases(case):
    result = what_if(Decimal(case["amount"]), Decimal(case["then"]), Decimal(case["now"]))
    assert result == {key: Decimal(case[key]) for key in result}
