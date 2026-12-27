// Range filter, axis ticks and point thinning for the chart. Plain functions, no DOM.
import { MONTHS } from './format.js';

export function niceTicks(min, max, count = 5) {
  const rough = (max - min || max || 1) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= rough) * power;
  const ticks = [];
  for (let value = Math.floor(min / step) * step; ; value += step) {
    ticks.push(Number(value.toFixed(6)));
    if (value >= max && ticks.length > 1) return ticks;   // a flat line still needs a scale
  }
}

export function timeTicks(start, end, room) {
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
export function thin(points, width) {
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

export function pointsInRange(points, range, date) {
  if (range === 'all' || !points.length) return points;
  const last = points.at(-1).date;
  const yearsBack = (years) => `${Number(last.slice(0, 4)) - years}${last.slice(4)}`;
  let start;
  if (range === '5y') start = yearsBack(5);
  else if (range === '1y') start = yearsBack(1);
  else if (date > last) return [];
  // A day without a rate uses the one before it, so the chart starts there too.
  else start = points.findLast((point) => point.date <= date)?.date ?? date;
  return points.filter((point) => point.date >= start);
}
