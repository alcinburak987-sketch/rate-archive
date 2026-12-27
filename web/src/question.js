import { formatAmountInput, parseAmount } from './format.js';

export const MAX_AMOUNT = 1e12;
export const RANGES = ['all', 'since', '5y', '1y'];

// "2020-02-31" parses, but comes back as 2 March: only real days survive the round trip.
function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text ?? '')) return false;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
}

// Plain decimals only: no exponent, no sign, at most two decimals.
const isAmount = (text) =>
  /^\d+(\.\d{1,2})?$/.test(text ?? '') && Number(text) > 0 && Number(text) <= MAX_AMOUNT;

// The question can be linked: ?amount=1000&from=USD&date=2020-01-02&range=since
export function readQuestion(search) {
  const params = new URLSearchParams(search);
  const amount = isAmount(params.get('amount')) ? Number(params.get('amount')) : 1000;
  return {
    amountText: formatAmountInput(String(amount).replace('.', ',')),
    from: params.get('from') || 'USD',
    date: isDate(params.get('date')) ? params.get('date') : '2020-01-02',
    range: RANGES.includes(params.get('range')) ? params.get('range') : 'all',
  };
}

export function writeQuestion({ amount, from, date, range }) {
  const query = new URLSearchParams({ amount, from, date });
  if (range !== 'all') query.set('range', range);
  window.history.replaceState(null, '', `?${query}`);
}

export function amountError(text) {
  const amount = parseAmount(text);
  if (!(amount > 0)) return 'Sıfırdan büyük bir tutar yazın.';
  if (amount > MAX_AMOUNT) return 'En fazla 1 trilyon yazabilirsiniz.';
  return '';
}
