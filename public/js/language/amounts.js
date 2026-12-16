export const AMOUNT = /(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?)?\b/i;

export const amountOf = (m) =>
  Math.round(parseFloat(m[1].replace(/,/g, '')) * (!m[2] ? 1 : /^k/i.test(m[2]) ? 1000 : 100000) * 100) / 100;

export function readAmount(s) {
  const m = s.match(AMOUNT);
  return m && { v: amountOf(m), raw: m[0] };
}

export const amountsIn = (s) => [...s.matchAll(new RegExp(AMOUNT, 'gi'))].map(amountOf);
