import { useEffect, useRef, useState } from 'react';
import { getCurrencies, getRates, getWhatIf } from './dataSource.js';
import Answer from './components/Answer.jsx';
import QuestionForm from './components/QuestionForm.jsx';
import RateHistory from './components/RateHistory.jsx';
import SiteFooter from './components/SiteFooter.jsx';
import SiteHeader from './components/SiteHeader.jsx';
import { parseAmount } from './format.js';
import { amountError, readQuestion, writeQuestion } from './question.js';
import { useDebounced } from './useDebounced.js';
import { useRequest } from './useRequest.js';

export default function App() {
  const [start] = useState(() => readQuestion(window.location.search));
  const [amountText, setAmountText] = useState(start.amountText);
  const [from, setFrom] = useState(start.from);
  const [date, setDate] = useState(start.date);
  const [range, setRange] = useState(start.range);
  const [attempt, setAttempt] = useState(0);   // goes up on "Yeniden dene"
  const dayRef = useRef(null);
  const historyCache = useRef(new Map());

  const currencies = useRequest(`currencies ${attempt}`, getCurrencies).data ?? [];
  // A link may name a currency the archive does not have.
  const base = currencies.length && !currencies.some((c) => c.code === from) ? 'USD' : from;
  const nameOf = (code) => currencies.find((c) => c.code === code)?.name ?? code;

  // Typing waits 250 ms; the other fields ask at once.
  const askedText = useDebounced(amountText, 250);
  const amount = parseAmount(askedText);
  const canAsk = !amountError(amountText) && !amountError(askedText);
  const answer = useRequest(
    canAsk ? `${amount} ${base} ${date} ${attempt}` : null,
    (signal) => getWhatIf({ amount, from: base, date }, signal),
  );

  // The whole history is loaded once per currency; ranges are filtered in the browser.
  const history = useRequest(`${base} ${attempt}`, async (signal) => {
    const cached = historyCache.current.get(base);
    if (cached) return { base, points: cached };
    const { points } = await getRates({ base, start: '2005-01-01', end: '2099-12-31' }, signal);
    historyCache.current.set(base, points);
    return { base, points };
  });
  // Right after a currency change the last result is still the old currency's: do not show it.
  const points = !history.error && history.data?.base === base ? history.data.points : null;

  useEffect(() => {
    if (!amountError(askedText)) writeQuestion({ amount: parseAmount(askedText), from: base, date, range });
  }, [askedText, base, date, range]);

  // Used by the buttons that pick a day. The pressed button may disappear,
  // so focus moves to the question and the page scrolls back to it.
  function askDate(newDate) {
    setDate(newDate);
    const day = dayRef.current;
    day.focus({ preventScroll: true });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    day.form.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth' });
  }

  function retry() {
    setAttempt(attempt + 1);
    dayRef.current.focus({ preventScroll: true });
  }

  return (
    <>
      <SiteHeader />
      <main>
        <QuestionForm
          date={date} amountText={amountText} from={base} currencies={currencies} dayRef={dayRef}
          onDateChange={setDate} onAmountChange={setAmountText} onFromChange={setFrom}
        />
        <Answer
          answer={answer} date={date} stale={Boolean(amountError(amountText))} nameOf={nameOf} currency={nameOf(base)}
          latest={points?.at(-1)} onAskDate={askDate} onRetry={retry}
        />
        <RateHistory
          title={`1 ${nameOf(base)} kaç TL?`} points={points} failed={!history.loading && Boolean(history.error)}
          date={date} range={range} onRangeChange={setRange} onAskDate={askDate}
        />
      </main>
      <SiteFooter />
    </>
  );
}
