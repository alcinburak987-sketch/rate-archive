// Same functions and answers as api.js, but from the files that
// "python -m rate_archive.export" wrote into data/. Used by the live site.
import { ApiError } from './api.js';
import { whatIf } from './whatIf.js';

const files = new Map();

// Every file is downloaded once. A failed download is forgotten, so a retry asks again.
// It is not cancelled with the question that started it: the next question needs it too.
function load(name) {
  if (!files.has(name)) {
    const download = fetch(`${import.meta.env.BASE_URL}data/${name}.json`).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }).catch(() => {
      files.delete(name);
      throw new ApiError('unavailable');
    });
    files.set(name, download);
  }
  return files.get(name);
}

export function getCurrencies() {
  return load('currencies');
}

// Rows of [date, rate], oldest first. The rate is text, to keep it exact.
async function loadRows(base) {
  const currencies = await getCurrencies();
  if (!currencies.some((currency) => currency.code === base)) throw new ApiError('unknown_currency');
  return load(base);
}

// The visitor's own calendar day, in the YYYY-MM-DD form of the archive.
function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export async function getRates({ base, quote = 'TRY', start, end }) {
  const rows = await loadRows(base);
  const points = rows
    .filter(([date]) => date >= start && date <= end)
    .map(([date, rate]) => ({ date, rate: Number(rate) }));
  return { base, quote, points };
}

export async function getWhatIf({ amount, from, to = 'TRY', date }) {
  const rows = await loadRows(from);
  const [firstDate] = rows[0];
  const [latestDate, rateNow] = rows.at(-1);
  if (date < firstDate) throw new ApiError('before_archive', firstDate);
  if (date > today()) throw new ApiError('after_archive', latestDate);
  // Weekends and holidays have no rate: take the last day before them.
  const [rateDate, rateThen] = rows.findLast(([day]) => day <= date);
  return {
    amount, base: from, quote: to,
    requested_date: date, rate_date: rateDate, rate_then: Number(rateThen),
    latest_date: latestDate, rate_now: Number(rateNow),
    ...whatIf(amount, rateThen, rateNow),
  };
}
