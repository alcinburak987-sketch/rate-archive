"""SQLite schema and queries. All SQL of the project is in this file."""

import sqlite3
from datetime import date
from decimal import Decimal
from pathlib import Path

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "rates.db"

# A rate is stored as TEXT, exactly as it was downloaded (for example '5.959').
# A REAL column is a binary float, which cannot hold most decimal fractions
# exactly. The text goes straight back into Python's Decimal without any loss.
# Dates are TEXT in YYYY-MM-DD form, so alphabetical order is also time order.
SCHEMA = """
CREATE TABLE IF NOT EXISTS rates (
    base  TEXT NOT NULL,
    quote TEXT NOT NULL,
    date  TEXT NOT NULL,
    rate  TEXT NOT NULL,
    PRIMARY KEY (base, quote, date)
)
"""


def connect(db_path: Path) -> sqlite3.Connection:
    """Open the database and create the table if it is missing."""
    connection = sqlite3.connect(db_path)
    connection.execute(SCHEMA)
    return connection


def save_rates(
    connection: sqlite3.Connection, rows: list[tuple[str, str, date, Decimal]]
) -> None:
    """Insert (base, quote, date, rate) rows in one transaction."""
    # "with connection" commits at the end, or rolls everything back on error.
    with connection:
        connection.executemany(
            """
            INSERT INTO rates (base, quote, date, rate) VALUES (?, ?, ?, ?)
            ON CONFLICT (base, quote, date) DO UPDATE SET rate = excluded.rate
            """,
            [(base, quote, day.isoformat(), str(rate)) for base, quote, day, rate in rows],
        )


def first_date(connection: sqlite3.Connection, base: str, quote: str) -> date | None:
    """Return the oldest stored day of a pair, or None if nothing is stored."""
    (oldest,) = connection.execute(
        "SELECT MIN(date) FROM rates WHERE base = ? AND quote = ?", (base, quote)
    ).fetchone()
    return date.fromisoformat(oldest) if oldest else None


def last_date(connection: sqlite3.Connection, base: str, quote: str) -> date | None:
    """Return the newest stored day of a pair, or None if nothing is stored."""
    (newest,) = connection.execute(
        "SELECT MAX(date) FROM rates WHERE base = ? AND quote = ?", (base, quote)
    ).fetchone()
    return date.fromisoformat(newest) if newest else None


def rate_on_or_before(
    connection: sqlite3.Connection, base: str, quote: str, day: date
) -> tuple[date, Decimal] | None:
    """Return the last stored rate on or before a day (weekends have no rate)."""
    row = connection.execute(
        """
        SELECT date, rate FROM rates
        WHERE base = ? AND quote = ? AND date <= ?
        ORDER BY date DESC
        LIMIT 1
        """,
        (base, quote, day.isoformat()),
    ).fetchone()
    return (date.fromisoformat(row[0]), Decimal(row[1])) if row else None


def rates_between(
    connection: sqlite3.Connection, base: str, quote: str, start: date, end: date
) -> list[tuple[date, Decimal]]:
    """Return the stored rates from start to end, both included, oldest first."""
    rows = connection.execute(
        """
        SELECT date, rate FROM rates
        WHERE base = ? AND quote = ? AND date BETWEEN ? AND ?
        ORDER BY date
        """,
        (base, quote, start.isoformat(), end.isoformat()),
    ).fetchall()
    return [(date.fromisoformat(day), Decimal(rate)) for day, rate in rows]
