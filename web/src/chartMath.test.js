import { describe, expect, it } from 'vitest';
import { niceTicks, pointsInRange, thin, timeTicks } from './chartMath.js';

const points = ['2019-06-03', '2021-12-24', '2025-12-23', '2025-12-24', '2026-12-24']
  .map((date, rate) => ({ date, rate }));
const dates = (range, date) => pointsInRange(points, range, date).map((point) => point.date);

describe('ranges', () => {
  it('counts 5 and 1 years back from the last point', () => {
    expect(dates('5y')[0]).toBe('2021-12-24');
    expect(dates('1y')).toEqual(['2025-12-24', '2026-12-24']);
  });

  it('starts "since" at the rate used for a day without one', () => {
    expect(dates('since', '2025-12-23')[0]).toBe('2025-12-23');
    expect(dates('since', '2025-12-27')[0]).toBe('2025-12-24');
    expect(dates('since', '1999-01-01')).toHaveLength(points.length);
  });

  it('is empty after the last point', () => {
    expect(dates('since', '2026-12-25')).toEqual([]);
  });
});

describe('chart helpers', () => {
  it('gives round ticks around the data, at least two', () => {
    expect(niceTicks(0, 51.6)).toEqual([0, 20, 40, 60]);
    expect(niceTicks(40, 40).length).toBeGreaterThan(1);
  });

  it('labels years on a long axis', () => {
    const ticks = timeTicks(Date.parse('2020-01-01'), Date.parse('2024-01-01'), 5);
    expect(ticks.map((tick) => tick.label)).toEqual(['2020', '2021', '2022', '2023', '2024']);
  });

  it('thins points but keeps the peak and the last one', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ date: String(i).padStart(4, '0'), rate: i === 500 ? 99 : i % 7 }));
    const kept = thin(many, 100);
    expect(kept.length).toBeLessThanOrEqual(201);
    expect(kept).toContain(many[500]);
    expect(kept.at(-1)).toBe(many.at(-1));
  });
});
