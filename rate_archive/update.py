"""Command: python -m rate_archive.update"""

import sys
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

from rate_archive import database, frankfurter

CURRENCY_NAMES = {"USD": "ABD doları", "EUR": "euro", "GBP": "İngiliz sterlini"}
BASES = tuple(CURRENCY_NAMES)
QUOTE = "TRY"
# The lira lost six zeros on 1 January 2005, so older rates are not comparable.
FIRST_DATE = date(2005, 1, 3)


def update(db_path: Path, fetch=frankfurter.fetch_rates) -> int:
    """Download the missing days of every pair and return how many were added."""
    with closing(database.connect(db_path)) as connection:
        rows = []
        for base in BASES:
            newest = database.last_date(connection, base, QUOTE)
            start = newest + timedelta(days=1) if newest else FIRST_DATE
            if start > date.today():
                continue
            for day, rate in fetch(base, QUOTE, start).items():
                # For a weekend start the API also sends the day before it.
                if day >= start:
                    rows.append((base, QUOTE, day, rate))
        # Saved only after every download worked, so a failure changes nothing.
        database.save_rates(connection, rows)
    return len(rows)


def main(db_path: Path = database.DEFAULT_DB_PATH, fetch=frankfurter.fetch_rates) -> int:
    try:
        added = update(db_path, fetch)
    except frankfurter.DownloadError as error:
        print(f"{error}\nThe database was not changed.", file=sys.stderr)
        return 1
    print(f"Added {added} rates.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
