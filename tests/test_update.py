"""The download is faked: no test uses the internet."""

from contextlib import closing
from datetime import date
from decimal import Decimal

from rate_archive import database
from rate_archive.frankfurter import DownloadError
from rate_archive.update import FIRST_DATE, main, update

DAYS = {date(2020, 1, 2): Decimal("5.959"), date(2020, 1, 3): Decimal("5.9678")}


def stored_rows(db_path):
    with closing(database.connect(db_path)) as connection:
        return connection.execute("SELECT * FROM rates ORDER BY base, date").fetchall()


def test_second_update_adds_nothing(tmp_path):
    starts = []

    def fake_fetch(base, quote, start):
        starts.append(start)
        return DAYS  # also returns old days, like the API can on a weekend

    db_path = tmp_path / "test.db"
    assert update(db_path, fake_fetch) == 6  # 2 days x 3 currencies
    assert update(db_path, fake_fetch) == 0
    assert len(stored_rows(db_path)) == 6
    assert starts == [FIRST_DATE] * 3 + [date(2020, 1, 4)] * 3


def test_saving_the_same_day_again_updates_it(tmp_path):
    db_path = tmp_path / "test.db"
    with closing(database.connect(db_path)) as connection:
        for rate in ("1.5", "1.6"):
            database.save_rates(connection, [("USD", "TRY", date(2020, 1, 2), Decimal(rate))])
    assert stored_rows(db_path) == [("USD", "TRY", "2020-01-02", "1.6")]


def test_failed_download_changes_nothing(tmp_path, capsys):
    db_path = tmp_path / "test.db"

    def fails_on_last_currency(base, quote, start):
        if base == "GBP":
            raise DownloadError("Could not download GBP/TRY: offline")
        return DAYS

    assert main(db_path, fails_on_last_currency) == 1
    assert stored_rows(db_path) == []
    assert "not changed" in capsys.readouterr().err
