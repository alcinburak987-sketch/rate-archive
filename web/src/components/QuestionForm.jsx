import { useEffect, useLayoutEffect, useRef } from 'react';
import { MONTHS, formatAmountInput, yearSuffix } from '../format.js';
import { amountError } from '../question.js';

const FIRST_YEAR = 2005;

// Shows the chosen value as text; the real select lies on top of it, invisible.
function Slot({ label, id, value, options, onChange, selectRef }) {
  return (
    <span className="slot">
      <span>{options.find(([option]) => option === value)?.[1] ?? value}</span>
      <select id={id} name={id} aria-label={label} ref={selectRef} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
      </select>
    </span>
  );
}

// The amount field is only as wide as its text.
function fitToText(input, ruler) {
  if (!ruler) return;   // no canvas in the test environment
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(input);
  ruler.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  input.style.width = `calc(${Math.ceil(ruler.measureText(input.value || '0').width)}px + 0.7em)`;
}

export default function QuestionForm({ date, amountText, from, currencies, dayRef, onDateChange, onAmountChange, onFromChange }) {
  const amountRef = useRef(null);
  const ruler = useRef(null);
  const [year, month, day] = date.split('-').map(Number);
  const error = amountError(amountText);

  const lastYear = new Date().getFullYear();
  const years = Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => lastYear - i);
  if (!years.includes(year)) years.push(year);   // a linked date may be outside the archive
  years.sort((a, b) => b - a);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  function changeDate(y, m, d) {
    const safeDay = Math.min(d, daysInMonth(y, m));   // 31 January to February gives the last day
    onDateChange([y, String(m).padStart(2, '0'), String(safeDay).padStart(2, '0')].join('-'));
  }

  // Adding thousand separators moves characters, so the caret is put back
  // before the same number of digits as before.
  function changeAmount(event) {
    const input = event.target;
    const digitsAfterCaret = input.value.slice(input.selectionStart).replace(/\./g, '').length;
    input.value = formatAmountInput(input.value);
    let caret = input.value.length;
    for (let left = digitsAfterCaret; left > 0 && caret > 0; caret -= 1) if (input.value[caret - 1] !== '.') left -= 1;
    // Stay before a dot, or the next Backspace would delete the dot, which comes back.
    // The Delete key goes the other way, so it stays behind the dot.
    if (event.nativeEvent.inputType !== 'deleteContentForward' && input.value[caret - 1] === '.') caret -= 1;
    input.setSelectionRange(caret, caret);
    onAmountChange(input.value);
  }

  useLayoutEffect(() => {
    ruler.current ??= document.createElement('canvas').getContext('2d');
    fitToText(amountRef.current, ruler.current);
  }, [amountText]);

  useEffect(() => {
    const fit = () => fitToText(amountRef.current, ruler.current);
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const names = currencies.map((c) => [c.code, c.name]);

  return (
    <form className="question" aria-label="Sorunuz" onSubmit={(event) => event.preventDefault()}>
      <span className="phrase">
        <Slot label="Gün" id="day" selectRef={dayRef} value={day}
          options={Array.from({ length: daysInMonth(year, month) }, (_, i) => [i + 1, String(i + 1)])}
          onChange={(value) => changeDate(year, month, Number(value))} />{' '}
        <Slot label="Ay" id="month" value={month} options={MONTHS.map((name, i) => [i + 1, name])}
          onChange={(value) => changeDate(year, Number(value), day)} />{' '}
        <Slot label="Yıl" id="year" value={year} options={years.map((y) => [y, String(y)])}
          onChange={(value) => changeDate(Number(value), month, day)} />
        <span>{yearSuffix(year)}</span>
      </span>{' '}
      <span className="phrase can-wrap">
        <input ref={amountRef} id="amount" name="amount" className="slot-input" type="text" inputMode="decimal"
          autoComplete="off" maxLength={17} aria-label="Tutar" aria-describedby="amount-error"
          aria-invalid={Boolean(error)} value={amountText} onChange={changeAmount} />{' '}
        <Slot label="Para birimi" id="currency" value={from} options={names.length ? names : [[from, from]]} onChange={onFromChange} />
      </span>{' '}
      <span className="phrase">alsaydım</span> <span className="phrase">bugün kaç TL ederdi?</span>
      <span className="field-error" id="amount-error" role="alert" hidden={!error}>{error}</span>
    </form>
  );
}
