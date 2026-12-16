import { bindSpendCard, savedHtml, spendCard } from './cards.js';
import { addUserMessage, reply } from './messages.js';
import { guess } from '../ai/learner.js';
import { categoryFor } from '../finance/categories.js';
import { addEntry, balanceIsNewer, entryTime, movesBalance, snapshot } from '../finance/ledger.js';
import { accountWords, accountsIn, escapeRegExp } from '../language/accounts.js';
import { readAmount } from '../language/amounts.js';
import { classify } from '../language/classify.js';
import { CLAUSE, takeDates } from '../language/dates.js';
import { missingField, subjectIn, wordsIn } from '../language/spends.js';
import { $, $$ } from '../lib/dom.js';
import { roundPaise, rupees, titleCase } from '../lib/format.js';
import { escapeHtml, figureLink, html, icon } from '../lib/markup.js';
import { timeOn } from '../lib/time.js';
import { CATEGORIES, accountById, state } from '../state.js';

function saveEntries(items) {
  for (const i of items) {
    if (state.accounts.length === 1) i.acc ||= state.accounts[0].id;
    if (i.tx || missingField(i)) continue;
    const when = entryTime(i),
      old = balanceIsNewer(i.acc, when, !!i.time),
      a = accountById(i.acc),
      was = a.bal;
    i.tx = addEntry({
      at: when,
      amt: i.amt,
      merchant: i.merchant,
      cat: i.cat,
      acc: i.acc,
      dir: i.dir,
      src: i.src || 'chat',
      ref: i.ref,
      raw: i.raw,
      note: i.note || '',
      ...(old && { nobal: [i.acc] }),
    });
    if (!old) {
      if (i.balance != null) Object.assign(a, { bal: i.balance, how: 'Bank SMS', when });
      else a.bal = roundPaise(a.bal + (i.dir === 'in' ? i.amt : -i.amt));
    }
    i.delta = a.bal - was;
  }
}

function askNext() {
  const i = state.queue[0],
    g = missingField(i),
    thing = i.merchant ? `the ${escapeHtml(i.merchant.toLowerCase())}` : 'it',
    chips = (l) =>
      html`<div class="chips" data-ask>
        ${l.map((x) => `<button class="chip" data-say="${escapeHtml(x)}">${escapeHtml(x)}</button>`).join('')}
      </div>`;

  if (
    g === 'amt' &&
    state.balanceCheck &&
    state.queue.length === 1 &&
    i.acc === state.balanceCheck.acc &&
    !balanceIsNewer(i.acc, entryTime(i), !!i.time)
  ) {
    const n = roundPaise((state.balanceCheck.amt - accountById(i.acc).bal) * (i.dir === 'in' ? 1 : -1)),
      need = Math.abs(n - Math.round(n)) <= 0.1 ? Math.round(n) : n;
    if (need > 0)
      return html`<p>
          How much was ${thing}? If it was ${rupees(need)}, ${escapeHtml(i.acc)} comes
          ${state.balanceCheck.moved ? 'out exactly right' : `to exactly the ${rupees(state.balanceCheck.amt)} you see`}.
        </p>
        <div class="chips" data-ask><button class="chip" data-say="${need}">${rupees(need)}</button></div>`;
  }
  if (g === 'amt' && i.dir === 'in') return `<p>How much was ${thing}?</p>`;
  if (g === 'amt') return `<p>How much did you pay${thing === 'it' ? '' : ` for ${thing}`}?</p>`;
  if (g === 'what')
    return html`<p>What was the ${rupees(i.amt)} for? Tap one or type it.</p>
      ${chips(['Food', 'Transport', 'Groceries', 'Shopping', 'Bills', 'Other'].filter((c) => CATEGORIES[c]))}`;
  if (g === 'day')
    return html`<p>${escapeHtml(i.badDay)} isn't a past date I can use. Which day was it?</p>
      ${chips(['Today', 'Yesterday'])}`;
  const all = [
      ...new Set(
        state.queue
          .filter((x) => missingField(x) === 'acc')
          .map((x) => `the ${escapeHtml(x.merchant.toLowerCase())}`),
      ),
    ],
    usual = i.dir === 'out' && guess('account', { merchant: i.merchant, amt: i.amt }),
    usualFirst = state.accounts.map((a) => a.id).sort((a, b) => (b === usual) - (a === usual)),
    names = all.length > 2 ? 'these' : all.join(' and ');
  return html`<p>
      ${i.dir === 'in' ? `Which account did ${names} go into?` : `Which account paid for ${names}?`}
    </p>
    ${chips(usualFirst)}`;
}

export function finishLogging(intro, after) {
  if (state.queue.length) return { html: intro + askNext(), after };
  if (!state.balanceCheck) return { html: intro, after };
  const b = replyBalance(state.balanceCheck);
  state.balanceCheck = null;
  return {
    html: intro + b.html,
    after: (body) => {
      after?.(body);
      b.after?.(body);
    },
  };
}

export function replySpends(items, src = 'chat', bal = null) {
  items.forEach((i) => (i.src = src));
  const before = snapshot();
  saveEntries(items);
  const open = items.filter((i) => !i.tx);

  if (bal) state.balanceCheck = { ...bal };
  else if (state.balanceCheck)
    items
      .filter((i) => i.tx && i.acc === state.balanceCheck.acc && movesBalance(i.tx, i.acc))
      .forEach(
        (i) =>
          (state.balanceCheck = {
            acc: state.balanceCheck.acc,
            amt: roundPaise(state.balanceCheck.amt + i.delta),
            moved: true,
          }),
      );
  state.queue = [...open, ...state.queue];
  return {
    steps: [],
    ...finishLogging(
      spendCard(items, before) + (open.length || state.balanceCheck ? '' : savedHtml(items)),
      (body) => bindSpendCard(body, items, before),
    ),
  };
}

const isOtherCommand = (s) => !['spends', undefined].includes(classify(s)?.type);

export function answerSpend(s) {
  const i = state.queue[0];
  if (!i) return null;
  if (/^(?:skip|cancel|never ?mind|forget it|leave it|stop)\b/.test(s)) {
    const n = state.queue.length;
    state.queue = [];
    return { steps: [], ...finishLogging(`<p>Okay, I left ${n > 1 ? 'those' : 'that'} out.</p>`) };
  }
  const g = missingField(i),
    d = takeDates(s),
    near =
      g === 'amt' &&
      d.s.split(CLAUSE).find((p) => readAmount(p) && wordsIn(i.merchant).some((w) => p.includes(w))),
    a = readAmount(near || d.s),
    words = subjectIn(a ? d.s.replace(a.raw, ' ') : d.s),
    accs = accountsIn(d.s),
    day = d.dates[0]?.day;
  const about = i.merchant
    .toLowerCase()
    .split(' ')
    .some((w) => w.length > 2 && new RegExp(`\\b${escapeRegExp(w)}\\b`).test(s));

  if (
    /\?$/.test(s) ||
    (!(g === 'amt' && a && about) && !accountWords()[s.replace(/[.! ]+$/, '')] && isOtherCommand(s))
  )
    return null;
  if (g === 'amt' ? !a || (words && i.merchant && !about) : a) return null;
  if ((g === 'what' && !words) || (g === 'day' && !day) || (g === 'acc' && accs.length !== 1)) return null;
  if (g === 'amt') i.amt = a.v;
  if (words && !i.merchant) {
    i.merchant = titleCase(words);
    i.cat = categoryFor(words, i.dir);
  }
  if (day) {
    i.day = day;
    i.badDay = '';
  }
  if (accs.length === 1)
    state.queue.filter((x) => !x.acc && (x === i || g === 'acc')).forEach((x) => (x.acc = accs[0]));
  saveEntries(state.queue);
  const asked = state.queue,
    done = asked.filter((x) => x.tx);
  state.queue = asked.filter((x) => !x.tx);
  new Set(asked.map((x) => x.card)).forEach((c) => c?.refresh());
  return {
    steps: done.length ? ['Saved'] : [],
    ...finishLogging(done.length && !state.balanceCheck ? savedHtml(done) : ''),
  };
}

export function replyBalance({ acc: id, amt }) {
  const a = accountById(id),
    old = a.bal,
    diff = roundPaise(amt - old),
    was = a.when;
  Object.assign(a, { bal: amt, how: 'You told me', when: new Date(state.now) });
  if (Math.abs(diff) < 1)
    return {
      steps: ['Checked ' + id],
      html: `<p>It all matches. ${escapeHtml(id)} is at ${figureLink(rupees(amt), { view: 'accounts' })}.</p>`,
    };
  const opts =
    diff < 0
      ? [
          ['adj', 'Just fix it'],
          ['food', 'It was food'],
          ['cash', 'Took out cash'],
        ]
      : [
          ['adj', 'Just fix it'],
          ['refund', 'A refund'],
          ['friend', 'Someone paid me'],
        ];
  return {
    steps: ['Updated ' + id],
    html: html`<div class="card" data-old="${old}" data-when="${was ? +new Date(was) : ''}" data-id="${id}">
        <div class="card-h">
          ${icon('i-check')}<span class="ch">${id}: ${rupees(old)} → ${rupees(amt)}</span
          ><button class="btn ghost" data-act="undobal">${icon('i-undo')}Undo</button>
        </div>
      </div>
      <p>That's ${rupees(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'} than I had. What was it?</p>
      <div class="chips" data-why>
        ${opts.map(([k, l]) => `<button class="chip" data-r="${k}">${l}</button>`).join('')}
      </div>`,
    after(body) {
      $('[data-why]', body).addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-r]');
        if (!b) return;
        $$('.chip', b.parentElement).forEach((c) => (c.disabled = c !== b));
        b.classList.add('picked');
        addUserMessage(b.textContent);
        const r = b.dataset.r,
          n = Math.abs(diff);
        if (r === 'cash') {
          addEntry({
            at: new Date(state.now),
            amt: n,
            merchant: 'ATM',
            cat: 'Transfer',
            acc: id,
            to: 'Cash',
            dir: 'move',
            src: 'chat',
          });
          accountById('Cash').bal += n;
        } else if (r !== 'adj')
          addEntry({
            at: new Date(state.now),
            amt: n,
            merchant: { food: 'Food', refund: 'Refund', friend: 'Paid back' }[r],
            cat: r === 'food' ? 'Food' : 'Income',
            acc: id,
            dir: r === 'food' ? 'out' : 'in',
            src: 'chat',
          });
        reply(() => ({
          steps: [],
          html: html`<p>
            ${{ adj: `Fixed. It won't count as spending.`, cash: `Moved ${rupees(n)} to Cash. Tell me what you spend it on.`, food: `Logged ${rupees(n)} as food.`, refund: `Logged ${rupees(n)} as a refund.`, friend: `Logged ${rupees(n)} coming in.` }[r]}
          </p>`,
        }));
      });
    },
  };
}

export function replyMove({ amt, from, to, day }) {
  const before = [accountById(from).bal, accountById(to).bal],
    when = day && +day !== +state.today ? timeOn(day, 12) : new Date(state.now),
    nobal = [from, to].filter((id) => balanceIsNewer(id, when));
  addEntry({
    at: when,
    amt,
    merchant: `${from} → ${to}`,
    cat: 'Transfer',
    acc: from,
    to,
    dir: 'move',
    ...(nobal.length && { nobal }),
  });
  if (!nobal.includes(from)) accountById(from).bal = roundPaise(accountById(from).bal - amt);
  if (!nobal.includes(to)) accountById(to).bal = roundPaise(accountById(to).bal + amt);
  return {
    steps: ['Moved'],
    html: html`<div class="card">
        <div class="card-h">
          ${icon('i-check')}<span class="ch"
            >${rupees(amt)} from ${escapeHtml(from)} to ${escapeHtml(to)}</span
          >
        </div>
        <div class="card-f">
          <span>${escapeHtml(from)} ${rupees(before[0])} → <b>${rupees(accountById(from).bal)}</b></span
          ><span>${escapeHtml(to)} ${rupees(before[1])} → <b>${rupees(accountById(to).bal)}</b></span>
        </div>
      </div>
      <p>Not counted as spending.</p>`,
  };
}
