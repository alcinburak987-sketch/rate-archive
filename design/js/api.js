// Mock of the real API. Same functions and response shapes; the numbers come from sample-rates.json.
// To go live, replace the three bodies with fetch('/api/...').
// ?state=loading and ?state=error are simulated here, so the interface code has no demo branches.
const NAMES = { USD: 'ABD doları', EUR: 'euro' };
let simulated = new URLSearchParams(location.search).get('state');
let file;

export class ApiError extends Error {
  constructor(code, details = {}) { super(code); this.code = code; Object.assign(this, details); }
}

async function load(base) {
  if (simulated === 'loading') await new Promise(() => {});
  await new Promise((resolve) => setTimeout(resolve, 120));
  if (simulated === 'error') throw new ApiError('unavailable');
  file ??= fetch('sample-rates.json').then((response) => {
    if (!response.ok) throw new ApiError('unavailable');
    return response.json();
  });
  try {
    return (await file)[`${base}TRY`];
  } catch {
    file = undefined;
    throw new ApiError('unavailable');
  }
}

// The retry button calls this once, so a simulated error can recover.
export function clearSimulation() { simulated = null; }

export async function getCurrencies() {
  return Object.entries(NAMES).map(([code, name]) => ({ code, name }));
}

export async function getRates({ base, quote = 'TRY', start, end }) {
  const rows = await load(base);
  const points = rows.filter(([date]) => date >= start && date <= end).map(([date, rate]) => ({ date, rate }));
  return { base, quote, points };
}

export async function getWhatIf({ amount, from, to = 'TRY', date }) {
  const rows = await load(from);
  const [firstDate] = rows[0];
  const [latestDate, rateNow] = rows.at(-1);
  if (date < firstDate) throw new ApiError('before_archive', { usable_date: firstDate });
  if (date > latestDate) throw new ApiError('after_archive', { usable_date: latestDate });
  const [rateDate, rateThen] = rows.findLast(([rowDate]) => rowDate <= date);
  return {
    amount, base: from, quote: to,
    requested_date: date, rate_date: rateDate, rate_then: rateThen, value_then: amount * rateThen,
    latest_date: latestDate, rate_now: rateNow, value_now: amount * rateNow,
    change_percent: (rateNow / rateThen - 1) * 100,
  };
}
