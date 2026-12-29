import { beforeEach, describe, expect, it, vi } from 'vitest';
import cases from '../../tests/what_if_cases.json';
import { whatIf } from './whatIf.js';

const FILES = {
  currencies: [{ code: 'USD', name: 'ABD doları' }],
  USD: [['2020-01-02', '5.959'], ['2020-01-03', '5.9678'], ['2026-12-24', '51.604']],
};

let api;
let fetch;

beforeEach(async () => {
  vi.resetModules();   // the module remembers its files: every test starts empty
  api = await import('./staticApi.js');
  fetch = vi.fn((path) => {
    const body = FILES[path.match(/data\/(\w+)\.json$/)[1]];
    return Promise.resolve({ ok: Boolean(body), status: body ? 200 : 404, json: () => Promise.resolve(body) });
  });
  vi.stubGlobal('fetch', fetch);
});

describe('whatIf', () => {
  it.each(cases)('agrees with the Python version: $why', (row) => {
    expect(whatIf(Number(row.amount), row.then, row.now)).toEqual({
      value_then: Number(row.value_then),
      value_now: Number(row.value_now),
      change_percent: Number(row.change_percent),
    });
  });
});

describe('static data source', () => {
  it('answers in the same shape as the API', async () => {
    expect(await api.getWhatIf({ amount: 1000, from: 'USD', date: '2020-01-02' })).toEqual({
      amount: 1000, base: 'USD', quote: 'TRY',
      requested_date: '2020-01-02', rate_date: '2020-01-02', rate_then: 5.959, value_then: 5959,
      latest_date: '2026-12-24', rate_now: 51.604, value_now: 51604, change_percent: 766,
    });
  });

  it('uses the last day before a weekend', async () => {
    const answer = await api.getWhatIf({ amount: 1, from: 'USD', date: '2020-01-05' });
    expect(answer.rate_date).toBe('2020-01-03');
  });

  it('refuses days outside the archive and names a usable one', async () => {
    await expect(api.getWhatIf({ amount: 1, from: 'USD', date: '2004-12-31' }))
      .rejects.toMatchObject({ code: 'before_archive', usable_date: '2020-01-02' });
    await expect(api.getWhatIf({ amount: 1, from: 'USD', date: '2999-01-01' }))
      .rejects.toMatchObject({ code: 'after_archive', usable_date: '2026-12-24' });
  });

  it('does not download a file for an unknown currency', async () => {
    await expect(api.getRates({ base: 'XYZ', start: '2005-01-01', end: '2099-12-31' }))
      .rejects.toMatchObject({ code: 'unknown_currency' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('cuts the rates to the asked days', async () => {
    const { points } = await api.getRates({ base: 'USD', start: '2020-01-03', end: '2020-12-31' });
    expect(points).toEqual([{ date: '2020-01-03', rate: 5.9678 }]);
  });

  it('downloads each file once, but again after a failure', async () => {
    fetch.mockImplementationOnce(() => Promise.reject(new TypeError('offline')));
    await expect(api.getCurrencies()).rejects.toMatchObject({ code: 'unavailable' });
    await api.getCurrencies();
    await api.getCurrencies();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
