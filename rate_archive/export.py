"""Command: python -m rate_archive.export FOLDER

Writes the stored rates as JSON files. The live site has no server, so the
browser reads these files instead of asking the API.
"""

import json
import re
import sys
from contextlib import closing
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

from rate_archive import database
from rate_archive.update import BASES, CURRENCY_NAMES, FIRST_DATE, QUOTE

# Holidays such as Easter leave a few days without a rate, never this many.
MAX_AGE = timedelta(days=10)
# The only form web/src/whatIf.js reads: no exponent, at most six decimals.
PLAIN_RATE = re.compile(r"\d+(\.\d{1,6})?")


def check(base: str, rates: list[tuple[date, Decimal]], today: date) -> None:
    """Raise ValueError for a history that must not replace a good live site."""
    if not rates:
        raise ValueError(f"No stored rates for {base}/{QUOTE}.")
    first, last = rates[0][0], rates[-1][0]
    if first != FIRST_DATE or today - last > MAX_AGE:
        raise ValueError(f"Incomplete {base}/{QUOTE} history: {first} to {last}.")
    for day, rate in rates:
        if not PLAIN_RATE.fullmatch(str(rate)):
            raise ValueError(f"Unreadable {base}/{QUOTE} rate on {day}: {rate}.")


def export(db_path: Path, folder: Path, today: date) -> None:
    """Write currencies.json and one file of rates per currency."""
    files = {
        "currencies.json": [{"code": code, "name": CURRENCY_NAMES[code]} for code in BASES],
    }
    with closing(database.connect(db_path)) as connection:
        for base in BASES:
            rates = database.rates_between(connection, base, QUOTE, date.min, date.max)
            check(base, rates, today)
            # The rate stays text, as in the database, so no digit is lost.
            files[f"{base}.json"] = [[day.isoformat(), str(rate)] for day, rate in rates]
    # Written only after every currency passed the check, so a site is never half full.
    folder.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
        (folder / name).write_text(text, encoding="utf-8")


def main(arguments: list[str], db_path: Path = database.DEFAULT_DB_PATH,
         today: date | None = None) -> int:
    if len(arguments) != 1:
        print("Usage: python -m rate_archive.export FOLDER", file=sys.stderr)
        return 2
    try:
        export(db_path, Path(arguments[0]), today or date.today())
    except ValueError as error:
        print(f"{error} Run: python -m rate_archive.update", file=sys.stderr)
        return 1
    print(f"Wrote the rates to {arguments[0]}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
