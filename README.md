# Rate Archive

What if I had bought 1,000 US dollars on 2 January 2020? This web app gives the answer in lira: the dollars cost 5,959 TL that day and are worth 51,604 TL at the rate of 24 December 2026.

**Live site: https://alcinburak987-sketch.github.io/rate-archive/**

![The question, the answer between two calendar leaves, and the rate chart](docs/screenshot.png)

The interface is in Turkish, under the name Kur Arşivi. It has daily rates for US dollars, euros and pounds sterling since 2005. Weekends and holidays have no rate, so the page shows which day it used instead.

| Part | Built with |
| --- | --- |
| Interface (`web/`) | React, Vite, plain JavaScript and CSS, an SVG chart without a chart library |
| API (`rate_archive/`) | Python 3.14, FastAPI |
| Database | SQLite with hand-written SQL |
| Tests | pytest, Vitest with React Testing Library |
| Live site | GitHub Pages, published by GitHub Actions |

An AI coding assistant wrote the code and made the design. I chose the project and approved the design.

## Run it

You need Python 3.14 and Node.js 24. The commands are for Windows. On Linux or macOS, create the environment with `python3.14 -m venv .venv` and then use `.venv/bin/python`.

```
py -3.14 -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m rate_archive.update

cd web
npm ci
npm run build
cd ..

.venv\Scripts\python -m uvicorn rate_archive.api:app
```

Open http://127.0.0.1:8000. FastAPI's interactive API documentation is at http://127.0.0.1:8000/docs.

The first update downloads the history since 2005-01-03. Later runs download only the days after the last stored one, so running it again before a new rate is published adds nothing. If any download fails or contains a rate that is not a positive number, that run saves nothing.

To work on the interface, keep the API running and start `npm run dev` in `web/`. The development server runs on http://localhost:5173, shows your changes at once and passes `/api` requests on to the API.

## Test it

```
.venv\Scripts\python -m pytest
cd web
npm test -- --run
```

The tests do not use the internet. The Python tests use temporary databases and fake downloads, and the interface tests use fake API answers and rate files.

## How it works

In the version you run yourself:

1. `update.py` downloads the daily rates and stores them in SQLite.
2. The API finds the last rate on or before the requested day and calculates with `Decimal`, which keeps decimal fractions exact.
3. The interface asks the API again whenever the question changes. If the answer to an older question arrives late, it is ignored.
4. The full history of a currency is loaded once, and the browser cuts the chart ranges out of it.

### The live site

GitHub Pages can only serve files, so the live site has no API and no database. `python -m rate_archive.export FOLDER` writes the stored rates as JSON files, and the page reads those. `web/src/dataSource.js` chooses the source: `npm run build` uses the API, `npm run build:static` the files.

The browser does the calculation: `web/src/whatIf.js` repeats `rate_archive/what_if.py`, and both are tested with `tests/what_if_cases.json`. It counts in whole numbers (`BigInt`), because ordinary JavaScript numbers would round some half cents the wrong way.

After every push to `main` and on working days at 17:17 UTC, [GitHub Actions](.github/workflows/tests.yml) runs the tests, downloads the full history again and publishes the site. If a test or a download fails, or the history is incomplete, the old site stays online.

To try it locally, follow "Run it" up to `npm ci`. Then, from the main folder:

```
cd web
npm run build:static
cd ..
.venv\Scripts\python -m rate_archive.export web/dist-static/data
.venv\Scripts\python -m http.server 8080 --bind 127.0.0.1 --directory web/dist-static
```

Open http://127.0.0.1:8080.

### The design

The design came first, as a clickable page with sample data in `design/`. [DESIGN.md](design/DESIGN.md) gives the reasons for the choices.

## Endpoints

| Endpoint | Answer |
| --- | --- |
| `GET /api/currencies` | Supported currencies, each with `code` and `name` (Turkish) |
| `GET /api/rates?base=USD&quote=TRY&start=2020-01-02&end=2020-01-07` | `base`, `quote` and `points` (`date`, `rate`) |
| `GET /api/what-if?amount=1000&from=USD&to=TRY&date=2020-01-02` | The value of the amount then and now |

The quote currency is always TRY. The amount must be above 0 and at most 1,000,000,000,000. Money is rounded to 2 decimals and the change to 1 decimal.

A real answer from `/api/what-if` (data up to 2026-12-24):

```json
{"amount":1000.0,"base":"USD","quote":"TRY","requested_date":"2020-01-02","rate_date":"2020-01-02","rate_then":5.959,"value_then":5959.0,"latest_date":"2026-12-24","rate_now":51.604,"value_now":51604.0,"change_percent":766.0}
```

`rate_date` is the last stored day on or before `requested_date`, because weekends and holidays have no rate. This also covers the days between the newest stored day and today.

Errors look like `{"error": {"code": "...", "message": "..."}}`. The two date errors also have `usable_date`, a date you can ask for instead:

```json
{"error": {"code": "before_archive", "message": "History starts on 2005-01-03.", "usable_date": "2005-01-03"}}
```

| Code | Status | Meaning |
| --- | --- | --- |
| `unknown_currency` | 400 | Unsupported currency or pair |
| `invalid_amount` | 400 | Not a number, or outside the allowed range |
| `invalid_range` | 400 | `start` is after `end` |
| `before_archive` | 400 | Before the first stored day of the pair; `usable_date` is that day |
| `after_archive` | 400 | After today; `usable_date` is the newest stored day |
| `invalid_request` | 422 (404 or 405 for a wrong address or method) | Missing or malformed parameter |
| `no_data` | 503 | Nothing stored yet: run the update command |

## Database

One table, `rates`:

| Column | Type | Example |
| --- | --- | --- |
| `base` | TEXT | `USD` |
| `quote` | TEXT | `TRY` |
| `date` | TEXT (YYYY-MM-DD) | `2020-01-02` |
| `rate` | TEXT | `5.959` |

The primary key is `(base, quote, date)`: there can be only one rate per pair and day. The rate is TEXT because a `REAL` column is a binary float and cannot hold most decimal fractions exactly. The text is turned into Python's `Decimal` for calculations.

### The rate for a day

```sql
SELECT date, rate FROM rates
WHERE base = ? AND quote = ? AND date <= ?
ORDER BY date DESC
LIMIT 1;
```

Take all days up to the requested one, put the newest first and keep one row. For a Saturday this gives Friday, or an earlier day if Friday was a holiday. The `?` marks are filled in by `sqlite3`, which prevents SQL injection.

### Saving without duplicates (upsert)

```sql
INSERT INTO rates (base, quote, date, rate) VALUES (?, ?, ?, ?)
ON CONFLICT (base, quote, date) DO UPDATE SET rate = excluded.rate;
```

A new day is inserted. If the primary key already exists, the old row gets the new rate instead. `excluded` is the row that could not be inserted.

## Limits

- Values are nominal. Inflation is not included, so a higher lira value does not mean more purchasing power.
- These are European Central Bank reference rates, not the buy or sell rates of a bank. Fees and spread are ignored, and so is interest.
- The newest rate is from the last update, not live.
- If the source corrects a day that is already in your local database, the update does not pick it up. To reload everything, delete `rates.db` and run the update again. The live site gets corrections with its next run.
- GitHub turns scheduled runs off after 60 days without activity in a public repository. The live rates then stop getting newer until the schedule is turned on again. The page always shows the date of its newest rate.
- History starts on 2005-01-03, because the lira lost six zeros on 1 January 2005 and older rates are not comparable.

## Data source

The rates come from [Frankfurter](https://frankfurter.dev), a free API that needs no key and publishes European Central Bank reference rates.
