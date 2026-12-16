import { state } from '../state.js';

export function accountWords() {
  const w = {};
  for (const a of state.accounts) {
    const n = a.id.toLowerCase();
    w[n] = a.id;
    w[n.split(/\s+/)[0]] = a.id;
    if (/\bbob\b|baroda/.test(n)) Object.assign(w, { bob: a.id, baroda: a.id });
  }
  return w;
}

export const escapeRegExp = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const accountsIn = (s) => [
  ...new Set(
    Object.entries(accountWords())
      .filter(([w]) => new RegExp(`\\b${escapeRegExp(w)}\\b`).test(s))
      .map(([, id]) => id),
  ),
];
