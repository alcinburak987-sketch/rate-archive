import { describe, expect, it } from 'vitest';
import {
  formatAmountInput, formatChange, formatDate, formatInWords, formatMoney, formatRate, parseAmount, yearSuffix,
} from './format.js';

describe('Turkish formatting', () => {
  it('writes numbers with dot thousands and comma decimals', () => {
    expect(formatMoney(51604)).toBe('51.604');
    expect(formatMoney(5973.5)).toBe('5.973,50');
    expect(formatRate(5.959)).toBe('5,959');
    expect(formatChange(766)).toBe('+%766,0');
    expect(formatChange(-3.25)).toBe('−%3,3');
    expect(formatInWords(51_604_000_000)).toBe('51,6 milyar');
    expect(formatInWords(51604)).toBeNull();
  });

  it('writes long dates that do not wrap', () => {
    expect(formatDate('2020-01-02')).toBe('2\u00a0Ocak\u00a02020');
  });

  it('picks the year suffix by how the year is read', () => {
    expect([2020, 2005, 2006, 2010, 2000, 2026].map(yearSuffix))
      .toEqual(['’de', '’te', '’da', '’da', '’de', '’da']);
  });

  it('formats and parses the typed amount', () => {
    expect(formatAmountInput('1234567,899')).toBe('1.234.567,89');
    expect(formatAmountInput('1000000000000')).toBe('1.000.000.000.000');
    expect(parseAmount('1.000,5')).toBe(1000.5);
    expect(parseAmount('')).toBe(0);
  });
});
