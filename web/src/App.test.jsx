import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from './App.jsx';

const CURRENCIES = [{ code: 'USD', name: 'ABD doları' }, { code: 'EUR', name: 'euro' }, { code: 'GBP', name: 'İngiliz sterlini' }];
const POINTS = [{ date: '2005-01-03', rate: 1.34 }, { date: '2020-01-02', rate: 5.959 }, { date: '2026-12-24', rate: 51.604 }];

const reply = (body, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) });

function answer(params, extra = {}) {
  const amount = Number(params.get('amount'));
  return reply({
    amount, base: params.get('from'), quote: 'TRY',
    requested_date: params.get('date'), rate_date: params.get('date'), rate_then: 5.959, value_then: amount * 5.959,
    latest_date: '2026-12-24', rate_now: 51.604, value_now: amount * 51.604, change_percent: 766,
    ...extra,
  });
}

// Fake backend. A test replaces only the what-if part.
function mockFetch(whatIf = answer) {
  const fetch = vi.fn((path) => {
    const url = new URL(path, 'http://test');
    if (url.pathname === '/api/currencies') return reply(CURRENCIES);
    if (url.pathname === '/api/rates') return reply({ base: url.searchParams.get('base'), quote: 'TRY', points: POINTS });
    return whatIf(url.searchParams);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const value = () => document.querySelector('.result-value strong')?.textContent;
const calls = (fetch, path) => fetch.mock.calls.filter(([url]) => url.startsWith(path)).map(([url]) => url);
const pick = (label, option) => fireEvent.change(screen.getByLabelText(label), { target: { value: option } });

describe('question and answer', () => {
  it('answers the default question', async () => {
    const fetch = mockFetch();
    render(<App />);
    await waitFor(() => expect(value()).toBe('51.604\u00a0TL'));
    expect(screen.getByText(/O gün 5\.959/)).toBeTruthy();
    expect(screen.getByText(/%766,0/)).toBeTruthy();
    expect(calls(fetch, '/api/what-if')[0]).toBe('/api/what-if?amount=1000&from=USD&to=TRY&date=2020-01-02');
  });

  it('waits for typing to stop and writes the question into the URL', async () => {
    const fetch = mockFetch();
    render(<App />);
    await waitFor(() => expect(value()).toBeTruthy());
    pick('Tutar', '20');
    pick('Tutar', '2000');
    expect(screen.getByLabelText('Tutar').value).toBe('2.000');
    await waitFor(() => expect(value()).toBe('103.208\u00a0TL'));
    expect(calls(fetch, '/api/what-if')).toHaveLength(2);
    expect(window.location.search).toBe('?amount=2000&from=USD&date=2020-01-02');
  });

  it('shows the same inline error for zero and above the maximum, and asks nothing', async () => {
    const fetch = mockFetch();
    render(<App />);
    await waitFor(() => expect(value()).toBeTruthy());
    pick('Tutar', '0');
    expect(screen.getByRole('alert').textContent).toBe('Sıfırdan büyük bir tutar yazın.');
    pick('Tutar', '2000000000000');
    expect(screen.getByRole('alert').textContent).toBe('En fazla 1 trilyon yazabilirsiniz.');
    expect(document.querySelector('.result').className).toContain('is-stale');
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(calls(fetch, '/api/what-if')).toHaveLength(1);
  });

  it('loads the history once per currency, also for pounds', async () => {
    const fetch = mockFetch();
    render(<App />);
    await waitFor(() => expect(value()).toBeTruthy());
    pick('Para birimi', 'GBP');
    await screen.findByRole('heading', { name: '1 İngiliz sterlini kaç TL?' });
    await waitFor(() => expect(calls(fetch, '/api/rates')).toHaveLength(2));
    fireEvent.click(screen.getByLabelText('1 yıl'));
    pick('Para birimi', 'USD');
    await screen.findByRole('heading', { name: '1 ABD doları kaç TL?' });
    expect(calls(fetch, '/api/rates')).toHaveLength(2);
  });

  it('says so when a weekend date is moved', async () => {
    window.history.replaceState(null, '', '?date=2020-01-04');
    mockFetch((params) => answer(params, { rate_date: '2020-01-03' }));
    render(<App />);
    expect(await screen.findByText(/hafta sonuna denk geliyor/)).toBeTruthy();
    expect(screen.getByText('Hesapta kullanılan gün')).toBeTruthy();
    expect(document.querySelector('.leaf-behind').textContent).toContain('Cumartesi: kur yok');
  });

  it('offers the first day of the archive for an earlier date', async () => {
    window.history.replaceState(null, '', '?date=1999-06-15');
    mockFetch((params) => (params.get('date') < '2005-01-03'
      ? reply({ error: { code: 'before_archive', message: '', usable_date: '2005-01-03' } }, false)
      : answer(params)));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /3\sOcak\s2005 kuruyla hesapla/ }));
    await waitFor(() => expect(value()).toBe('51.604\u00a0TL'));
    expect(screen.getByLabelText('Yıl').value).toBe('2005');
    expect(document.activeElement).toBe(screen.getByLabelText('Gün'));
  });

  it('retries after a network error', async () => {
    let online = false;
    mockFetch((params) => (online ? answer(params) : Promise.reject(new TypeError('offline'))));
    render(<App />);
    const retry = await screen.findByRole('button', { name: 'Yeniden dene' });
    online = true;
    fireEvent.click(retry);
    await waitFor(() => expect(value()).toBe('51.604\u00a0TL'));
  });

  it('ignores an old response that arrives after a newer one', async () => {
    let releaseOld;
    mockFetch((params) => (params.get('date') === '2020-01-02'
      ? new Promise((resolve) => { releaseOld = () => resolve(answer(params)); })
      : answer(params, { value_now: 99 })));
    render(<App />);
    await waitFor(() => expect(releaseOld).toBeTruthy());
    pick('Gün', '3');
    await waitFor(() => expect(value()).toBe('99\u00a0TL'));
    await act(async () => releaseOld());
    expect(value()).toBe('99\u00a0TL');
  });

  it('moves through the chart with arrow keys and asks the picked day', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 300 });
    mockFetch();
    render(<App />);
    const chart = await screen.findByRole('slider');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(chart.getAttribute('aria-valuetext')).toBe('2\u00a0Ocak\u00a02020, 5,959 TL');
    fireEvent.keyDown(chart, { key: 'Home' });
    fireEvent.click(screen.getByRole('button', { name: 'Bu günle hesapla' }));
    expect(screen.getByLabelText('Yıl').value).toBe('2005');
    expect(screen.queryByRole('button', { name: 'Bu günle hesapla' })).toBeNull();
    delete HTMLElement.prototype.clientWidth;
    delete HTMLElement.prototype.clientHeight;
  });

  it('shows nothing of the old currency while the new history is pending', async () => {
    const fetch = mockFetch();
    const real = fetch.getMockImplementation();
    fetch.mockImplementation((path) => (path.startsWith('/api/rates?base=EUR') ? new Promise(() => {}) : real(path)));
    render(<App />);
    await waitFor(() => expect(document.querySelectorAll('.yearly tbody tr').length).toBe(3));
    pick('Para birimi', 'EUR');
    expect(screen.getByRole('heading', { name: '1 euro kaç TL?' })).toBeTruthy();
    expect(screen.getByText('Grafik yükleniyor…')).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(document.querySelectorAll('.yearly tbody tr')).toHaveLength(0);
  });

  it('keeps the caret before a thousands dot, so Backspace does not stick', async () => {
    mockFetch();
    render(<App />);
    const input = screen.getByLabelText('Tutar');
    // What the browser leaves after Backspace behind the 4 in "1.234|.567".
    const backspace = (text, caret) => fireEvent.input(input, { target: { value: text, selectionStart: caret, selectionEnd: caret }, inputType: 'deleteContentBackward' });
    pick('Tutar', '1234567');
    backspace('1.23.567', 4);
    expect(input.value).toBe('123.567');
    expect(input.selectionStart).toBe(3);
  });

  it.each([0, -0, 0.04])('says the rate did not change for %s percent', async (percent) => {
    mockFetch((params) => answer(params, { change_percent: percent }));
    render(<App />);
    expect(await screen.findByText(/Kur değişmedi\./)).toBeTruthy();
  });

  it.each(['no_data', 'invalid_request'])('does not blame the connection for %s', async (code) => {
    mockFetch(() => reply({ error: { code, message: '' } }, false));
    render(<App />);
    expect(await screen.findByText('Şu an hesap yapılamıyor')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Yeniden dene' })).toBeTruthy();
    expect(screen.queryByText(/İnternet/)).toBeNull();
  });
});
