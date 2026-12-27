// Page state and rendering. Each render* function below matches one component of the later React build.
import * as api from './api.js';
import { drawChart } from './chart.js';
import {
  MONTHS, formatAmountInput, formatChange, formatDate, formatDecimal, formatInWords, formatMoney,
  formatMonthYear, formatRate, formatWeekday, isWeekend, parseAmount, yearSuffix,
} from './format.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// Example queries behind ?state=. "loading" and "error" are simulated in api.js.
const EXAMPLES = {
  weekend: { date: '2020-01-04' },
  before: { date: '1999-06-15' },
  future: { date: '2027-03-01' },
  large: { amount: 1e9 },
  empty: { range: { start: '2026-12-25', end: '2026-12-27' } },
};
const example = EXAMPLES[params.get('state')] ?? {};
const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') && !Number.isNaN(Date.parse(text));

const state = {
  amount: example.amount ?? (Number(params.get('amount')) || 1000),
  from: params.get('from') === 'EUR' ? 'EUR' : 'USD',
  date: example.date ?? (isDate(params.get('date')) ? params.get('date') : '2020-01-02'),
  range: example.range ?? (['since', '5y', '1y'].includes(params.get('range')) ? params.get('range') : 'all'),
  currencies: [],
  history: [],      // every point of the selected currency
  series: null,     // points shown in the chart
  active: null,     // point under the crosshair
};
const currencyName = () => state.currencies.find((c) => c.code === state.from)?.name ?? state.from;

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

/* ---------- QuestionForm ---------- */
function fillSelect(select, options, value) {
  select.replaceChildren(...options.map(([optionValue, text]) => new Option(text, optionValue)));
  select.value = String(value);
  document.querySelector(`[data-value="${select.id}"]`).textContent = select.selectedOptions[0]?.textContent ?? '';
}
function renderQuestion() {
  const [year, month, day] = state.date.split('-').map(Number);
  const lastYear = new Date().getFullYear();
  const years = Array.from({ length: Math.max(1, lastYear - 2004) }, (_, i) => lastYear - i);
  if (!years.includes(year)) years.push(year);
  years.sort((a, b) => b - a);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  fillSelect($('day'), Array.from({ length: daysInMonth }, (_, i) => [i + 1, String(i + 1)]), day);
  fillSelect($('month'), MONTHS.map((name, i) => [i + 1, name]), month);
  fillSelect($('year'), years.map((y) => [y, String(y)]), year);
  fillSelect($('currency'), state.currencies.map((c) => [c.code, c.name]), state.from);
  $('year-suffix').textContent = yearSuffix(year);
}
const ruler = document.createElement('canvas').getContext('2d');
function sizeAmount() {
  const input = $('amount');
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(input);
  ruler.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  input.style.width = `calc(${Math.ceil(ruler.measureText(input.value || '0').width)}px + 0.7em)`;
}
function readDate() {
  const year = Number($('year').value);
  const month = Number($('month').value);
  const day = Math.min(Number($('day').value), new Date(Date.UTC(year, month, 0)).getUTCDate());
  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}
function setDate(date) {
  state.date = date;
  renderQuestion();
  updateUrl();
  loadAnswer();
  if (state.range === 'since') loadSeries(); else renderChart();
}
function updateUrl() {
  const query = new URLSearchParams({ amount: state.amount, from: state.from, date: state.date });
  if (typeof state.range === 'string' && state.range !== 'all') query.set('range', state.range);
  history.replaceState(null, '', `?${query}`);
}

/* ---------- CalendarLeaf ---------- */
function renderLeaf(figure, { date, rate, caption, behind, blank, failed }) {
  const key = JSON.stringify([date, rate, caption, behind, blank, failed, state.from]);
  if (figure.dataset.key === key) return;
  const previous = figure.querySelector('.leaf:not(.is-torn)');
  const leaf = h('div', { className: `leaf${blank ? ' is-blank' : rate ? '' : ' has-no-rate'}` },
    h('p', { className: 'leaf-month' }, blank ? '\u00a0' : formatMonthYear(date)),
    h('p', { className: 'leaf-day' }, blank ? '\u00a0' : String(Number(date.slice(8)))),
    h('p', { className: 'leaf-weekday' }, blank ? '\u00a0' : formatWeekday(date)),
    h('p', { className: 'leaf-rate' }, blank ? '\u00a0' : rate ? `1 ${currencyName()}` : failed ? 'Kur' : 'Bu gün için',
      h('b', {}, blank ? '\u00a0' : rate ? `${formatRate(rate)} TL` : failed ? 'alınamadı' : 'kur yok')));
  figure.replaceChildren(
    ...(behind ? [h('div', { className: 'leaf-behind' }, `${formatDate(behind).replace(/\s\d{4}$/, '')} ${formatWeekday(behind)}: kur yok`)] : []),
    leaf,
    h('figcaption', {}, caption ?? '\u00a0'));
  const changedDay = previous && !previous.classList.contains('is-blank') && figure.dataset.date !== date;
  if (changedDay) {
    previous.classList.add('is-torn');
    previous.setAttribute('aria-hidden', 'true');
    previous.addEventListener('animationend', () => previous.remove());
    figure.append(previous);
  }
  figure.dataset.key = key;
  figure.dataset.date = date ?? '';
}

/* ---------- Answer ---------- */
function renderAnswer({ status, data, error }) {
  const result = $('result');
  $('answer').setAttribute('aria-busy', status === 'loading');
  $('answer').classList.toggle('has-leaf-behind', status === 'ready' && data.rate_date !== data.requested_date);
  if (status === 'loading') {
    if (result.querySelector('.result-value')) { result.classList.add('is-stale'); return; }
    renderLeaf($('leaf-then'), { blank: true });
    renderLeaf($('leaf-now'), { blank: true });
    result.replaceChildren(h('p', { className: 'result-title' }, 'Kurlar yükleniyor…'));
    return;
  }
  result.classList.remove('is-stale');
  $('leaf-now').hidden = false;
  if (status === 'error') { renderAnswerError(error); return; }

  const moved = data.rate_date !== data.requested_date;
  renderLeaf($('leaf-then'), { date: data.rate_date, rate: data.rate_then, caption: moved ? 'Hesapta kullanılan gün' : 'Sorduğunuz gün', behind: moved ? data.requested_date : null });
  renderLeaf($('leaf-now'), { date: data.latest_date, rate: data.rate_now, caption: 'Arşivdeki son gün' });

  const value = formatMoney(data.value_now);
  const words = formatInWords(data.value_now);
  const number = h('strong', {}, `${value}\u00a0TL`);
  number.style.setProperty('--chars', value.length + 3);
  const times = data.rate_now / data.rate_then;
  const direction = data.change_percent < 0 ? 'azaldı' : 'arttı';
  result.replaceChildren(
    h('p', { className: 'result-value' }, number, words ? `ederdi, yani yaklaşık ${words} TL.` : 'ederdi.'),
    h('p', { className: 'result-detail' },
      `O günkü karşılığı ${formatMoney(data.value_then)}\u00a0TL idi.`, h('br'),
      `Kur %${formatDecimal(Math.abs(data.change_percent))}\u00a0${direction}${times >= 2 ? `, ${formatDecimal(times)} katına çıktı` : ''}.`),
    moved ? h('p', { className: 'result-notice' },
      `${formatDate(data.requested_date)} ${isWeekend(data.requested_date) ? 'hafta sonuna denk geliyor, o gün kur yok.' : 'için yayımlanmış kur yok.'} Hesapta bir önceki iş gününün kuru kullanıldı: ${formatDate(data.rate_date)} ${formatWeekday(data.rate_date)}.`) : '',
    h('p', { className: 'result-note' }, 'Enflasyon hesaba katılmadı. Sonuç yalnızca kur değişimini gösterir, paranın alım gücünü göstermez.'));
}
// Used when there is no answer. The rate comes from the history, which may arrive after the error.
function renderLatestLeaf() {
  const last = state.history.at(-1);
  $('leaf-now').hidden = !last;
  if (last) renderLeaf($('leaf-now'), { date: last.date, rate: last.rate, caption: 'Arşivdeki son gün' });
}
function renderAnswerError(error) {
  const result = $('result');
  renderLatestLeaf();
  if (error.code === 'before_archive' || error.code === 'after_archive') {
    const usable = formatDate(error.usable_date);
    const before = error.code === 'before_archive';
    renderLeaf($('leaf-then'), { date: state.date, rate: null, caption: 'Sorduğunuz gün' });
    result.replaceChildren(
      h('p', { className: 'result-title' }, before ? `Arşiv ${usable} ile başlıyor` : `Arşivdeki son kur ${usable} tarihli`),
      h('p', {}, before
        ? 'Daha eski bir gün için hesap yapılamıyor. Liradan 1 Ocak 2005’te altı sıfır atıldı, arşivdeki kurlar yeni lirayla başlıyor.'
        : `${formatDate(state.date)} için henüz kur yok. Daha önceki bir gün seçin.`),
      h('button', { type: 'button', className: 'button', onclick: () => useDate(error.usable_date) }, `${usable} ile hesapla`));
    return;
  }
  renderLeaf($('leaf-then'), { date: state.date, rate: null, caption: 'Sorduğunuz gün', failed: true });
  result.replaceChildren(
    h('p', { className: 'result-title' }, 'Kurlara şu an ulaşılamıyor'),
    h('p', {}, 'Sorunuz duruyor. İnternet bağlantınızı kontrol edip yeniden deneyin.'),
    h('button', { type: 'button', className: 'button', onclick: retry }, 'Yeniden dene'));
}

/* ---------- RateHistory ---------- */
function renderReadout() {
  if (!state.series?.length) { $('readout').replaceChildren(); return; }
  if (!state.active) { $('readout').replaceChildren('Bir günün kuru için grafiğe dokunun.'); return; }
  const { date, rate } = state.active;
  $('readout').replaceChildren(
    h('span', {}, h('b', {}, `${formatRate(rate)} TL`), ` ${formatDate(date)}`),
    h('button', { type: 'button', className: 'button', onclick: () => useDate(date) }, 'Bu günü sor'));
}
function useDate(date) {
  state.active = null;   // the red mark takes over from the crosshair
  renderReadout();
  setDate(date);
  $('day').focus({ preventScroll: true });   // the pressed button may be gone, so keep a clear place for the keyboard
  $('question').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function renderChart() {
  if (!state.series?.length) return;
  drawChart($('plot'), {
    points: state.series, chosenDate: state.date, activeDate: state.active?.date, label: $('history-title').textContent,
    onActive: (point) => { state.active = point; renderReadout(); }, onUse: useDate,
  });
}
function renderPlotMessage(text, ...actions) {
  $('plot').replaceChildren(h('div', { className: 'plot-message' }, h('p', {}, text), ...actions));
}
function renderYearly() {
  $('yearly').hidden = false;
  const years = Map.groupBy(state.history, (point) => point.date.slice(0, 4));
  $('yearly-body').replaceChildren(...[...years].reverse().map(([year, points]) => {
    const first = points[0].rate;
    const last = points.at(-1).rate;
    return h('tr', {}, h('th', { scope: 'row' }, year), h('td', {}, formatRate(first)), h('td', {}, formatRate(last)), h('td', {}, formatChange((last / first - 1) * 100)));
  }));
}
function rangeDates() {
  if (typeof state.range === 'object') return state.range;
  const last = state.history.at(-1).date;
  const back = (years) => `${Number(last.slice(0, 4)) - years}${last.slice(4)}`;
  const starts = { all: state.history[0].date, since: state.date, '5y': back(5), '1y': back(1) };
  return { start: starts[state.range], end: last };
}

/* ---------- Loading data. A newer request always wins over an older one. ---------- */
let answerRequest = 0;
let seriesRequest = 0;
let hasNoAnswer = false;
async function loadAnswer() {
  const request = ++answerRequest;
  if (!(state.amount > 0)) return;
  renderAnswer({ status: 'loading' });
  try {
    const data = await api.getWhatIf({ amount: state.amount, from: state.from, date: state.date });
    if (request !== answerRequest) return;
    hasNoAnswer = false;
    renderAnswer({ status: 'ready', data });
  } catch (error) {
    if (request !== answerRequest) return;
    hasNoAnswer = true;
    renderAnswer({ status: 'error', error });
  }
}
async function loadSeries() {
  const request = ++seriesRequest;
  if (state.series?.length) $('plot').classList.add('is-stale');
  try {
    if (!state.history.length) {
      state.history = (await api.getRates({ base: state.from, start: '2005-01-01', end: '2099-12-31' })).points;
      if (request !== seriesRequest) return;
      renderYearly();
      if (hasNoAnswer) renderLatestLeaf();
    }
    const { start, end } = rangeDates();
    const { points } = await api.getRates({ base: state.from, start, end });
    if (request !== seriesRequest) return;
    state.series = points;
    if (!points.some((point) => point.date === state.active?.date)) state.active = null;
    if (points.length) renderChart();
    else renderPlotMessage('Bu tarih aralığında yayımlanmış kur yok.', h('button', { type: 'button', className: 'button', onclick: showAll }, 'Tüm yılları göster'));
  } catch {
    if (request !== seriesRequest) return;
    state.series = null;
    renderPlotMessage('Kurlar alınamadığı için grafik çizilemedi.');
  }
  $('plot').classList.remove('is-stale');
  renderReadout();
}
function showAll() {
  document.querySelector('input[name="range"][value="all"]').checked = true;
  state.range = 'all';
  updateUrl();
  loadSeries();
  $('plot').scrollIntoView({ block: 'nearest' });
}
function retry() {
  api.clearSimulation();
  $('result').replaceChildren();
  $('day').focus({ preventScroll: true });
  loadAnswer();
  loadSeries();
}
function changeCurrency(code) {
  state.from = code;
  state.history = [];
  renderQuestion();
  $('history-title').textContent = `1 ${currencyName()} kaç TL?`;
  updateUrl();
  loadAnswer();
  loadSeries();
}

/* ---------- Events ---------- */
for (const id of ['day', 'month', 'year']) $(id).addEventListener('change', () => setDate(readDate()));
$('currency').addEventListener('change', (event) => changeCurrency(event.target.value));
$('question').addEventListener('submit', (event) => event.preventDefault());
$('ranges').addEventListener('change', (event) => { state.range = event.target.value; updateUrl(); loadSeries(); });
let typing;
$('amount').addEventListener('input', () => {
  const input = $('amount');
  const digitsAfterCaret = input.value.slice(input.selectionStart).replace(/\./g, '').length;
  input.value = formatAmountInput(input.value);
  let caret = input.value.length;
  for (let left = digitsAfterCaret; left > 0 && caret > 0; caret -= 1) if (input.value[caret - 1] !== '.') left -= 1;
  input.setSelectionRange(caret, caret);
  sizeAmount();
  state.amount = parseAmount(input.value);
  const invalid = !(state.amount > 0);
  input.setAttribute('aria-invalid', invalid);
  $('amount-error').hidden = !invalid;
  $('amount-error').textContent = invalid ? 'Sıfırdan büyük bir tutar yazın.' : '';
  clearTimeout(typing);
  $('result').classList.toggle('is-stale', invalid);
  if (invalid) { answerRequest += 1; return; }
  typing = setTimeout(() => { updateUrl(); loadAnswer(); }, 250);
});
document.fonts.ready.then(sizeAmount);
window.addEventListener('resize', sizeAmount);
let plotWidth = 0;
new ResizeObserver(([entry]) => {
  if (entry.contentRect.width !== plotWidth) { plotWidth = entry.contentRect.width; renderChart(); }
}).observe($('plot'));

/* ---------- Start ---------- */
state.currencies = await api.getCurrencies();
renderQuestion();
$('amount').value = formatAmountInput(String(state.amount).replace('.', ','));
sizeAmount();
$('history-title').textContent = `1 ${currencyName()} kaç TL?`;
for (const radio of document.querySelectorAll('input[name="range"]')) radio.checked = radio.value === state.range;
renderPlotMessage('Grafik yükleniyor…');
loadAnswer();
loadSeries();
