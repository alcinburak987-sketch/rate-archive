import json
from contextlib import closing
from datetime import date
from decimal import Decimal

import pytest

from rate_archive import database
from rate_archive.export import main
from rate_archive.update import BASES

TODAY = date(2020, 1, 6)
GOOD = {"2020-01-03": "5.9678", "2005-01-03": "1.3400"}


def run(tmp_path, histories, today=TODAY):
    """Store {base: {day: rate}}, export it and return (exit code, folder)."""
    with closing(database.connect(tmp_path / "test.db")) as connection:
        database.save_rates(connection, [
            (base, "TRY", date.fromisoformat(day), Decimal(rate))
            for base, days in histories.items() for day, rate in days.items()])
    folder = tmp_path / "site" / "data"
    return main([str(folder)], tmp_path / "test.db", today), folder


def test_writes_one_file_per_currency(tmp_path):
    code, folder = run(tmp_path, {base: GOOD for base in BASES})
    assert code == 0
    assert sorted(file.name for file in folder.iterdir()) == [
        "EUR.json", "GBP.json", "USD.json", "currencies.json"]
    # Oldest first, and the rate keeps every digit.
    assert json.loads((folder / "USD.json").read_text(encoding="utf-8")) == [
        ["2005-01-03", "1.3400"], ["2020-01-03", "5.9678"]]
    names = json.loads((folder / "currencies.json").read_text(encoding="utf-8"))
    assert names[0] == {"code": "USD", "name": "ABD doları"}


# The live site keeps its old files when the export fails.
@pytest.mark.parametrize("bad", [
    pytest.param({}, id="nothing stored"),
    pytest.param({"2020-01-03": "5.9678"}, id="old days missing"),
    pytest.param({"2005-01-03": "1.34", "2019-12-26": "5.9"}, id="new days missing"),
    pytest.param(GOOD | {"2020-01-02": "5.9590001"}, id="too many decimals"),
    pytest.param(GOOD | {"2020-01-02": "5E+1"}, id="exponent"),
])
def test_a_bad_history_writes_nothing(tmp_path, capsys, bad):
    code, folder = run(tmp_path, {"USD": GOOD, "EUR": GOOD, "GBP": bad})
    assert code == 1
    assert not folder.exists()
    assert "GBP" in capsys.readouterr().err


def test_needs_a_folder(tmp_path):
    assert main([], tmp_path / "test.db") == 2
