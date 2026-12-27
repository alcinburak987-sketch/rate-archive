// Turkish number, date and suffix formatting. Dates are ISO strings (YYYY-MM-DD) everywhere else.
const LOCALE = 'tr-TR';
const toUtc = (iso) => new Date(`${iso}T00:00:00Z`);
const dateFormat = (options) => new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...options });
const longDate = dateFormat({ day: 'numeric', month: 'long', year: 'numeric' });
const monthYear = dateFormat({ month: 'long', year: 'numeric' });
const weekdayName = dateFormat({ weekday: 'long' });

const wholeNumber = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const twoDecimals = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rateNumber = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const oneDecimal = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const MONTHS = Array.from({ length: 12 }, (_, i) =>
  dateFormat({ month: 'long' }).format(new Date(Date.UTC(2020, i, 1))));

// Non-breaking spaces keep a date on one line.
export const formatDate = (iso) => longDate.format(toUtc(iso)).replaceAll(' ', '\u00a0');
export const formatMonthYear = (iso) => monthYear.format(toUtc(iso));
export const formatWeekday = (iso) => weekdayName.format(toUtc(iso));
// 51.604 TL, but 5.973,50 TL: kuruş only when there is any.
export const formatMoney = (value) =>
  (Math.round(value * 100) % 100 ? twoDecimals : wholeNumber).format(value);
export const formatRate = (value) => rateNumber.format(value);
export const formatDecimal = (value) => oneDecimal.format(value);
export const formatChange = (percent) =>
  `${percent < 0 ? '−' : '+'}%${oneDecimal.format(Math.abs(percent))}`;
export const isWeekend = (iso) => [0, 6].includes(toUtc(iso).getUTCDay());

// "51.604.000.000" is hard to read aloud, so large sums also get a rounded name.
export function formatInWords(value) {
  const units = [[1e15, 'katrilyon'], [1e12, 'trilyon'], [1e9, 'milyar'], [1e6, 'milyon']];
  const unit = units.find(([size]) => value >= size);
  return unit ? `${oneDecimal.format(value / unit[0])} ${unit[1]}` : null;
}

// The ending depends on how the year is read aloud: 2020’de, 2005’te, 2006’da.
export function yearSuffix(year) {
  const ones = ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
  const tens = ['de', 'da', 'de', 'da', 'ta', 'de', 'ta', 'te', 'de', 'da'];
  return `’${year % 10 ? ones[year % 10] : tens[Math.floor(year / 10) % 10]}`;
}

export function parseAmount(text) {
  const value = Number(text.replace(/\./g, '').replace(',', '.'));
  return text.trim() && Number.isFinite(value) ? value : 0;
}

// Adds thousand separators while typing. Keeps one decimal comma and two decimals.
export function formatAmountInput(text) {
  const [whole, ...rest] = text.replace(/[^\d,]/g, '').split(',');
  const grouped = whole.replace(/^0+(?=\d)/, '').slice(0, 12).replace(/\B(?=(\d{3})+$)/g, '.');
  return rest.length ? `${grouped || '0'},${rest.join('').slice(0, 2)}` : grouped;
}
