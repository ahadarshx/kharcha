import { round500 } from '../lib/format.js';
import { DAY, addMonths, inRange, startOfDay } from '../lib/time.js';
import { EVERYDAY, state } from '../state.js';

export const sumOf = (list) => list.reduce((s, t) => s + t.amt, 0);

export const isSalary = (t) =>
  t.dir === 'in' && t.cat === 'Income' && (/salary/i.test(t.merchant) || t.amt >= 10000);

export function tick(now = new Date()) {
  state.now = now;
  state.today = startOfDay(state.now);
  const pay = state.entries
    .filter((t) => isSalary(t) && t.at <= state.now && state.now - t.at < 40 * DAY)
    .sort((a, b) => b.at - a.at)[0];
  const start = pay ? startOfDay(pay.at) : new Date(state.today.getFullYear(), state.today.getMonth(), 1);
  state.cycle = { start, end: addMonths(start, 1) };
  state.lastCycle = { start: addMonths(start, -1), end: start };
  state.last30 = { start: new Date(+state.today - 29 * DAY), end: new Date(+state.today + DAY) };
}

export function upcomingBills() {
  const seen = new Map();
  for (const t of state.entries)
    if (
      t.dir === 'out' &&
      ['Bills', 'Subscriptions', 'Rent'].includes(t.cat) &&
      state.now - t.at < 45 * DAY
    ) {
      const k = t.merchant.toLowerCase();
      if (!seen.has(k) || seen.get(k).at < t.at) seen.set(k, t);
    }
  return [...seen.values()]
    .filter((t) => state.now - t.at >= 25 * DAY)
    .map((t) => [t.merchant, t.cat, t.amt, addMonths(t.at, 1)])
    .filter(([, , , due]) => due < state.cycle.end)
    .sort((a, b) => a[3] - b[3]);
}

export const everydaySpends = (r) =>
  state.entries.filter((t) => inRange(t, r) && t.dir === 'out' && EVERYDAY.has(t.cat));

export function moneySummary() {
  const avail = state.accounts.reduce((s, a) => s + a.bal, 0);
  const cyc = state.entries.filter((t) => inRange(t, state.cycle));
  const saved = sumOf(cyc.filter((t) => t.cat === 'Savings'));
  const pending =
    state.profile.saveAfter && state.cycle.start <= new Date(state.profile.saveAfter)
      ? 0
      : Math.max(0, state.saveGoal - saved);
  const due = upcomingBills();
  const billsDue = due.reduce((s, b) => s + b[2], 0);
  const daysLeft = Math.max(1, Math.round((state.cycle.end - state.today) / DAY));
  const perDay = Math.max(0, Math.floor((avail - pending - billsDue) / daysLeft));
  const todaySpent = sumOf(everydaySpends({ start: state.today, end: new Date(+state.today + DAY) }));
  const elapsed = Math.round((state.today - state.cycle.start) / DAY);
  const pace = elapsed
    ? Math.round(sumOf(everydaySpends({ start: state.cycle.start, end: state.today })) / elapsed)
    : 0;
  const short = Math.max(0, Math.round(pending - (avail - billsDue - todaySpent - pace * (daysLeft - 1))));
  return {
    avail,
    saved,
    pending,
    bills: due,
    billsDue,
    daysLeft,
    perDay,
    todaySpent,
    elapsed,
    pace,
    short,
    spent: sumOf(cyc.filter((t) => t.dir === 'out' && t.cat !== 'Savings')),
    left: Math.max(0, Math.floor(perDay - todaySpent)),
    keepTo: Math.max(0, Math.floor((avail - billsDue - pending - todaySpent) / Math.max(1, daysLeft - 1))),
  };
}

export const spendByCategory = (r) =>
  state.entries
    .filter((t) => inRange(t, r) && t.dir === 'out' && t.cat !== 'Savings')
    .reduce((m, t) => ((m[t.cat] = (m[t.cat] || 0) + t.amt), m), {});

function cumulative(r, days) {
  let s = 0;
  return Array.from(
    { length: days },
    (_, i) =>
      (s += sumOf(
        everydaySpends({ start: new Date(+r.start + i * DAY), end: new Date(+r.start + (i + 1) * DAY) }),
      )),
  );
}

export function spendTrend() {
  const len = Math.round((state.cycle.end - state.cycle.start) / DAY),
    el = Math.min(len, Math.round((state.today - state.cycle.start) / DAY) + 1);
  const now = cumulative(state.cycle, el),
    last = cumulative(state.lastCycle, len);
  const was = last[Math.min(el, len) - 1];
  return { now, last, len, el, pct: was ? Math.round((now[el - 1] / was - 1) * 100) : null };
}

export const spentInCategory = (c, r = state.cycle) =>
  sumOf(
    state.entries.filter(
      (t) => inRange(t, r) && t.cat === c && (c === 'Income' ? t.dir === 'in' : t.dir !== 'in'),
    ),
  );

export function monthlyFigures() {
  const pay = state.entries
    .filter((t) => t.dir === 'in' && /salary/i.test(t.merchant) && state.now - t.at < 45 * DAY)
    .sort((a, b) => b.at - a.at)[0];
  const seen = new Map();
  state.entries
    .filter(
      (t) =>
        t.dir === 'out' && ['Bills', 'Subscriptions', 'Rent'].includes(t.cat) && state.now - t.at < 35 * DAY,
    )
    .sort((a, b) => a.at - b.at)
    .forEach((t) => seen.set(t.merchant.toLowerCase(), t.amt));
  const known = [...seen.values()].reduce((x, y) => x + y, 0);
  const income = pay?.amt || state.profile.salary || 0,
    fixed = known || state.profile.fixed != null ? Math.max(known, state.profile.fixed || 0) : null;

  const all = state.entries.filter((t) => t.dir === 'out' && EVERYDAY.has(t.cat) && t.at <= state.now),
    first = Math.min(...all.map((t) => +startOfDay(t.at))),
    days = all.length ? Math.round((state.today - first) / DAY) + 1 : 0;
  const usual =
    days >= 14 ? Math.round((sumOf(everydaySpends(state.last30)) / Math.min(days, 30)) * 30) : null;
  return { income, fixed, usual, save: state.saveGoal || round500(income * 0.2) };
}
