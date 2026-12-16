import { round100, round500 } from '../lib/format.js';
import { addMonths } from '../lib/time.js';
import { CATEGORIES, EVERYDAY, state } from '../state.js';
import { moneySummary, monthlyFigures, spendByCategory } from './engine.js';

// used until there are two weeks of real spending to go on
const TYPICAL_SPLIT = { Food: 35, Groceries: 20, Transport: 15, Shopping: 10, Fun: 10, Health: 5, Other: 5 };

export function budgetPlan({ income, fixed, usual, save }) {
  const room = income - fixed - save;
  const pool = usual ? Math.min(room, usual) : room;
  const weights = usual
    ? Object.entries(spendByCategory(state.last30)).filter(([c]) => EVERYDAY.has(c))
    : Object.entries(TYPICAL_SPLIT).filter(([c]) => CATEGORIES[c]);
  const sum = weights.reduce((total, [, v]) => total + v, 0);
  const rows =
    room <= 0
      ? []
      : weights
          .map(([c, v]) => [c, round100((pool * v) / sum)])
          .filter(([, v]) => v >= 100)
          .sort((a, b) => b[1] - a[1]);
  // the biggest category absorbs the rounding, so the plan adds up exactly
  if (rows.length) rows[0][1] += pool - rows.reduce((total, [, v]) => total + v, 0);
  return { room, pool, rows };
}

export function affordability(price, { item = '', months = 12 } = {}) {
  const now = moneySummary();
  const { income, fixed, save, usual } = monthlyFigures();
  const inGoals = state.goals
    .filter((g) => g.name.toLowerCase() !== item.toLowerCase())
    .reduce((total, g) => total + g.saved, 0);
  const free = now.avail - now.billsDue - now.pending - inGoals;
  const perDayAfter = Math.floor((free - price) / now.daysLeft);

  if (price <= free * 0.3 || (price <= free && usual && perDayAfter >= usual / 30))
    return { verdict: 'yes', perDayAfter };
  if (!income) return { verdict: 'unknown', missing: 'salary' };
  if (fixed == null) return { verdict: 'unknown', missing: 'fixed' };

  const living = usual ?? Math.max(0, income - fixed - save);
  const spare = Math.max(0, Math.round(free - (living / 30) * now.daysLeft));
  if (spare >= price) {
    const left = now.avail - price;
    return { verdict: 'now', left, thin: left < fixed + living };
  }

  const plan = (rate) => {
    const count = Math.ceil((price - spare) / rate);
    return { rate, months: count, by: addMonths(state.cycle.end, count - 1) };
  };
  const steady = Math.min(save, Math.max(0, income - fixed));
  const hard = round500((income - fixed) * 0.4);
  const plans = [];
  if (steady > 0) plans.push({ kind: 'steady', ...plan(steady) });
  if (hard > steady * 1.15) plans.push({ kind: 'hard', ...plan(hard), leaves: income - fixed - hard });
  const best = plans.find((p) => p.months <= 6) || plans.at(-1);

  const monthly = Math.ceil(price / months);
  const emi = {
    months,
    monthly,
    share: `${Math.round((monthly / income) * 100)}%`,
    room: income - fixed - living,
  };
  const inThreeMonths = round500(spare + steady * 3);
  const cheaper = inThreeMonths >= 1000 && inThreeMonths < price * 0.9 ? inThreeMonths : null;
  return { verdict: 'later', total: now.avail, spare, plans, best, emi, cheaper };
}
