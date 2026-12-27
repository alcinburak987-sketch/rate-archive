import { useLayoutEffect, useRef, useState } from 'react';
import { formatDate, formatMonthYear, formatRate, formatWeekday } from '../format.js';

const SPACE = '\u00a0';

// One tear-off leaf. Without a date it is blank (loading); without a rate the day has none.
function Leaf({ date, rate, currency, failed, torn, onTorn }) {
  const blank = !date;
  const kind = blank ? ' is-blank' : rate ? '' : ' has-no-rate';
  return (
    <div className={`leaf${kind}${torn ? ' is-torn' : ''}`} aria-hidden={torn || undefined} onAnimationEnd={onTorn}>
      <p className="leaf-month">{blank ? SPACE : formatMonthYear(date)}</p>
      <p className="leaf-day">{blank ? SPACE : Number(date.slice(8))}</p>
      <p className="leaf-weekday">{blank ? SPACE : formatWeekday(date)}</p>
      <p className="leaf-rate">
        {blank ? SPACE : rate ? `1 ${currency}` : failed ? 'Kur' : 'Bu gün için'}
        <b>{blank ? SPACE : rate ? `${formatRate(rate)} TL` : failed ? 'alınamadı' : 'kur yok'}</b>
      </p>
    </div>
  );
}

export default function CalendarLeaf({ chosen, caption, behind, hidden, ...leaf }) {
  const previous = useRef(leaf);
  const [torn, setTorn] = useState(null);

  // When the day changes, the old leaf stays on top for a moment and tears off.
  useLayoutEffect(() => {
    const old = previous.current;
    if (old.date && old.date !== leaf.date) setTorn(old);
    previous.current = leaf;
  });

  return (
    <figure className={`leaf-figure${chosen ? ' is-chosen' : ''}`} hidden={hidden}>
      {behind && <div className="leaf-behind">{`${formatDate(behind).replace(/\s\d{4}$/, '')} ${formatWeekday(behind)}: kur yok`}</div>}
      <Leaf {...leaf} />
      <figcaption>{caption ?? SPACE}</figcaption>
      {torn && <Leaf key={torn.date} {...torn} torn onTorn={() => setTorn(null)} />}
    </figure>
  );
}
