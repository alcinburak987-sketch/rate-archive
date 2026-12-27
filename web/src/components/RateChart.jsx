import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { niceTicks, thin, timeTicks } from '../chartMath.js';
import { formatDate, formatRate } from '../format.js';

const LABEL_WIDTH = 96;
const time = (iso) => Date.parse(iso);

// Everything that does not depend on the crosshair: scales, ticks, paths and labels.
function layout(points, chosenDate, width, height) {
  const box = { left: 0, right: width - 44, top: 34, bottom: height - 30 };
  const start = time(points[0].date);
  const end = time(points.at(-1).date);
  const rates = points.map((p) => p.rate);
  const low = Math.min(...rates);
  const high = Math.max(...rates);
  const yTicks = niceTicks(low < high * 0.4 ? 0 : low, high);
  const x = (iso) => (end === start ? box.right : box.left + ((time(iso) - start) / (end - start)) * (box.right - box.left));
  const y = (rate) => box.bottom - ((rate - yTicks[0]) / (yTicks.at(-1) - yTicks[0])) * (box.bottom - box.top);

  const xTicks = timeTicks(start, end, width / 74)
    .map(({ at, label }) => ({ label, position: box.left + ((at - start) / (end - start)) * (box.right - box.left) }))
    .filter(({ position }) => position <= box.right - 16);

  const path = (list) => `M${thin(list, width).map((p) => `${x(p.date).toFixed(1)},${y(p.rate).toFixed(1)}`).join('L')}`;
  const chosen = chosenDate >= points[0].date && chosenDate <= points.at(-1).date ? points.findLast((p) => p.date <= chosenDate) : null;
  const split = chosen ? points.indexOf(chosen) : 0;

  // Label position: above every part of the line that runs under the text.
  const clearAbove = (from, to, y0) => points.reduce((top, p) => {
    const px = x(p.date);
    return px >= from && px <= to ? Math.min(top, y(p.rate)) : top;
  }, y0) - 14;

  const last = points.at(-1);
  const lastLabelY = clearAbove(x(last.date) - LABEL_WIDTH, x(last.date), y(last.rate)) + 4;

  let mark = null;
  if (chosen && chosen !== last) {
    const cx = x(chosen.date);
    const cy = y(chosen.rate);
    const anchor = cx < 130 ? 'start' : 'end';
    const labelY = clearAbove(anchor === 'start' ? cx : cx - LABEL_WIDTH, anchor === 'start' ? cx + LABEL_WIDTH : cx, cy);
    const lifted = cy - labelY > 20;   // the rule then reaches up to the label
    const farFromEnd = box.right - cx > 150 || cy - y(last.rate) > 48;
    mark = { point: chosen, cx, cy, anchor, labelY, ruleTop: lifted ? labelY + 5 : cy, labelled: farFromEnd };
  }

  return {
    box, start, end, x, y, yTicks, xTicks, last, lastLabelY, mark,
    beforePath: split > 0 ? path(points.slice(0, split + 1)) : null,
    linePath: path(points.slice(split)),
  };
}

// Binary search for the point closest to the pointer.
function nearestIndex(points, at) {
  let from = 0;
  let to = points.length - 1;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (time(points[middle].date) < at) from = middle + 1; else to = middle;
  }
  return from > 0 && at - time(points[from - 1].date) < time(points[from].date) - at ? from - 1 : from;
}

export default function RateChart({ points, chosenDate, activeDate, label, onActive, onUse }) {
  const holder = useRef(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });

  // The SVG is drawn in real pixels, so it is measured again when the box changes.
  useLayoutEffect(() => {
    const element = holder.current;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const chart = useMemo(() => layout(points, chosenDate, width, height), [points, chosenDate, width, height]);
  const { box, start, end, x, y, yTicks, xTicks, last, lastLabelY, mark } = chart;
  const activeIndex = activeDate ? points.findIndex((p) => p.date === activeDate) : -1;
  const active = points[activeIndex];
  const spoken = active ?? last;

  const select = (index) => onActive(points[Math.max(0, Math.min(points.length - 1, index))].date);

  function point(event) {
    const share = (event.clientX - event.currentTarget.getBoundingClientRect().left - box.left) / (box.right - box.left);
    select(nearestIndex(points, start + share * (end - start)));
  }

  function press(event) {
    const current = activeIndex < 0 ? points.length - 1 : activeIndex;
    const page = Math.max(20, Math.round(points.length / 20));
    const moves = { ArrowLeft: current - 1, ArrowRight: current + 1, ArrowDown: current - 1, ArrowUp: current + 1, PageDown: current - page, PageUp: current + page, Home: 0, End: points.length - 1 };
    if (event.key in moves) { event.preventDefault(); select(moves[event.key]); }
    if (event.key === 'Enter' && active) onUse(active.date);
  }

  return (
    <div className="chart" ref={holder}>
      <svg
        viewBox={`0 0 ${width} ${height}`} tabIndex={0} role="slider"
        aria-label={`${label}. Ok tuşlarıyla gün seçin, Enter’a basıp o günle hesaplayın.`}
        aria-valuemin={0} aria-valuemax={points.length - 1}
        aria-valuenow={active ? activeIndex : points.length - 1}
        aria-valuetext={`${formatDate(spoken.date)}, ${formatRate(spoken.rate)} TL`}
        onPointerMove={point} onPointerDown={point} onKeyDown={press}
      >
        {yTicks.map((value) => (
          <g key={value}>
            <line className="grid" x1={box.left} x2={box.right} y1={y(value)} y2={y(value)} />
            <text className="tick" x={width} y={y(value) + 5} textAnchor="end">{String(value).replace('.', ',')}</text>
          </g>
        ))}
        {xTicks.map(({ position, label: text }) => (
          <text key={position} className="tick" x={position} y={height - 6} textAnchor={position < 18 ? 'start' : 'middle'}>{text}</text>
        ))}
        {chart.beforePath && <path className="rate-line is-before" d={chart.beforePath} />}
        <path className="rate-line" d={chart.linePath} />
        <circle className="dot" cx={x(last.date)} cy={y(last.rate)} r={5} />
        <text className="point-label" x={x(last.date) - 10} y={lastLabelY} textAnchor="end">{`${formatRate(last.rate)} TL`}</text>
        {mark && (
          <>
            <line className="chosen-rule" x1={mark.cx} x2={mark.cx} y1={mark.ruleTop} y2={box.bottom} />
            <circle className="dot is-chosen" cx={mark.cx} cy={mark.cy} r={6} />
            {mark.labelled && (
              <>
                <text className="point-label" x={mark.cx} y={mark.labelY - 20} textAnchor={mark.anchor}>{formatDate(mark.point.date)}</text>
                <text className="point-label" x={mark.cx} y={mark.labelY} textAnchor={mark.anchor}>{`${formatRate(mark.point.rate)} TL`}</text>
              </>
            )}
          </>
        )}
        {active && (
          <g>
            <line className="crosshair" x1={x(active.date)} x2={x(active.date)} y1={box.top} y2={box.bottom} />
            <circle className="dot" cx={x(active.date)} cy={y(active.rate)} r={5} />
          </g>
        )}
      </svg>
    </div>
  );
}
