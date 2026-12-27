"""Download daily rates from the Frankfurter API (European Central Bank data)."""

import json
import urllib.request
from datetime import date
from decimal import Decimal
from http.client import HTTPException

API_URL = "https://api.frankfurter.dev/v1"


class DownloadError(Exception):
    """The rates could not be downloaded or the answer could not be understood."""


def fetch_rates(base: str, quote: str, start: date) -> dict[date, Decimal]:
    """Return {day: rate} from the start day up to the newest published day."""
    url = f"{API_URL}/{start.isoformat()}..?base={base}&symbols={quote}"
    request = urllib.request.Request(url, headers={"User-Agent": "rate-archive"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            # parse_float=Decimal: the numbers never become binary floats.
            data = json.load(response, parse_float=Decimal)
        rates = {
            date.fromisoformat(day): Decimal(values[quote])
            for day, values in data["rates"].items()
        }
    # OSError covers network and HTTP errors; the others mean a broken answer.
    except (OSError, HTTPException, ValueError, KeyError, TypeError,
            AttributeError, ArithmeticError) as error:
        raise DownloadError(f"Could not download {base}/{quote}: {error}") from error
    # A stored day is never downloaded again, so a bad value must not get in.
    for day, rate in rates.items():
        # is_finite() comes first: comparing NaN with 0 raises an error.
        if not rate.is_finite() or rate <= 0:
            raise DownloadError(f"Invalid {base}/{quote} rate on {day}: {rate}")
    return rates
