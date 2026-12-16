import { moneySummary } from '../finance/engine.js';
import { missingField } from '../language/spends.js';
import { $ } from '../lib/dom.js';
import { rupees, shortDate, timeLabel } from '../lib/format.js';
import { categoryIcon, escapeHtml, figureLink, html, icon } from '../lib/markup.js';
import { startOfDay } from '../lib/time.js';
import { accountById, state } from '../state.js';

const MISSING_LABELS = {
  amt: 'How much?',
  what: 'What was it for?',
  day: 'Which day?',
  acc: 'Which account?',
};

function cardRows(items) {
  return items
    .map((i) => {
      const g = i.tx ? null : missingField(i),
        d = i.tx?.at || i.day;
      return html`<li class="${g ? 'wait' : ''}">
        ${categoryIcon(i.cat)}<span
          ><b>${escapeHtml(i.merchant || 'Spend')}</b
          ><small
            >${g ? MISSING_LABELS[g] : `${escapeHtml(i.cat)} · ${escapeHtml(i.acc)}`}${d && +startOfDay(d) !== +state.today ? ` · ${shortDate(d)}` : ''}</small
          ></span
        ><span class="amt">${i.amt ? `${i.dir === 'in' ? '+' : ''}${rupees(i.amt)}` : '₹ ?'}</span>
      </li>`;
    })
    .join('');
}

const cardTitle = (items) => {
  const n = items.filter((i) => i.tx).length;
  return n ? `Saved ${n}` : 'Not saved yet';
};

export function spendCard(items, before) {
  const none = !items.some((i) => i.tx);
  return html`<div class="card${none ? ' open' : ''}">
    <div class="card-h">
      ${icon('i-check')}<span class="ch">${cardTitle(items)}</span
      ><button class="btn ghost" data-act="undo">
        ${none ? `${icon('i-x')}Cancel` : `${icon('i-undo')}Undo`}
      </button>
    </div>
    <ul class="rows">
      ${cardRows(items)}
    </ul>
    <div class="card-f">${cardFooter(items, before)}</div>
  </div>`;
}

function cardFooter(items, before) {
  const accs = [...new Set(items.filter((i) => i.tx).map((i) => i.acc))];
  return (
    accs
      .map(
        (a) =>
          `<span>${escapeHtml(a)} ${rupees(before.bal[a])} → <b>${rupees(accountById(a).bal)}</b></span>`,
      )
      .join('') + (accs.length ? `<span>Left today <b>${rupees(moneySummary().left)}</b></span>` : '')
  );
}

export function bindSpendCard(body, items, before) {
  const c = $('.card', body);
  c.items = items;
  items.forEach((i) => (i.card = c));
  c.refresh = () => {
    $('.rows', c).innerHTML = cardRows(items);
    $('.card-f', c).innerHTML = cardFooter(items, before);
    $('.ch', c).textContent = cardTitle(items);
    if (items.some((i) => i.tx) && c.classList.contains('open')) {
      c.classList.remove('open');
      $('[data-act="undo"]', c).innerHTML = `${icon('i-undo')}Undo`;
    }
  };
}

export function savedHtml(items) {
  const e = moneySummary(),
    old = items.filter((i) => i.tx.nobal),
    ids = [...new Set(old.map((i) => i.acc))];
  return (
    (ids.length
      ? html`<p>
          ${ids.map((id) => `${escapeHtml(id)} stays at ${rupees(accountById(id).bal)}`).join(' and ')}. You
          gave me that balance after
          ${old.length > 1 ? 'that' : +startOfDay(old[0].tx.at) === +state.today ? timeLabel(old[0].tx.at) : shortDate(old[0].tx.at)},
          so it already counts this.
        </p>`
      : '') +
    html`<p>
      ${items.every((i) => i.dir === 'in') ? `${figureLink(rupees(e.avail), { view: 'accounts' })} in your accounts now.` : e.left ? `${figureLink(rupees(e.left), { view: 'dash' })} left for today.` : `That's today's limit used up. Tomorrow's will be a bit lower.`}
    </p>`
  );
}

const entryName = (t) => `${escapeHtml(t.merchant)} ${rupees(t.amt)}`;

export const entryPicker = (l, lead) => ({
  steps: [],
  html: html`<p>${lead}</p>
    <div class="chips">
      ${l.map((t) => html`<button class="chip" data-say="Delete ${escapeHtml(t.merchant.toLowerCase())} ${t.amt} #${t.id}">${entryName(t)}, ${shortDate(t.at)}</button>`).join('')}
    </div>`,
});

export function changeCard(title, t, note, back) {
  return {
    steps: [],
    html: html`<div class="card">
        <div class="card-h">
          ${icon('i-check')}<span class="ch">${title}</span
          ><button class="btn ghost" data-act="putback">${icon('i-undo')}Undo</button>
        </div>
        <ul class="rows">
          ${cardRows([{ ...t, tx: t }])}
        </ul>
      </div>
      <p>${note}</p>`,
    after: (b) => ($('.card', b).back = back),
  };
}
