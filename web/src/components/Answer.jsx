import CalendarLeaf from './CalendarLeaf.jsx';
import { formatDate, formatDecimal, formatInWords, formatMoney, formatWeekday, isWeekend } from '../format.js';

function Result({ data }) {
  const value = formatMoney(data.value_now);
  const words = formatInWords(data.value_now);
  const times = data.rate_now / data.rate_then;
  const direction = data.change_percent < 0 ? 'azaldı' : 'arttı';
  const unchanged = Math.abs(data.change_percent) < 0.05;   // would be written as 0,0
  return (
    <>
      <p className="result-value">
        {/* --chars lets the CSS shrink a long number so it stays on one line */}
        <strong style={{ '--chars': value.length + 3 }}>{`${value}\u00a0TL`}</strong>
        {words ? `ederdi, yani yaklaşık ${words} TL.` : 'ederdi.'}
      </p>
      <p className="result-detail">
        {`O gün ${formatMoney(data.value_then)}\u00a0TL ediyordu.`}<br />
        {unchanged ? 'Kur değişmedi.' : `Kur %${formatDecimal(Math.abs(data.change_percent))}\u00a0${direction}${times >= 2 ? `, ${formatDecimal(times)} katına çıktı` : ''}.`}
      </p>
      {data.rate_date !== data.requested_date && (
        <p className="result-notice">
          {`${formatDate(data.requested_date)} ${isWeekend(data.requested_date) ? 'hafta sonuna denk geliyor, o gün kur yok.' : 'için yayımlanmış kur yok.'} Hesapta bir önceki iş gününün kuru kullanıldı: ${formatDate(data.rate_date)} ${formatWeekday(data.rate_date)}.`}
        </p>
      )}
      <p className="result-note">Enflasyon hesaba katılmadı. Sonuç yalnızca kur değişimini gösterir, paranın alım gücünü göstermez.</p>
    </>
  );
}

const outOfArchive = (error) =>
  (error.code === 'before_archive' || error.code === 'after_archive') && Boolean(error.usable_date);

function Problem({ error, date, onAskDate, onRetry }) {
  if (!outOfArchive(error)) {
    // The server answered, so the connection is not the problem.
    const ours = error.code === 'no_data' || error.code.startsWith('invalid_');
    return (
      <>
        <p className="result-title">{ours ? 'Şu an hesap yapılamıyor' : 'Kurlara şu an ulaşılamıyor'}</p>
        <p>{ours ? 'Sorun sizden kaynaklanmıyor. Biraz sonra yeniden deneyin.' : 'Yazdıklarınız silinmedi. İnternet bağlantınızı kontrol edip yeniden deneyin.'}</p>
        <button type="button" className="button" onClick={onRetry}>Yeniden dene</button>
      </>
    );
  }
  const usable = formatDate(error.usable_date);
  const before = error.code === 'before_archive';
  return (
    <>
      <p className="result-title">{before ? `Arşivdeki ilk kur ${usable} tarihli` : `Arşivdeki son kur ${usable} tarihli`}</p>
      <p>
        {before
          ? 'Daha eski bir gün için hesap yapılamıyor. Liradan 1 Ocak 2005’te altı sıfır atıldı, arşivdeki kurlar yeni lirayla başlıyor.'
          : `${formatDate(date)} için henüz kur yok. Daha önceki bir gün seçin.`}
      </p>
      <button type="button" className="button" onClick={() => onAskDate(error.usable_date)}>{`${usable} kuruyla hesapla`}</button>
    </>
  );
}

export default function Answer({ answer, date, stale, nameOf, currency, latest, onAskDate, onRetry }) {
  const { data, error, loading } = answer;
  // While reloading, an old answer stays (dimmed). An old error does not.
  const showData = Boolean(data);
  const showError = !loading && Boolean(error);
  const moved = showData && data.rate_date !== data.requested_date;

  let thenLeaf = {};
  let nowLeaf = {};
  let content = null;
  if (showData) {
    const name = nameOf(data.base);
    thenLeaf = { date: data.rate_date, rate: data.rate_then, currency: name, caption: moved ? 'Hesapta kullanılan gün' : 'Sorduğunuz gün', behind: moved ? data.requested_date : null };
    nowLeaf = { date: data.latest_date, rate: data.rate_now, currency: name, caption: 'Arşivdeki son gün' };
    content = <Result data={data} />;
  } else if (showError) {
    thenLeaf = { date, caption: 'Sorduğunuz gün', failed: !outOfArchive(error) };
    // Without an answer, the newest rate comes from the history, which may arrive later.
    nowLeaf = latest
      ? { date: latest.date, rate: latest.rate, currency, caption: 'Arşivdeki son gün' }
      : { hidden: true };
    content = <Problem error={error} date={date} onAskDate={onAskDate} onRetry={onRetry} />;
  } else if (loading) {
    content = <p className="result-title">Kurlar yükleniyor…</p>;
  }
  const empty = content === null;   // nothing was asked yet: the amount in the link is not valid

  return (
    <section className={`answer${moved ? ' has-leaf-behind' : ''}`} aria-label="Cevap" aria-busy={loading}>
      {empty ? <figure className="leaf-figure is-chosen" /> : <CalendarLeaf chosen {...thenLeaf} />}
      <div className={`result${stale || (loading && showData) ? ' is-stale' : ''}`} aria-live="polite">{content}</div>
      {empty ? <figure className="leaf-figure" /> : <CalendarLeaf {...nowLeaf} />}
    </section>
  );
}
