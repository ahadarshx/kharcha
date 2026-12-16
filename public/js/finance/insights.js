import { isUnwanted, liking } from '../ai/learning.js';
import { everydaySpends, spendByCategory, sumOf } from './engine.js';
import { rupees } from '../lib/format.js';
import { DAY, inRange } from '../lib/time.js';
import { EVERYDAY, state } from '../state.js';

export function savingIdeas() {
  const r10 = (n) => Math.round(n / 10) * 10,
    list = [],
    m30 = everydaySpends(state.last30);
  const late = m30.filter((t) => t.at.getHours() >= 22);
  if (late.length >= 3)
    list.push({
      key: 'less late-night spending',
      title: 'Late-night spending',
      gain: r10(sumOf(late) / 2),
      f: { range: '30', late: true },
      ask: 'Why do I spend so much late at night?',
      body: `${late.length} times after 10 pm in 30 days, ${rupees(sumOf(late))}. You regretted ${late.filter((t) => t.worth === 'no').length}. Halving it keeps about this much.`,
    });
  const shops = {};
  m30.forEach((t) => (shops[t.merchant] ||= []).push(t));
  const often = Object.entries(shops)
    .filter(([, l]) => l.length >= 6)
    .sort((a, b) => sumOf(b[1]) - sumOf(a[1]))[0];
  if (often)
    list.push({
      key: `less ${often[0]}`,
      title: `${often[0]} adds up`,
      gain: r10(sumOf(often[1]) * 0.3),
      f: { range: '30', q: often[0] },
      ask: `How do I spend less on ${often[0]}?`,
      body: `${often[1].length} times in 30 days, ${rupees(sumOf(often[1]))}. Going less often would cut about a third.`,
    });
  const regret = state.entries.filter((t) => inRange(t, state.last30) && t.worth === 'no');
  if (regret.length >= 2)
    list.push({
      key: 'skipping regretted spends',
      title: 'Things you regretted',
      gain: r10(sumOf(regret)),
      f: { range: '30', regret: true },
      ask: 'What do my regretted spends have in common?',
      body: `${regret.length} spends you marked "regret it" in 30 days. Skipping those is the easiest saving there is.`,
    });
  const subs = [
    ...new Map(
      state.entries
        .filter((t) => t.cat === 'Subscriptions' && t.dir === 'out' && state.now - t.at < 40 * DAY)
        .map((t) => [t.merchant.toLowerCase(), t]),
    ).values(),
  ];
  if (subs.length >= 2)
    list.push({
      key: 'cancelling subscriptions',
      title: `${subs.length} subscriptions`,
      gain: Math.min(...subs.map((t) => t.amt)),
      f: { range: 'all', cats: ['Subscriptions'] },
      ask: 'Which subscriptions should I cancel?',
      body: `${subs.map((t) => t.merchant).join(', ')}: ${rupees(sumOf(subs))} a month. Cancelling one you barely use keeps at least this much.`,
    });
  const now = spendByCategory({ start: state.cycle.start, end: state.now }),
    was = spendByCategory({
      start: state.lastCycle.start,
      end: new Date(+state.lastCycle.start + (state.now - state.cycle.start)),
    });
  const up = Object.entries(now)
    .filter(([c, v]) => EVERYDAY.has(c) && was[c] && v - was[c] >= 500 && v > was[c] * 1.3)
    .sort((a, b) => b[1] - was[b[0]] - (a[1] - was[a[0]]))[0];
  if (up)
    list.push({
      key: `less ${up[0].toLowerCase()}`,
      title: `More on ${up[0].toLowerCase()} than usual`,
      gain: r10(up[1] - was[up[0]]),
      f: { cats: [up[0]] },
      ask: `Why is my ${up[0].toLowerCase()} spending up?`,
      body: `${rupees(up[1])} so far this month, against ${rupees(was[up[0]])} by this point last month.`,
    });
  // the biggest saving comes first, unless their past answers say they won't do it
  const wanted = list
    .filter((x) => !isUnwanted(x.key))
    .sort((a, b) => b.gain * liking(b.key) - a.gain * liking(a.key))
    .slice(0, 3);
  return { list: wanted, total: wanted.reduce((s, f) => s + f.gain, 0), lateSum: sumOf(late) };
}
