import { useMemo, useRef, useState } from 'react';
import RateChart from './RateChart.jsx';
import YearlyTable from './YearlyTable.jsx';
import { pointsInRange } from '../chartMath.js';
import { formatDate, formatRate } from '../format.js';

const RANGE_LABELS = { all: 'Tümü', since: 'Seçilen günden beri', '5y': '5 yıl', '1y': '1 yıl' };

export default function RateHistory({ title, points, failed, date, range, onRangeChange, onAskDate }) {
  const [activeDate, setActiveDate] = useState(null);   // the day under the crosshair
  const plotRef = useRef(null);
  const series = useMemo(() => (points ? pointsInRange(points, range, date) : null), [points, range, date]);
  const active = series?.find((point) => point.date === activeDate);

  function askDate(newDate) {
    setActiveDate(null);   // the red mark takes over from the crosshair
    onAskDate(newDate);
  }

  function showAll() {
    onRangeChange('all');
    plotRef.current?.scrollIntoView?.({ block: 'nearest' });
  }

  let message = null;
  if (failed) message = <p>Kurlar alınamadığı için grafik çizilemedi.</p>;
  else if (!series) message = <p>Grafik yükleniyor…</p>;
  else if (!series.length) {
    message = (
      <>
        <p>Bu tarih aralığında yayımlanmış kur yok.</p>
        <button type="button" className="button" onClick={showAll}>Tüm yılları göster</button>
      </>
    );
  }

  return (
    <section className="history" aria-labelledby="history-title">
      <div className="history-head">
        <h2 id="history-title">{title}</h2>
        <fieldset className="ranges">
          <legend className="visually-hidden">Grafikte gösterilen süre</legend>
          {Object.entries(RANGE_LABELS).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="range" value={value} checked={range === value} onChange={() => onRangeChange(value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className="readout">
        {Boolean(series?.length) && !active && 'Bir günün kuru için grafiğe dokunun.'}
        {active && (
          <>
            <span><b>{`${formatRate(active.rate)} TL`}</b>{` ${formatDate(active.date)}`}</span>
            <button type="button" className="button" onClick={() => askDate(active.date)}>Bu günle hesapla</button>
          </>
        )}
      </div>
      <div className="plot" ref={plotRef}>
        {message
          ? <div className="plot-message">{message}</div>
          : <RateChart points={series} chosenDate={date} activeDate={active?.date} label={title} onActive={setActiveDate} onUse={askDate} />}
      </div>
      {!failed && <YearlyTable points={points ?? []} />}
    </section>
  );
}
