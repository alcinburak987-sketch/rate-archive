import { describe, expect, it } from 'vitest';
import { readQuestion } from './question.js';

describe('question in the URL', () => {
  it.each(['1e21', '1e-7', '1000000000000000', '-5', '0', '12.345', '0x10', 'abc'])('ignores the amount %s', (amount) => {
    expect(readQuestion(`?amount=${amount}`).amountText).toBe('1.000');
  });

  it('accepts plain decimals up to the maximum', () => {
    expect(readQuestion('?amount=1234.5').amountText).toBe('1.234,5');
    expect(readQuestion('?amount=1000000000000').amountText).toBe('1.000.000.000.000');
  });

  it.each(['2020-02-31', '2021-02-29', '2020-13-01', '2020-1-1'])('ignores the date %s', (date) => {
    expect(readQuestion(`?date=${date}`).date).toBe('2020-01-02');
  });

  it('keeps a real leap day', () => {
    expect(readQuestion('?date=2024-02-29').date).toBe('2024-02-29');
  });
});
