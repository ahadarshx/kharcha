import { monthlyFigures, spendByCategory } from '../finance/engine.js';
import { affordability, budgetPlan } from '../finance/planning.js';
import { readAmount } from '../language/amounts.js';
import { findItem, findPrice } from '../language/commands.js';
import { monYear, round500, rupees } from '../lib/format.js';
import { categoryIcon, escapeHtml, figureLink, html } from '../lib/markup.js';
import { DAY } from '../lib/time.js';
import { state } from '../state.js';

const NUMBER_QUESTIONS = {
  salary: 'How much salary reaches your bank each month?',
  fixed: 'What do rent, EMIs and bills add up to each month? Say 0 if you have none.',
};

function askNumber(kind, then, q = NUMBER_QUESTIONS[kind]) {
  state.asking = { kind, then };
  return { steps: [], html: `<p>${q}</p>` };
}

const withMonthlyFigures = (then) => {
  const m = monthlyFigures();
  return !m.income
    ? askNumber('salary', () => withMonthlyFigures(then))
    : m.fixed == null
      ? askNumber('fixed', () => withMonthlyFigures(then))
      : then(m);
};

export function answerNumber(s) {
  if (!state.asking) return null;
  const { kind, then } = state.asking;
  if (/^(?:skip|cancel|never ?mind|not sure|no idea|i don'?t know|idk|forget it)\b/.test(s)) {
    state.asking = null;
    return { steps: [], html: `<p>No problem. Ask again when you know it.</p>` };
  }
  const a = readAmount(s),
    none = kind === 'fixed' && /^(?:none|no|nothing|nil|zero)\b/.test(s);
  const extra = s
    .replace(a?.raw || '', ' ')
    .replace(
      /\b(?:it|its|it's|is|are|about|around|roughly|approx|approximately|nearly|almost|maybe|costs?|price|my|salary|rent|bills?|emis?|and|the|in|hand|a|per|every|each|month|monthly|rs|rupees|inr|total|for|comes?|to|i|get|earn|make)\b/g,
      ' ',
    )
    .replace(/[^a-z]/g, '');
  if (!none && (!a || extra)) {
    state.asking = null;
    return null;
  }
  if (!none && a.v < 500 && !(kind === 'fixed' && !a.v))
    return { steps: [], html: `<p>${rupees(a.v)} looks too small. What's the full amount?</p>` };
  state.asking = null;
  if (kind !== 'price') state.profile[kind] = none ? 0 : a.v;
  return then(a?.v);
}

export function replyProfile({ kind, v }) {
  state.profile[kind] = v;
  return {
    steps: ['Noted'],
    html: html`<p>${kind === 'salary' ? 'Salary' : 'Fixed costs'}: ${rupees(v)} a month.</p>
      <div class="chips"><button class="chip" data-say="Plan my budget">Plan my budget</button></div>`,
  };
}

export const replyPlan = () =>
  withMonthlyFigures((m) => {
    const { income, fixed, usual, save } = m,
      { room, pool, rows } = budgetPlan(m),
      more = round500((room - pool) * 0.8),
      steps = ['Checked salary, bills and savings'];
    if (room <= 0)
      return {
        steps,
        html: html`<p>
            Bills and savings come to ${rupees(fixed + save)}, and your salary is ${rupees(income)}. There's
            nothing left to live on, so one of them has to come down.
          </p>
          ${income > fixed ? html`<div class="chips"><button class="chip" data-say="Save ${Math.max(0, round500((income - fixed) * 0.2))} a month">Save ${rupees(round500((income - fixed) * 0.2))} instead</button></div>` : ''}`,
      };
    const goals = Math.round(
      state.goals.reduce(
        (x, g) =>
          x +
          (g.by && g.by > state.now
            ? Math.max(0, g.target - g.saved) / Math.max(1, (g.by - state.now) / (30.4 * DAY))
            : 0),
        0,
      ),
    );
    const plan = escapeHtml(JSON.stringify({ save, limits: Object.fromEntries(rows) }));
    return {
      steps,
      html: html`<p>
          You can live on ${figureLink(rupees(room / 30) + ' a day', { view: 'dash' })}, after
          ${rupees(fixed)} for bills and ${rupees(save)} saved from your ${rupees(income)}.
        </p>
        <div class="card">
          <div class="card-h">
            <span>Everyday money</span
            ><span style="margin-left:auto;padding-right:6px">${rupees(pool)} a month</span>
          </div>
          <ul class="rows">
            ${rows
              .map(
                ([c, v]) =>
                  html`<li>
                    ${categoryIcon(c)}<span
                      ><b>${escapeHtml(c)}</b
                      ><small
                        >${usual ? `You spend ${rupees(spendByCategory(state.last30)[c] || 0)} now` : `${rupees(v / 30)} a day`}</small
                      ></span
                    ><span class="amt">${rupees(v)}</span>
                  </li>`,
              )
              .join('')}
          </ul>
        </div>
        <p>
          ${usual == null ? `This is a typical split. After two weeks of logging I'll base it on how you really spend.` : usual > room ? `You spend about ${rupees(usual)} a month now, so this means cutting ${rupees(usual - room)}.` : `You spend about ${rupees(usual)} a month now, so this fits${more >= 500 ? `, with ${rupees(room - pool)} to spare. You could save more` : ''}.`}${goals > save ? ` Your goals need ${rupees(goals)} a month, more than the ${rupees(save)} you'd be saving.` : ''}
        </p>
        <div class="chips">
          <button class="chip" data-act="useplan" data-plan="${plan}">Use this plan</button
          >${more >= 500 ? html`<button class="chip" data-say="Save ${save + more} a month">Save ${rupees(save + more)} a month</button>` : ''}<button
            class="chip"
            data-say="Where can I cut back?"
          >
            Where can I cut?
          </button>
        </div>`,
    };
  });

export function replyAfford(s) {
  const price = findPrice(s),
    what = findItem(s, price),
    the = what === 'it' ? 'it' : `the ${what}`;
  const n = /\bemi\b/.test(s) && s.match(/\b(\d{1,2})[\s-]*(month|mo|year|yr)/),
    term = n ? Math.min(60, Math.max(3, +n[1] * (/^y/.test(n[2]) ? 12 : 1))) : 12;
  return price
    ? affordabilityCard(what, price.v, term)
    : askNumber(
        'price',
        (v) => affordabilityCard(what, v, term),
        what === 'it' ? 'How much is it?' : `What's the price of ${escapeHtml(the)}?`,
      );
}

const months = (n) => `${n} ${n === 1 ? 'month' : 'months'}`;

function pathTo({ kind, rate, months: count, by, leaves }) {
  const detail = {
    steady: `${months(count)}, ${state.saveGoal ? 'at the target you already set' : 'a fifth of your salary'}.`,
    hard: `${months(count)}. Leaves ${rupees(leaves || 0)} a month for everything else.`,
  };
  const title = `${kind === 'hard' ? 'Push to' : 'Save'} ${rupees(rate)} a month`;
  return { title, value: monYear(by), detail: detail[kind] };
}

function emiPath({ months: count, monthly, share, room }) {
  const fit =
    monthly <= room
      ? `It fits, and uses ${rupees(monthly)} of the ${rupees(room)} you could save each month.`
      : room > 0
        ? `Too much: you have about ${rupees(room)} spare a month.`
        : 'Too much: you have nothing spare at the moment.';
  return {
    title: `${count}-month no-cost EMI`,
    value: `${rupees(monthly)}/mo`,
    detail: `${share} of your salary. ${fit} Interest would make it cost more.`,
  };
}

function affordabilityCard(what, price, term = 12) {
  const a = affordability(price, { item: what, months: term });
  const name = escapeHtml(what === 'it' ? 'it' : `the ${what}`);
  const wait = `<button class="chip" data-say="Wishlist ${escapeHtml(what)} ${price}">Wait 48 hours</button>`;
  if (a.verdict === 'unknown') return withMonthlyFigures(() => affordabilityCard(what, price, term));
  if (a.verdict === 'yes')
    return {
      steps: ['Checked balance, bills and savings'],
      html: html`<p>
          Yes. After ${rupees(price)} you'd still have
          ${figureLink(rupees(a.perDayAfter) + ' a day', { view: 'dash' })} until payday, with bills and
          savings covered.
        </p>
        <div class="chips">${wait}</div>`,
    };

  const steps = ['Checked balance', 'Checked salary and bills'];
  if (a.verdict === 'now')
    return {
      steps,
      html: html`<p>
          Yes, you can pay for ${name} today. You'd have ${figureLink(rupees(a.left), { view: 'accounts' })}
          left, and enough to live on until
          payday.${a.thin ? ` That's less than a month's costs, so build it back up first thing.` : ''}
        </p>
        <div class="chips">${wait}</div>`,
    };

  const paths = a.plans.map((p) => ({ ...pathTo(p), best: p === a.best }));
  paths.push(emiPath(a.emi));
  if (a.cheaper)
    paths.push({
      title: 'A cheaper one',
      value: rupees(a.cheaper),
      detail: 'What you could pay in three months. Check refurbished and older models.',
    });
  const spare = a.spare
    ? `You have about ${rupees(a.spare)} to spare after bills, savings and living until payday, which isn't enough`
    : `You'll need the ${figureLink(rupees(a.total), { view: 'accounts' })} in your accounts until payday, so there's nothing spare yet`;
  const goal = `Goal ${what === 'it' ? 'big buy' : what} ${price}${a.best ? ` by ${monYear(a.best.by)}` : ''}`;
  return {
    steps,
    html: html`<p>
        Not today. ${spare}${what === 'it' ? '' : ` for ${name}`} at ${rupees(price)}. Ways to get there:
      </p>
      <div class="card">
        <ul class="paths">
          ${paths
            .map(
              (p) =>
                html`<li class="${p.best ? 'best' : ''}">
                  <b>${p.title}</b><span class="v">${p.value}</span><small>${p.detail}</small>
                </li>`,
            )
            .join('')}
        </ul>
      </div>
      <div class="chips">
        ${a.best ? `<button class="chip" data-say="${escapeHtml(goal)}">Start saving for it</button>` : ''}${wait}
      </div>`,
  };
}
