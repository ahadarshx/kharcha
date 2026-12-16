import { wordsIn } from '../language/spends.js';
import { MONTHS, roundPaise, shortDate } from '../lib/format.js';
import { DAY, daysAgo, startOfDay, timeOn } from '../lib/time.js';
import { accountById, state } from '../state.js';

export const addEntry = (o) => {
  const t = { id: state.nextId++, dir: 'out', src: 'chat', worth: null, note: '', ...o };
  state.entries.push(t);
  return t;
};

export const balanceIsNewer = (id, when, timed) => {
  const a = accountById(id);
  return !!a?.when && (timed ? when < a.when : startOfDay(when) < startOfDay(a.when));
};

export function entryTime(i) {
  if (!i.time) return i.day && +i.day !== +state.today ? timeOn(i.day, 12) : i.at || new Date(state.now);
  const d = timeOn(i.day || state.today, i.time.h, i.time.m);
  return d <= state.now ? d : i.day ? new Date(state.now) : timeOn(daysAgo(1), i.time.h, i.time.m);
}

export const movesBalance = (t, id) =>
  !!accountById(id) && !t.nobal?.includes(id) && !(accountById(id).when && t.at < accountById(id).when);

export function applyToBalance(t, sign) {
  if (movesBalance(t, t.acc))
    accountById(t.acc).bal = roundPaise(accountById(t.acc).bal + sign * (t.dir === 'in' ? t.amt : -t.amt));
  if (t.dir === 'move' && movesBalance(t, t.to))
    accountById(t.to).bal = roundPaise(accountById(t.to).bal + sign * t.amt);
}

export const removeEntry = (t) => {
  applyToBalance(t, -1);
  state.entries = state.entries.filter((x) => x !== t);
};

export const snapshot = () => ({ bal: Object.fromEntries(state.accounts.map((a) => [a.id, a.bal])) });

export function findRepeats() {
  const out = [],
    l = [...state.entries].sort((a, b) => a.id - b.id).slice(-80);
  l.forEach((b, n) => {
    const a = l
      .slice(0, n)
      .find(
        (x) =>
          x.amt === b.amt &&
          x.dir === b.dir &&
          x.acc === b.acc &&
          Math.abs(x.at - b.at) < 2 * DAY &&
          wordsIn(x.merchant)[0] === wordsIn(b.merchant)[0],
      );
    if (a) out.push(b);
  });
  return out;
}

export const alreadySaved = (i) =>
  state.entries.some(
    (t) =>
      (i.ref && t.ref === i.ref) ||
      (t.amt === i.amt &&
        t.dir === i.dir &&
        (!i.acc || t.acc === i.acc) &&
        Math.abs(t.at - i.at) < 1.5 * DAY &&
        t.src !== 'chat' &&
        i.src !== 'screenshot'),
  );

const searchText = (t) =>
  `${t.merchant} ${t.cat} ${t.acc} ${t.to || ''} ${t.note} ${t.amt} ${shortDate(t.at)} ${MONTHS[t.at.getMonth()]} ${t.at.getFullYear()}`.toLowerCase();

export const matchesSearch = (t, q) =>
  q
    .toLowerCase()
    .replace(/[₹,]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => searchText(t).includes(w));
