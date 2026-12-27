// RateChart: one SVG line. draw() is a pure function of its input, so it maps to one React component.
import { MONTHS, formatDate, formatRate } from './format.js';

const NS = 'http://www.w3.org/2000/svg';
const time = (iso) => Date.parse(iso);

function el(name, attributes, parent, text) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

function niceTicks(min, max, count = 5) {
  const rough = (max - min || max || 1) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= rough) * power;
  const ticks = [];
  for (let value = Math.floor(min / step) * step; ; value += step) {
    ticks.push(Number(value.toFixed(6)));
    if (value >= max) return ticks;
  }
}

function timeTicks(start, end, room) {
  const first = new Date(start);
  const months = (new Date(end).getUTCFullYear() - first.getUTCFullYear()) * 12 + new Date(end).getUTCMonth() - first.getUTCMonth();
  if (months < 1) return [];
  const step = [1, 2, 3, 6, 12, 24, 36, 60].find((s) => months / s <= room) ?? 120;
  const ticks = [];
  for (let m = Math.ceil(first.getUTCMonth() / Math.min(step, 12)) * Math.min(step, 12); ; m += 1) {
    const at = Date.UTC(first.getUTCFullYear(), m, 1);
    if (at > end) return ticks;
    const date = new Date(at);
    const index = date.getUTCFullYear() * 12 + date.getUTCMonth();
    if (at < start || index % step) continue;
    const isYear = date.getUTCMonth() === 0;
    ticks.push({ at, label: isYear || step >= 12 ? String(date.getUTCFullYear()) : MONTHS[date.getUTCMonth()].slice(0, 3) });
  }
}

// Keeps the lowest and highest point of every pixel column: same picture, far fewer nodes.
function thin(points, width) {
  if (points.length <= width * 2) return points;
  const size = Math.ceil(points.length / width);
  const kept = [];
  for (let i = 0; i < points.length; i += size) {
    const part = points.slice(i, i + size);
    const low = part.reduce((a, b) => (b.rate < a.rate ? b : a));
    const high = part.reduce((a, b) => (b.rate > a.rate ? b : a));
    kept.push(...(low === high ? [low] : low.date < high.date ? [low, high] : [high, low]));
  }
  if (kept.at(-1) !== points.at(-1)) kept.push(points.at(-1));
  return kept;
}

export function drawChart(container, { points, chosenDate, activeDate, label, onActive, onUse }) {
  const width = container.clientWidth;
  const height = container.clientHeight;
  const box = { left: 0, right: width - 44, top: 34, bottom: height - 30 };
  const start = time(points[0].date);
  const end = time(points.at(-1).date);
  const rates = points.map((p) => p.rate);
  const low = Math.min(...rates);
  const high = Math.max(...rates);
  const yTicks = niceTicks(low < high * 0.4 ? 0 : low, high);
  const x = (iso) => (end === start ? box.right : box.left + ((time(iso) - start) / (end - start)) * (box.right - box.left));
  const y = (rate) => box.bottom - ((rate - yTicks[0]) / (yTicks.at(-1) - yTicks[0])) * (box.bottom - box.top);

  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, tabindex: 0, role: 'slider', 'aria-label': `${label}. Ok tuşlarıyla gün seçin, Enter ile soruya ekleyin.`, 'aria-valuemin': 0, 'aria-valuemax': points.length - 1 });

  for (const value of yTicks) {
    el('line', { class: 'grid', x1: box.left, x2: box.right, y1: y(value), y2: y(value) }, svg);
    el('text', { class: 'tick', x: width, y: y(value) + 5, 'text-anchor': 'end' }, svg, String(value).replace('.', ','));
  }
  for (const { at, label: text } of timeTicks(start, end, width / 74)) {
    const position = box.left + ((at - start) / (end - start)) * (box.right - box.left);
    if (position > box.right - 16) continue;
    el('text', { class: 'tick', x: position, y: height - 6, 'text-anchor': position < 18 ? 'start' : 'middle' }, svg, text);
  }

  const path = (list) => `M${thin(list, width).map((p) => `${x(p.date).toFixed(1)},${y(p.rate).toFixed(1)}`).join('L')}`;
  const chosen = chosenDate >= points[0].date && chosenDate <= points.at(-1).date ? points.findLast((p) => p.date <= chosenDate) : null;
  const split = chosen ? points.indexOf(chosen) : 0;
  if (split > 0) el('path', { class: 'rate-line is-before', d: path(points.slice(0, split + 1)) }, svg);
  el('path', { class: 'rate-line', d: path(points.slice(split)) }, svg);

  // Label position: above every part of the line that runs under the text.
  const LABEL_WIDTH = 96;
  const clearAbove = (from, to, y0) => points.reduce((top, p) => {
    const px = x(p.date);
    return px >= from && px <= to ? Math.min(top, y(p.rate)) : top;
  }, y0) - 14;
  const last = points.at(-1);
  el('circle', { class: 'dot', cx: x(last.date), cy: y(last.rate), r: 5 }, svg);
  el('text', { class: 'point-label', x: x(last.date) - 10, y: clearAbove(x(last.date) - LABEL_WIDTH, x(last.date), y(last.rate)) + 4, 'text-anchor': 'end' }, svg, `${formatRate(last.rate)} TL`);
  if (chosen && chosen !== last) {
    const cx = x(chosen.date);
    const cy = y(chosen.rate);
    const anchor = cx < 130 ? 'start' : 'end';
    const labelY = clearAbove(anchor === 'start' ? cx : cx - LABEL_WIDTH, anchor === 'start' ? cx + LABEL_WIDTH : cx, cy);
    const lifted = cy - labelY > 20;   // the rule then reaches up to the label
    el('line', { class: 'chosen-rule', x1: cx, x2: cx, y1: lifted ? labelY + 5 : cy, y2: box.bottom }, svg);
    el('circle', { class: 'dot is-chosen', cx, cy, r: 6 }, svg);
    const farFromEnd = box.right - cx > 150 || cy - y(last.rate) > 48;
    if (farFromEnd) {
      el('text', { class: 'point-label', x: cx, y: labelY - 20, 'text-anchor': anchor }, svg, formatDate(chosen.date));
      el('text', { class: 'point-label', x: cx, y: labelY, 'text-anchor': anchor }, svg, `${formatRate(chosen.rate)} TL`);
    }
  }

  const cross = el('g', { visibility: 'hidden' }, svg);
  const rule = el('line', { class: 'crosshair', y1: box.top, y2: box.bottom }, cross);
  const dot = el('circle', { class: 'dot', r: 5 }, cross);
  let active = points.findIndex((p) => p.date === activeDate);

  function show(index, notify = true) {
    active = Math.max(0, Math.min(points.length - 1, index));
    const point = points[active];
    rule.setAttribute('x1', x(point.date));
    rule.setAttribute('x2', x(point.date));
    dot.setAttribute('cx', x(point.date));
    dot.setAttribute('cy', y(point.rate));
    cross.setAttribute('visibility', 'visible');
    svg.setAttribute('aria-valuenow', active);
    svg.setAttribute('aria-valuetext', `${formatDate(point.date)}, ${formatRate(point.rate)} TL`);
    if (notify) onActive(point);
  }
  function nearest(event) {
    const share = (event.clientX - svg.getBoundingClientRect().left - box.left) / (box.right - box.left);
    const at = start + share * (end - start);
    let from = 0;
    let to = points.length - 1;
    while (from < to) {
      const middle = (from + to) >> 1;
      if (time(points[middle].date) < at) from = middle + 1; else to = middle;
    }
    return from > 0 && at - time(points[from - 1].date) < time(points[from].date) - at ? from - 1 : from;
  }
  svg.setAttribute('aria-valuenow', points.length - 1);
  svg.setAttribute('aria-valuetext', `${formatDate(last.date)}, ${formatRate(last.rate)} TL`);
  svg.addEventListener('pointermove', (event) => show(nearest(event)));
  svg.addEventListener('pointerdown', (event) => show(nearest(event)));
  svg.addEventListener('keydown', (event) => {
    const current = active < 0 ? points.length - 1 : active;
    const page = Math.max(20, Math.round(points.length / 20));
    const moves = { ArrowLeft: current - 1, ArrowRight: current + 1, ArrowDown: current - 1, ArrowUp: current + 1, PageDown: current - page, PageUp: current + page, Home: 0, End: points.length - 1 };
    if (event.key in moves) { event.preventDefault(); show(moves[event.key]); }
    if (event.key === 'Enter' && active >= 0) onUse(points[active].date);
  });
  if (active >= 0) show(active, false);
  container.replaceChildren(svg);
}
