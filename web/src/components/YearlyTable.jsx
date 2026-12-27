import { formatChange, formatRate } from '../format.js';

export default function YearlyTable({ points }) {
  // A plain loop: Map.groupBy is missing in Safari before 17.4.
  const byYear = new Map();
  for (const point of points) {
    const year = point.date.slice(0, 4);
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(point);
  }
  const years = [...byYear].reverse();
  // Without points it is invisible but keeps its place, so the page does not jump.
  return (
    <details className={`yearly${points.length ? '' : ' is-waiting'}`}>
      <summary>Yıllara göre tablo</summary>
      <table>
        <thead><tr><th scope="col">Yıl</th><th scope="col">İlk kur</th><th scope="col">Son kur</th><th scope="col">Yıl içi değişim</th></tr></thead>
        <tbody>
          {years.map(([year, list]) => {
            const first = list[0].rate;
            const last = list.at(-1).rate;
            return (
              <tr key={year}>
                <th scope="row">{year}</th>
                <td>{formatRate(first)}</td>
                <td>{formatRate(last)}</td>
                <td>{formatChange((last / first - 1) * 100)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
