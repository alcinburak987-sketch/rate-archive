// The same calculation as rate_archive/what_if.py, for the live site without a server.
// tests/what_if_cases.json is checked against both, so they cannot drift apart.
//
// Money is counted in whole numbers (BigInt), because 1.005 * 100 is
// 100.49999999999999 in ordinary JavaScript numbers and would round the wrong way.
const DIGITS = 6;
const SCALE = 10n ** BigInt(DIGITS);

// "5.959" becomes 5959000n: the number without its decimal point.
function toUnits(text) {
  const [whole, fraction = ''] = String(text).split('.');
  if (fraction.length > DIGITS) throw new RangeError(`Too many decimals: ${text}`);
  return BigInt(whole + fraction.padEnd(DIGITS, '0'));
}

// Whole-number division that rounds a half away from zero, like ROUND_HALF_UP in Python.
function divide(top, bottom) {
  const size = top < 0n ? -top : top;
  const rounded = (size * 2n + bottom) / (bottom * 2n);
  return top < 0n ? -rounded : rounded;
}

export function whatIf(amount, rateThen, rateNow) {
  const [money, before, after] = [amount, rateThen, rateNow].map(toUnits);
  const cents = (rate) => Number(divide(money * rate * 100n, SCALE * SCALE)) / 100;
  return {
    value_then: cents(before),
    value_now: cents(after),
    change_percent: Number(divide((after - before) * 1000n, before)) / 10,
  };
}
