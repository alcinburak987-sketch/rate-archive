"""urlopen is replaced, so these tests do not use the internet."""

import io
from contextlib import closing
from datetime import date
from decimal import Decimal
from urllib.error import URLError

import pytest

from rate_archive import database, frankfurter
from rate_archive.update import main


def answer_with(monkeypatch, body):
    monkeypatch.setattr("urllib.request.urlopen", lambda *args, **kwargs: io.BytesIO(body))


def test_keeps_every_digit(monkeypatch):
    answer_with(monkeypatch, b'{"rates": {"2020-01-02": {"TRY": 5.12345678901234567}}}')
    rates = frankfurter.fetch_rates("USD", "TRY", date(2020, 1, 1))
    assert rates == {date(2020, 1, 2): Decimal("5.12345678901234567")}


@pytest.mark.parametrize("body", [b"<html>", b"{}", b"[]", b'{"rates": {"2020-01-02": {}}}'])
def test_broken_answer(monkeypatch, body):
    answer_with(monkeypatch, body)
    with pytest.raises(frankfurter.DownloadError):
        frankfurter.fetch_rates("USD", "TRY", date(2020, 1, 1))


@pytest.mark.parametrize("value", ["0", "NaN", "-5"])
def test_bad_rate_is_rejected(monkeypatch, value):
    answer_with(monkeypatch, f'{{"rates": {{"2020-01-02": {{"TRY": {value}}}}}}}'.encode())
    with pytest.raises(frankfurter.DownloadError, match=f"2020-01-02: {value}"):
        frankfurter.fetch_rates("USD", "TRY", date(2020, 1, 1))


@pytest.mark.parametrize("value", ["0", "NaN", "-5"])
def test_bad_rate_leaves_the_database_unchanged(monkeypatch, tmp_path, value):
    def urlopen(request, **kwargs):
        # USD is fine and the later currencies are not: USD must not be saved.
        rate = "6.5" if "base=USD" in request.full_url else value
        body = f'{{"rates": {{"2020-01-03": {{"TRY": {rate}}}}}}}'
        return io.BytesIO(body.encode())

    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    db_path = tmp_path / "test.db"
    with closing(database.connect(db_path)) as connection:
        database.save_rates(connection, [("USD", "TRY", date(2020, 1, 2), Decimal("5.959"))])

    assert main(db_path) == 1
    with closing(database.connect(db_path)) as connection:
        rows = connection.execute("SELECT * FROM rates").fetchall()
    assert rows == [("USD", "TRY", "2020-01-02", "5.959")]


def test_no_network(monkeypatch):
    def offline(*args, **kwargs):
        raise URLError("offline")

    monkeypatch.setattr("urllib.request.urlopen", offline)
    with pytest.raises(frankfurter.DownloadError):
        frankfurter.fetch_rates("USD", "TRY", date(2020, 1, 1))
