"""HTTP API. Run with: python -m uvicorn rate_archive.api:app"""

from contextlib import closing
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from rate_archive import database
from rate_archive.update import BASES, QUOTE
from rate_archive.what_if import what_if

CURRENCY_NAMES = {"USD": "ABD doları", "EUR": "euro", "GBP": "İngiliz sterlini"}
MAX_AMOUNT = Decimal("1000000000000")
# The built web interface. It exists only after it has been built.
DEFAULT_WEB_DIR = Path(__file__).resolve().parent.parent / "web" / "dist"


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str,
                 usable_date: date | None = None):
        self.status = status
        self.code = code
        self.message = message
        self.usable_date = usable_date


def error_response(status: int, code: str, message: str,
                   usable_date: date | None = None) -> JSONResponse:
    error = {"code": code, "message": message}
    # Only date errors have it: a date the client can ask for instead.
    if usable_date:
        error["usable_date"] = usable_date.isoformat()
    return JSONResponse({"error": error}, status_code=status)


def check_pair(base: str, quote: str) -> None:
    if base not in BASES or quote != QUOTE:
        raise ApiError(400, "unknown_currency",
                       f"Supported pairs are {', '.join(BASES)} against {QUOTE}.")


def parse_amount(text: str) -> Decimal:
    try:
        amount = Decimal(text)
    except InvalidOperation:
        amount = None
    # is_finite() rejects "NaN" and "Infinity", which Decimal accepts.
    if amount is None or not amount.is_finite() or not 0 < amount <= MAX_AMOUNT:
        raise ApiError(400, "invalid_amount",
                       f"Amount must be above 0 and at most {MAX_AMOUNT}.")
    return amount


def no_data() -> ApiError:
    return ApiError(503, "no_data",
                    "No stored rates. Run: python -m rate_archive.update")


def create_app(db_path: Path = database.DEFAULT_DB_PATH,
               web_dir: Path = DEFAULT_WEB_DIR) -> FastAPI:
    """Build the app. Tests pass a temporary database and web folder."""
    app = FastAPI(title="Rate Archive")

    @app.exception_handler(ApiError)
    def handle_api_error(request: Request, error: ApiError):
        return error_response(error.status, error.code, error.message,
                              error.usable_date)

    @app.exception_handler(RequestValidationError)
    def handle_validation_error(request: Request, error: RequestValidationError):
        problems = "; ".join(f"{e['loc'][-1]}: {e['msg']}" for e in error.errors())
        return error_response(422, "invalid_request", problems)

    # Unknown address or wrong method: same error shape as everything else.
    @app.exception_handler(HTTPException)
    def handle_http_error(request: Request, error: HTTPException):
        return error_response(error.status_code, "invalid_request", str(error.detail))

    @app.get("/api/currencies")
    def currencies():
        return [{"code": code, "name": CURRENCY_NAMES[code]} for code in BASES]

    @app.get("/api/rates")
    def rates(base: str, quote: str, start: date, end: date):
        check_pair(base, quote)
        if start > end:
            raise ApiError(400, "invalid_range", "start must not be after end.")
        with closing(database.connect(db_path)) as connection:
            if database.last_date(connection, base, quote) is None:
                raise no_data()
            points = database.rates_between(connection, base, quote, start, end)
        return {
            "base": base,
            "quote": quote,
            "points": [{"date": day, "rate": float(rate)} for day, rate in points],
        }

    @app.get("/api/what-if")
    def what_if_endpoint(
        amount: str,
        # "from" is a Python keyword, so it needs an alias.
        base: Annotated[str, Query(alias="from")],
        quote: Annotated[str, Query(alias="to")],
        requested: Annotated[date, Query(alias="date")],
    ):
        check_pair(base, quote)
        number = parse_amount(amount)
        with closing(database.connect(db_path)) as connection:
            first = database.first_date(connection, base, quote)
            if first is None:
                raise no_data()
            if requested < first:
                raise ApiError(400, "before_archive",
                               f"History starts on {first}.", first)
            if requested > date.today():
                raise ApiError(400, "after_archive", "The date is in the future.",
                               database.last_date(connection, base, quote))
            rate_date, rate_then = database.rate_on_or_before(
                connection, base, quote, requested)
            latest_date, rate_now = database.rate_on_or_before(
                connection, base, quote, date.max)
        result = what_if(number, rate_then, rate_now)
        # The math is done in Decimal; float is only for the JSON output.
        return {
            "amount": float(number),
            "base": base,
            "quote": quote,
            "requested_date": requested,
            "rate_date": rate_date,
            "rate_then": float(rate_then),
            "value_then": float(result["value_then"]),
            "latest_date": latest_date,
            "rate_now": float(rate_now),
            "value_now": float(result["value_now"]),
            "change_percent": float(result["change_percent"]),
        }

    # Mounted last: routes are tried in order, so the /api routes win over "/".
    # html=True answers "/" with index.html.
    if web_dir.is_dir():
        app.mount("/", StaticFiles(directory=web_dir, html=True))

    return app


app = create_app()
