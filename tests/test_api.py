from contextlib import closing
from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from rate_archive import database
from rate_archive.api import create_app


@pytest.fixture
def db_path(tmp_path):
    db_path = tmp_path / "test.db"
    days = [("2020-01-02", "5.959"), ("2020-01-03", "5.9678"), ("2026-12-24", "51.604")]
    with closing(database.connect(db_path)) as connection:
        database.save_rates(connection, [
            ("USD", "TRY", date.fromisoformat(day), Decimal(rate)) for day, rate in days
        ])
    return db_path


@pytest.fixture
def client(db_path, tmp_path):
    # A folder that does not exist, so a real web/dist cannot affect the tests.
    return TestClient(create_app(db_path, web_dir=tmp_path / "no-web"))


@pytest.fixture
def web_client(db_path, tmp_path):
    web_dir = tmp_path / "dist"
    web_dir.mkdir()
    (web_dir / "index.html").write_text("<h1>Test page</h1>", encoding="utf-8")
    (web_dir / "app.js").write_text("console.log(1)", encoding="utf-8")
    return TestClient(create_app(db_path, web_dir=web_dir))


def ask(client, amount="1000", base="USD", day="2020-01-02"):
    return client.get("/api/what-if",
                      params={"amount": amount, "from": base, "to": "TRY", "date": day})


def test_currencies(client):
    assert client.get("/api/currencies").json() == [
        {"code": "USD", "name": "ABD doları"},
        {"code": "EUR", "name": "euro"},
        {"code": "GBP", "name": "İngiliz sterlini"},
    ]


def test_what_if_check_value(client):
    assert ask(client).json() == {
        "amount": 1000, "base": "USD", "quote": "TRY",
        "requested_date": "2020-01-02", "rate_date": "2020-01-02",
        "rate_then": 5.959, "value_then": 5959.0,
        "latest_date": "2026-12-24", "rate_now": 51.604,
        "value_now": 51604.0, "change_percent": 766.0,
    }


def test_saturday_uses_the_friday_rate(client):
    body = ask(client, day="2020-01-04").json()
    assert (body["requested_date"], body["rate_date"]) == ("2020-01-04", "2020-01-03")


@pytest.mark.parametrize("changes, status, code", [
    ({"day": "yesterday"}, 422, "invalid_request"),
    ({"amount": "0"}, 400, "invalid_amount"),
    ({"amount": "NaN"}, 400, "invalid_amount"),
    ({"amount": "abc"}, 400, "invalid_amount"),
    ({"amount": "1000000000000.01"}, 400, "invalid_amount"),
    ({"base": "XYZ"}, 400, "unknown_currency"),
    ({"base": "EUR"}, 503, "no_data"),  # supported, but nothing stored
])
def test_what_if_errors(client, changes, status, code):
    response = ask(client, **changes)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert response.json()["error"]["message"]
    assert "usable_date" not in response.json()["error"]


@pytest.mark.parametrize("day, code, usable_date", [
    ("2020-01-01", "before_archive", "2020-01-02"),
    ("1990-01-01", "before_archive", "2020-01-02"),
    ((date.today() + timedelta(days=1)).isoformat(), "after_archive", "2026-12-24"),
])
def test_date_outside_the_archive(client, day, code, usable_date):
    response = ask(client, day=day)
    error = response.json()["error"]
    assert response.status_code == 400
    assert (error["code"], error["usable_date"]) == (code, usable_date)
    assert error["message"]


def test_first_stored_day_is_accepted(client):
    assert ask(client, day="2020-01-02").status_code == 200


def test_today_uses_the_newest_rate(client):
    response = ask(client, day=date.today().isoformat())
    assert response.status_code == 200
    assert response.json()["rate_date"] <= response.json()["latest_date"]


@pytest.mark.parametrize("day", ["1990-01-01", "2020-01-02", "2999-01-01"])
def test_empty_database_is_no_data_for_any_date(tmp_path, day):
    client = TestClient(create_app(tmp_path / "empty.db", web_dir=tmp_path / "no-web"))
    response = ask(client, day=day)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "no_data"
    assert "usable_date" not in response.json()["error"]


def test_web_folder_is_served(web_client):
    page = web_client.get("/")
    assert (page.status_code, page.text) == (200, "<h1>Test page</h1>")
    script = web_client.get("/app.js")
    assert "javascript" in script.headers["content-type"]


def test_api_still_works_next_to_the_web_folder(web_client):
    assert web_client.get("/api/currencies").status_code == 200
    assert ask(web_client).status_code == 200


@pytest.mark.parametrize("method, url, status", [
    ("GET", "/api/nothing", 404),
    ("GET", "/api/", 404),
    ("POST", "/api/currencies", 405),
    ("GET", "/missing.png", 404),
])
def test_errors_stay_json_next_to_the_web_folder(web_client, method, url, status):
    response = web_client.request(method, url)
    assert response.status_code == status
    assert response.json()["error"]["code"] == "invalid_request"


def test_without_web_folder_there_is_no_page(client):
    response = client.get("/")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "invalid_request"


def test_largest_amount_is_accepted(client):
    assert ask(client, amount="1000000000000").status_code == 200


def test_rates_range(client):
    url = "/api/rates?base=USD&quote=TRY&start=2020-01-02&end=2020-01-03"
    assert client.get(url).json() == {"base": "USD", "quote": "TRY", "points": [
        {"date": "2020-01-02", "rate": 5.959}, {"date": "2020-01-03", "rate": 5.9678},
    ]}


def test_empty_range_is_not_an_error(client):
    response = client.get("/api/rates?base=USD&quote=TRY&start=2020-01-04&end=2020-01-05")
    assert (response.status_code, response.json()["points"]) == (200, [])


@pytest.mark.parametrize("url, status, code", [
    ("/api/rates?base=USD&quote=TRY&start=2020-01-05&end=2020-01-04", 400, "invalid_range"),
    ("/api/rates?base=TRY&quote=USD&start=2020-01-02&end=2020-01-03", 400, "unknown_currency"),
    ("/api/rates?base=USD&quote=TRY", 422, "invalid_request"),
    ("/api/nothing", 404, "invalid_request"),
])
def test_other_errors(client, url, status, code):
    response = client.get(url)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
