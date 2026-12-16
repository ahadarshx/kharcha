import { findCategory } from '../finance/categories.js';
import { monthlyFigures, moneySummary, spendByCategory, sumOf, upcomingBills } from '../finance/engine.js';
import { savingIdeas } from '../finance/insights.js';
import { affordability } from '../finance/planning.js';
import { amountsIn } from '../language/amounts.js';
import { readDeadline } from '../language/dates.js';
import { readPeriod, readSubject } from '../language/questions.js';
import { wordsIn } from '../language/spends.js';
import { MONTHS, monYear, rupees, shortDate, titleCase } from '../lib/format.js';
import { DAY, inRange } from '../lib/time.js';
import { FIXED, LIMITS, state } from '../state.js';
import { isGroundedAmount } from './grounding.js';
import { isUnwanted } from './learning.js';

const text = (description) => ({ type: 'string', description });
const number = (description) => ({ type: 'number', description });
const ABOUT = text('a category, a shop, "late night" for after 10 pm, "regretted" or "everything"');

// a fixed list, so the model can't ask for a period the app doesn't know
const PERIOD = {
  type: 'string',
  description: 'today, yesterday, this week, this month, last month, last 30 days, all time or a month name',
  enum: [
    'today',
    'yesterday',
    'this week',
    'this month',
    'last month',
    'last 30 days',
    'all time',
    ...MONTHS,
  ],
};

// was this amount worked out for something else, such as one shop?
const aboutElsewhere = (amount, category, trace) => {
  const has = (t) => amountsIn(JSON.stringify(t.result)).includes(amount);
  const same = (t) => findCategory(t.args.about || '') === category;
  const sources = trace.filter((t) => t.args.about && has(t));
  return sources.length > 0 && !sources.some(same);
};

export const limitKey = ({ category }) => `a limit on ${category}`;

const last30Days = () => ({ r: state.last30, label: 'in the last 30 days' });
const percent = (part, whole) => `${Math.round((part / whole) * 100)}%`;
const daysLogged = () => new Set(state.entries.map((t) => t.at.toDateString())).size;

function subject(about = '') {
  const words = about.toLowerCase().trim();
  return readSubject(/^(?:everything|all|total|overall|spending)?$/.test(words) ? '' : words);
}

function spendsAbout(about, range) {
  const { test } = subject(about);
  return state.entries.filter((t) => t.dir === 'out' && t.cat !== 'Savings' && inRange(t, range) && test(t));
}

function topBy(entries, key) {
  const totals = {};
  for (const t of entries) totals[t[key]] = (totals[t[key]] || 0) + t.amt;
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(top.slice(0, 5).map(([name, total]) => [name, rupees(total)]));
}

const samePointLastMonth = () => ({
  start: state.lastCycle.start,
  end: new Date(+state.lastCycle.start + (state.now - state.cycle.start)),
});

// the same length of time just before, so "is it getting worse?" has an answer
function versusBefore(about, range, total) {
  const end = Math.min(range.end, state.now);
  const start = 2 * range.start - end;
  const first = Math.min(...state.entries.map((t) => +t.at));
  if (!(start >= first)) return {};
  const was = sumOf(spendsAbout(about, { start, end: +range.start }));
  const change = total - was;
  return {
    samePeriodBefore: rupees(was),
    trend: change ? `${rupees(Math.abs(change))} ${change > 0 ? 'more' : 'less'} now` : 'no change',
  };
}

export const TOOLS = {
  money_overview: {
    description: 'balances, what is safe to spend, days to payday, salary, savings target',
    args: {},
    label: () => 'Checked your balances',
    run() {
      const e = moneySummary();
      const m = monthlyFigures();
      return {
        accounts: Object.fromEntries(state.accounts.map((a) => [a.id, rupees(a.bal)])),
        totalBalanceToday: rupees(e.avail),
        lastPayday: shortDate(state.cycle.start),
        nextPayday: `in ${e.daysLeft} days`,
        safeToSpend: `${rupees(e.perDay)} a day, for everything together`,
        leftToSpendToday: rupees(e.left),
        billsBeforePayday: rupees(e.billsDue),
        spentSincePayday: rupees(e.spent),
        savingsTarget: state.saveGoal ? `${rupees(state.saveGoal)} a month` : 'none set',
        savedSincePayday: rupees(e.saved),
        savingsThisMonth: !state.saveGoal
          ? 'no target'
          : e.short
            ? `on pace to miss by ${rupees(e.short)}`
            : 'on pace',
        salary: m.income ? `${rupees(m.income)} a month` : 'not told yet',
        rentAndBills: m.fixed == null ? 'not told yet' : `${rupees(m.fixed)} a month`,
        usualEverydaySpending: m.usual ? `${rupees(m.usual)} a month` : 'not enough logged yet',
        daysLogged: daysLogged(),
      };
    },
  },

  spending: {
    description:
      'how much was spent on something in a period, whether that is more than before, and the top shops',
    args: {
      about: ABOUT,
      period: PERIOD,
    },
    label: ({ about, period }) => `Looked at ${about || 'everything'}, ${period || 'last 30 days'}`,
    run({ about, period = '' }) {
      const when = readPeriod(period.toLowerCase(), last30Days());
      const entries = spendsAbout(about, when.r);
      const covers = `${subject(about).on || 'everything'} ${when.label}`;
      if (!entries.length) return { covers, total: rupees(0), note: 'nothing logged for this' };
      const total = sumOf(entries);
      const biggest = [...entries].sort((a, b) => b.amt - a.amt)[0];
      const { income } = monthlyFigures();
      return {
        covers,
        total: rupees(total),
        payments: entries.length,
        averagePayment: rupees(Math.round(total / entries.length)),
        ...versusBefore(about, when.r, total),
        ...(income && { shareOfSalary: percent(total, income) }),
        byCategory: topBy(entries, 'cat'),
        byShop: topBy(entries, 'merchant'),
        biggest: `${rupees(biggest.amt)} at ${biggest.merchant} on ${shortDate(biggest.at)}`,
      };
    },
  },

  compare_months: {
    description: 'this month so far against the same point last month',
    args: { about: ABOUT },
    label: ({ about }) => `Compared ${about || 'everything'} with last month`,
    run({ about }) {
      const now = spendsAbout(about, { start: state.cycle.start, end: state.now });
      const before = spendsAbout(about, samePointLastMonth());
      const [total, was] = [sumOf(now), sumOf(before)];
      return {
        thisMonth: rupees(total),
        samePointLastMonth: rupees(was),
        difference: `${rupees(Math.abs(total - was))} ${total >= was ? 'more' : 'less'}`,
        ...(was && { change: `${percent(Math.abs(total - was), was)} ${total >= was ? 'up' : 'down'}` }),
        thisMonthByCategory: topBy(now, 'cat'),
        lastMonthByCategory: topBy(before, 'cat'),
      };
    },
  },

  bills_and_subscriptions: {
    description:
      'monthly bills still due and every active subscription. use this for netflix, spotify and the like',
    args: {},
    label: () => 'Checked bills and subscriptions',
    run() {
      const recent = state.entries.filter((t) => t.cat === 'Subscriptions' && state.now - t.at < 40 * DAY);
      const subscriptions = [...new Map(recent.map((t) => [t.merchant, t])).values()];
      return {
        dueBeforePayday: upcomingBills().map(
          ([name, , amount, due]) => `${name} ${rupees(amount)}, ${shortDate(due)}`,
        ),
        subscriptions: subscriptions.map((t) => `${t.merchant} ${rupees(t.amt)} every month until cancelled`),
        subscriptionsTotal: rupees(sumOf(subscriptions)),
      };
    },
  },

  saving_ideas: {
    description: 'the biggest ways to save, worked out from the last 30 days',
    args: {},
    label: () => 'Looked for savings',
    run() {
      const { list, total } = savingIdeas();
      if (!list.length) return { note: 'nothing stands out yet' };
      return {
        couldSave: `${rupees(total)} a month`,
        ideas: list.map((f) => `${f.title}: save ${rupees(f.gain)} a month. ${f.body}`),
      };
    },
  },

  what_if: {
    description: 'what cutting something by a percentage would save. use 100 for stopping completely',
    args: { about: ABOUT, cut_percent: number('1 to 100') },
    label: ({ about, cut_percent }) => `Worked out ${cut_percent}% less on ${about || 'everything'}`,
    run({ about, cut_percent }) {
      if (!(cut_percent > 0 && cut_percent <= 100)) return { error: 'cut_percent must be between 1 and 100' };
      const total = Math.round(sumOf(spendsAbout(about, state.last30)));
      const saved = Math.round((total * cut_percent) / 100);
      return {
        now: `${rupees(total)} a month`,
        after: `${rupees(total - saved)} a month`,
        saved: `${rupees(saved)} a month, ${rupees(saved * 12)} a year`,
        cut: `${cut_percent}%`,
      };
    },
  },

  can_i_afford: {
    description: 'whether they can buy something now, and the ways to get there',
    args: { item: text('what they want to buy'), price: number('in rupees') },
    label: ({ item }) => `Checked if you can afford ${item || 'it'}`,
    run({ item, price }, { evidence }) {
      if (!(price > 0) || !isGroundedAmount(price, evidence)) return { error: 'ask the user for the price' };
      const a = affordability(price, { item });
      if (a.verdict === 'unknown') return { error: `ask the user for their monthly ${a.missing}` };
      if (a.verdict === 'yes') return { verdict: 'yes, easily', leftPerDay: rupees(a.perDayAfter) };
      if (a.verdict === 'now') return { verdict: 'yes', balanceAfter: rupees(a.left) };
      return {
        verdict: 'not yet',
        canSpareToday: rupees(a.spare),
        stillNeeded: rupees(price - a.spare),
        waysThere: a.plans.map((p) => `save ${rupees(p.rate)} a month, ready by ${monYear(p.by)}`),
        emi: `${rupees(a.emi.monthly)} for ${a.emi.months} months, ${a.emi.share} of salary`,
      };
    },
  },

  goals: {
    description: 'savings goals, wishlist and category limits',
    args: {},
    label: () => 'Checked your goals',
    run() {
      const spent = spendByCategory(state.cycle);
      return {
        goals: state.goals.map((g) => {
          const months = g.by && Math.max(1, (g.by - state.now) / (30.4 * DAY));
          const toGo = g.target - g.saved;
          const pace = months
            ? `needs ${rupees(Math.ceil(toGo / months))} a month to finish by ${monYear(g.by)}`
            : 'no deadline';
          return `${g.name}: saved ${rupees(g.saved)}, ${rupees(toGo)} to go, ${pace}`;
        }),
        wishlist: state.wishes.map(([name, price]) => `${name} ${rupees(price)}`),
        limits: Object.entries(LIMITS).map(([c, limit]) => {
          const gap = limit - (spent[c] || 0);
          return `${c}: limit ${rupees(limit)}, ${rupees(Math.abs(gap))} ${gap >= 0 ? 'still left' : 'over'} this month`;
        }),
      };
    },
  },

  propose_limit: {
    description: 'suggest a monthly limit for a category; the user approves it first',
    args: { category: text('an existing category'), amount: number('in rupees') },
    label: ({ category }) => `Drafted a ${category} limit`,
    run({ category = '', amount }, { question, trace = [] }) {
      const name = findCategory(category);
      if (!name || FIXED.has(name)) {
        const shop =
          category && state.entries.find((t) => t.merchant.toLowerCase() === category.toLowerCase());
        return {
          error: shop
            ? `limits are for whole categories, and ${shop.merchant} is a shop in ${shop.cat}. call what_if about ${shop.cat}, then use that amount`
            : `no spending category called ${category}`,
        };
      }
      if (aboutElsewhere(amount, name, trace))
        return { error: `that amount isn't about all of ${name}. call what_if about ${name} first` };
      const spent = sumOf(spendsAbout(name, state.last30));
      if (spent && amount >= spent && !amountsIn(question.toLowerCase()).includes(amount))
        return {
          error: 'that is no lower than what they spend now. call what_if with a 10 to 20 percent cut',
        };
      if (isUnwanted(limitKey({ category: name })) && !/\b(?:limit|cap)\b/i.test(question))
        return { error: 'they keep saying no to this. suggest something else' };
      return {
        proposal: { kind: 'limit', category: name, amount },
        status: 'shown to the user with a yes button',
      };
    },
  },

  propose_savings_target: {
    description: 'suggest a monthly savings target; the user approves it first',
    args: { amount: number('in rupees') },
    label: () => 'Drafted a savings target',
    run: ({ amount }) => ({
      proposal: { kind: 'target', amount },
      status: 'shown to the user with a yes button',
    }),
  },

  propose_goal: {
    description: 'suggest a savings goal; the user approves it first',
    args: { name: text('1 to 3 words'), amount: number('in rupees'), by: text('month and year, or empty') },
    label: ({ name }) => `Drafted a goal for ${name}`,
    run({ name = 'Goal', amount, by = '' }) {
      const deadline = readDeadline(by.toLowerCase());
      return {
        proposal: {
          kind: 'goal',
          name: titleCase(name).slice(0, 40),
          amount,
          by: deadline?.toISOString() || null,
        },
        status: 'shown to the user with a yes button',
      };
    },
  },

  remember: {
    description: 'keep a lasting fact the user just told you about their life or plans',
    args: { fact: text('one short sentence') },
    label: () => 'Made a note of that',
    run({ fact = '' }, { question }) {
      const note = fact.trim().slice(0, 140);
      const said = wordsIn(question);
      if (!wordsIn(note).some((w) => w.length > 3 && said.includes(w)))
        return { error: 'only remember things the user said in this message' };
      if (!state.memory.includes(note)) state.memory = [...state.memory, note].slice(-20);
      return { remembered: note };
    },
  },
};

export function runTool(name, args = {}, context) {
  const tool = TOOLS[name];
  if (!tool) return { error: `there is no tool called ${name}` };
  const proposes = name.startsWith('propose_');
  if (proposes && !(args.amount > 0 && isGroundedAmount(args.amount, context.evidence)))
    return { error: 'only propose an amount from your results or the user. try what_if first' };
  try {
    return tool.run(args, context);
  } catch (e) {
    return { error: e.message };
  }
}
