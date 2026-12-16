import { moneySummary, spendByCategory, spendTrend, sumOf } from '../finance/engine.js';
import { savingIdeas } from '../finance/insights.js';
import { ALL_TIME, readPeriod, readSubject, subjectWords } from '../language/questions.js';
import { dayLabel, roundPaise, rupees, shortDate, timeLabel } from '../lib/format.js';
import { escapeHtml, figureLink, html } from '../lib/markup.js';
import { inRange } from '../lib/time.js';
import { EVERYDAY, state } from '../state.js';

export function replyMonth() {
  const e = moneySummary(),
    pct = spendTrend().pct;
  const top = Object.entries(spendByCategory(state.cycle))
    .filter(([c]) => EVERYDAY.has(c))
    .sort((a, b) => b[1] - a[1])[0];
  if (!top)
    return {
      steps: [],
      html: `<p>Nothing logged this month yet. Tell me what you spend and I'll keep count.</p>`,
    };
  return {
    steps: [`Read ${state.entries.filter((t) => inRange(t, state.cycle)).length} spends`],
    html: html`<p>Day ${e.elapsed + 1} of this cycle. Payday is around ${shortDate(state.cycle.end)}.</p>
      <ul>
        <li>
          Spent ${figureLink(rupees(e.spent), { view: 'spends', f: { type: 'out' } })}, bills
          included.${pct == null ? '' : ` Everyday spending is ${figureLink(`${Math.abs(pct)}% ${pct >= 0 ? 'higher' : 'lower'}`, { view: 'dash' })} than this point last month.`}
        </li>
        <li>
          Most of it is
          ${figureLink(`${top[0].toLowerCase()}, ${rupees(top[1])}`, { view: 'spends', f: { cats: [top[0]] } })}.
        </li>
        ${state.saveGoal ? html`<li>Saved ${figureLink(rupees(e.saved), { view: 'goals' })} of ${rupees(state.saveGoal)}. ${e.short ? `At this pace you'll be ${rupees(e.short)} short.` : `You're on track.`}</li>` : ''}
      </ul>
      ${e.short ? `<p>Keep to about ${rupees(e.keepTo)} a day to make it.</p>` : ''}
      <div class="chips">
        <button class="chip" data-say="Where can I cut back?">Where can I save?</button>
      </div>`,
  };
}

export function replyCut() {
  const f = savingIdeas();
  if (!f.list.length)
    return {
      steps: ['Read 30 days'],
      html: html`<p>
        Nothing stands out yet. After a couple of weeks of logging I'll know where your money leaks.
      </p>`,
    };
  return {
    steps: ['Read 30 days'],
    html: html`<p>
        These three would keep about ${figureLink(rupees(f.total) + ' a month', { view: 'insights' })}:
      </p>
      <ul>
        ${f.list.map((x) => `<li>${escapeHtml(x.title)}: ${figureLink(rupees(x.gain), { view: 'spends', f: x.f })}</li>`).join('')}
      </ul>`,
  };
}

export function replyHowMuch(s) {
  const p = readPeriod(s, { r: state.cycle, f: { range: 'cycle' }, label: 'this month' }),
    sub = readSubject(subjectWords(p.rest));
  const income = sub.f.cats?.[0] === 'Income' || /\b(get|got|earn(ed)?|receiv(e|ed))\b/.test(s),
    dir = income ? 'in' : 'out';
  const counts = (t) =>
    t.dir === dir && sub.test(t) && (t.cat !== 'Savings' || sub.f.cats?.[0] === 'Savings');
  const list = state.entries.filter((t) => inRange(t, p.r) && counts(t)),
    total = sumOf(list);
  const spec = { view: 'spends', f: { ...p.f, ...sub.f, type: dir } },
    steps = [`Read ${p.label === 'so far' ? 'everything' : p.label}`];
  if (!list.length) {
    const was =
      p.f.range === 'cycle'
        ? sumOf(state.entries.filter((t) => inRange(t, state.lastCycle) && counts(t)))
        : 0;
    return {
      steps,
      html: html`<p>
        Nothing ${sub.on || 'spent'}
        ${p.f.range === 'cycle' ? `since this month started on ${shortDate(state.cycle.start)}` : p.label}.${was ? ` The month before it was ${figureLink(rupees(was), { view: 'spends', f: { range: 'last', ...sub.f, type: dir } })}.` : ''}
      </p>`,
    };
  }
  let vs = '';
  if (p.f.range === 'cycle') {
    const was = sumOf(
      state.entries.filter(
        (t) =>
          inRange(t, {
            start: state.lastCycle.start,
            end: new Date(+state.lastCycle.start + (state.now - state.cycle.start)),
          }) && counts(t),
      ),
    );
    const d = was && Math.round((total / was - 1) * 100);
    if (was && Math.abs(d) >= 5)
      vs = ` That's ${Math.abs(d)}% ${d > 0 ? 'more' : 'less'} than by this point last month.`;
  }
  const top = Object.entries(list.reduce((m, t) => ((m[t.merchant] = (m[t.merchant] || 0) + t.amt), m), {}))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  return {
    steps,
    html:
      html`<p>
        ${income ? 'You got' : 'You spent'} ${figureLink(rupees(total), spec)}
        ${income ? sub.on.replace(/^on /, 'from ') : sub.on} ${p.label}, over ${list.length}
        ${list.length === 1 ? 'payment' : 'payments'}.${vs}
      </p>` +
      (top.length > 1
        ? `<ul>${top.map(([m, v]) => `<li>${escapeHtml(m)}: ${rupees(v)}</li>`).join('')}</ul>`
        : ''),
  };
}

export function replyWhen(s) {
  const p = readPeriod(s, ALL_TIME),
    w = subjectWords(p.rest),
    sub = readSubject(w);
  if (!w) return { steps: [], html: `<p>When you spent on what? Try “when did I last buy a kettle”.</p>` };
  const list = state.entries
      .filter((t) => inRange(t, p.r) && t.dir !== 'move' && sub.test(t))
      .sort((a, b) => b.at - a.at),
    t = list[0];
  const steps = [`Searched ${p.label === 'so far' ? 'everything' : p.label}`];
  if (!t)
    return {
      steps,
      html: `<p>I can't find anything for “${escapeHtml(w)}”. Try a shop, a product or a category.</p>`,
    };
  const spec = { view: 'spends', f: { ...p.f, ...sub.f } };
  return {
    steps,
    html:
      html`<p>
        Last time was ${dayLabel(t.at)}, ${timeLabel(t.at)}: ${rupees(t.amt)} at
        ${escapeHtml(t.merchant)}${t.note ? ` (${escapeHtml(t.note)})` : ''}, from ${escapeHtml(t.acc)}.
      </p>` +
      (list.length > 1
        ? html`<p>
            ${figureLink(`${list.length} times`, spec)} since ${shortDate(list.at(-1).at)},
            ${rupees(sumOf(list))} in all.
          </p>`
        : ''),
  };
}

export const replyBalances = () => ({
  steps: [],
  html: html`<p>
      You have ${figureLink(rupees(roundPaise(moneySummary().avail)), { view: 'accounts' })} in all.
    </p>
    <ul>
      ${state.accounts.map((a) => `<li>${escapeHtml(a.id)}: ${rupees(a.bal)}</li>`).join('')}
    </ul>`,
});

export const replyHelp = () => ({
  steps: [],
  html: html`<p>Tell me about money the way you'd tell a friend, and I'll keep the books.</p>
    <ul>
      <li>“450 zomato from kotak”, “got salary 51k in bob”</li>
      <li>“kotak balance is 6,900”</li>
      <li>“how much on food this month?”, “when did I last buy shoes?”</li>
      <li>“15 spent on 12/12/26”. I'll ask for whatever's missing</li>
      <li>“plan my budget”, “can I buy a MacBook?”</li>
      <li>“save 8k a month”, “limit food to 4k”</li>
    </ul>
    <p>You can also paste bank SMS, attach a statement CSV or a payment screenshot, or tap the mic.</p>`,
});
