export class ApiError extends Error {
  constructor(code, usableDate) {
    super(code);
    this.code = code;
    this.usable_date = usableDate;
  }
}

async function request(path, signal) {
  let response;
  let body;
  try {
    response = await fetch(path, { signal });
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('unavailable');
  }
  if (!response.ok) throw new ApiError(body?.error?.code ?? 'unavailable', body?.error?.usable_date);
  return body;
}

export function getCurrencies(signal) {
  return request('/api/currencies', signal);
}

export function getRates({ base, quote = 'TRY', start, end }, signal) {
  return request(`/api/rates?${new URLSearchParams({ base, quote, start, end })}`, signal);
}

export function getWhatIf({ amount, from, to = 'TRY', date }, signal) {
  return request(`/api/what-if?${new URLSearchParams({ amount, from, to, date })}`, signal);
}
