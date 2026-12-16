import { sumOf } from '../finance/engine.js';
import { matchesSearch } from '../finance/ledger.js';
import { $, $$ } from '../lib/dom.js';
import { MONTHS, dayLabel, isoDate, rupees, shortDate, timeLabel } from '../lib/format.js';
import { categoryColor, categoryIcon, escapeHtml, html, icon } from '../lib/markup.js';
import { animateIn } from '../lib/motion.js';
import { DAY, inRange } from '../lib/time.js';
import { CATEGORIES, SOURCES, state } from '../state.js';

export function resetFilters() {
  state.filters = {
    q: '',
    range: 'cycle',
    from: '',
    to: '',
    type: 'all',
    cats: new Set(),
    accs: new Set(),
    srcs: new Set(),
    min: '',
    max: '',
    regret: false,
    late: false,
    sort: 'new',
  };
}

resetFilters();

function rangeOf() {
  return {
    cycle: state.cycle,
    last: state.lastCycle,
    30: state.last30,
    all: { start: new Date(0), end: new Date(8.64e15) },
    custom: {
      start: state.filters.from ? new Date(state.filters.from + 'T00:00') : new Date(0),
      end: state.filters.to ? new Date(+new Date(state.filters.to + 'T00:00') + DAY) : new Date(8.64e15),
    },
  }[state.filters.range];
}

export function filtered() {
  const r = rangeOf(),
    q = state.filters.q.trim().toLowerCase();
  return state.entries
    .filter(
      (t) =>
        inRange(t, r) &&
        (state.filters.type === 'all' || t.dir === state.filters.type) &&
        (!state.filters.cats.size || state.filters.cats.has(t.cat)) &&
        (!state.filters.accs.size || state.filters.accs.has(t.acc) || state.filters.accs.has(t.to)) &&
        (!state.filters.srcs.size || state.filters.srcs.has(t.src)) &&
        (state.filters.min === '' || t.amt >= +state.filters.min) &&
        (state.filters.max === '' || t.amt <= +state.filters.max) &&
        (!state.filters.regret || t.worth === 'no') &&
        (!state.filters.late || t.at.getHours() >= 22) &&
        (!q || matchesSearch(t, q)),
    )
    .sort(
      {
        new: (a, b) => b.at - a.at,
        old: (a, b) => a.at - b.at,
        high: (a, b) => b.amt - a.amt,
        low: (a, b) => a.amt - b.amt,
      }[state.filters.sort],
    );
}

export function syncInputs() {
  $('#q').value = state.filters.q;
  $('#fMin').value = state.filters.min;
  $('#fMax').value = state.filters.max;
  $('#fRegret').checked = state.filters.regret;
  $('#fLate').checked = state.filters.late;
  $('#fFrom').value = state.filters.from;
  $('#fTo').value = state.filters.to;
}

const RANGES = { cycle: 'This cycle', last: 'Last cycle', 30: 'Last 30 days', all: 'Everything' };

export function renderSpends() {
  const list = filtered();
  const whole =
    state.filters.from.endsWith('-01') &&
    state.filters.to ===
      isoDate(new Date(+state.filters.from.slice(0, 4), +state.filters.from.slice(5, 7), 0));
  const rl =
    state.filters.range !== 'custom'
      ? RANGES[state.filters.range]
      : whole
        ? `${MONTHS[+state.filters.from.slice(5, 7) - 1]} ${state.filters.from.slice(0, 4)}`
        : state.filters.from && state.filters.from === state.filters.to
          ? state.filters.from === isoDate(state.today)
            ? 'Today'
            : shortDate(new Date(state.filters.from + 'T00:00'))
          : `${state.filters.from || '…'} → ${state.filters.to || '…'}`;
  const label = (b, set, text) => {
    $(b).classList.toggle('set', set);
    $(b + ' span').textContent = text;
  };
  label('#rangeBtn', state.filters.range !== 'cycle', rl);
  $('#rngCycle').textContent = `Since ${shortDate(state.cycle.start)}`;
  $('#rngLast').textContent =
    `${shortDate(state.lastCycle.start)} – ${shortDate(new Date(+state.lastCycle.end - DAY))}`;
  label(
    '#catBtn',
    state.filters.cats.size > 0,
    state.filters.cats.size === 1
      ? [...state.filters.cats][0]
      : state.filters.cats.size
        ? `${state.filters.cats.size} categories`
        : 'Category',
  );
  label(
    '#accBtn',
    state.filters.accs.size > 0,
    state.filters.accs.size === 1
      ? [...state.filters.accs][0]
      : state.filters.accs.size
        ? `${state.filters.accs.size} accounts`
        : 'Account',
  );
  const more =
    state.filters.srcs.size +
    (state.filters.min !== '' || state.filters.max !== '') +
    state.filters.regret +
    state.filters.late;
  label('#moreBtn', more > 0, more ? `More · ${more}` : 'More');
  label(
    '#sortBtn',
    false,
    { new: 'Newest', old: 'Oldest', high: 'Biggest', low: 'Smallest' }[state.filters.sort],
  );
  $$('#typeSeg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.type === state.filters.type));
  $$('#rangePop [data-range]').forEach((b) =>
    b.setAttribute('aria-checked', b.dataset.range === state.filters.range),
  );
  $$('#sortPop [data-sort]').forEach((b) =>
    b.setAttribute('aria-checked', b.dataset.sort === state.filters.sort),
  );
  const tk = [];
  if (state.filters.range !== 'cycle') tk.push(['range', rl]);
  if (state.filters.type !== 'all')
    tk.push(['type', { out: 'Spent', in: 'In', move: 'Moved' }[state.filters.type]]);
  state.filters.cats.forEach((c) => tk.push(['cats:' + c, c]));
  state.filters.accs.forEach((a) => tk.push(['accs:' + a, a]));
  state.filters.srcs.forEach((s) => tk.push(['srcs:' + s, SOURCES[s][0]]));
  if (state.filters.min !== '' || state.filters.max !== '')
    tk.push([
      'amt',
      `${state.filters.min ? rupees(state.filters.min) : '₹0'} – ${state.filters.max ? rupees(state.filters.max) : 'any'}`,
    ]);
  if (state.filters.regret) tk.push(['regret', 'Regretted']);
  if (state.filters.late) tk.push(['late', 'After 10 pm']);
  if (state.filters.q) tk.push(['q', `“${state.filters.q}”`]);
  $('#tokens').innerHTML =
    tk
      .map(
        ([k, l]) =>
          html`<span class="token"
            >${escapeHtml(l)}<button data-tok="${escapeHtml(k)}" aria-label="Remove ${escapeHtml(l)}">
              ${icon('i-x')}
            </button></span
          >`,
      )
      .join('') + (tk.length ? `<button class="clear" data-act="clearf">Clear</button>` : '');
  $('#sum').innerHTML = html`<div>Count<b>${list.length}</b></div>
    <div>Spent<b>${rupees(sumOf(list.filter((t) => t.dir === 'out')))}</b></div>
    <div>In<b class="in">${rupees(sumOf(list.filter((t) => t.dir === 'in')))}</b></div>
    <button class="btn" data-act="askabout">${icon('i-chat')}Ask about these</button>`;
  if (!list.length) {
    $('#txs').innerHTML = html`<li class="none">
      Nothing matches. <button class="fig" data-act="clearf">Clear filters</button>
    </li>`;
    return;
  }
  const byDay = state.filters.sort === 'new' || state.filters.sort === 'old';
  let day = null;
  $('#txs').innerHTML = list
    .map((t) => {
      let h = '';
      if (byDay && isoDate(t.at) !== day) {
        day = isoDate(t.at);
        h = html`<li class="dayh">
          <span>${dayLabel(t.at)}</span
          ><span>${rupees(sumOf(list.filter((x) => isoDate(x.at) === day && x.dir === 'out')))}</span>
        </li>`;
      }
      return (
        h +
        html`<li class="tx${state.selectedId === t.id ? ' sel' : ''}" data-tx="${t.id}" tabindex="0">
          ${categoryIcon(t.cat)}<span class="m"
            ><b>${escapeHtml(t.merchant)}</b
            ><small
              >${timeLabel(t.at)}${t.worth === 'no' ? ` · <span class="regret">regretted</span>` : ''}</small
            ></span
          ><span class="c">${escapeHtml(t.cat)}</span
          ><span class="a"
            >${t.dir === 'move' ? `${escapeHtml(t.acc)} → ${escapeHtml(t.to)}` : escapeHtml(t.acc)}</span
          ><span class="v ${t.dir}">${t.dir === 'in' ? '+' : ''}${rupees(t.amt)}</span>
        </li>`
      );
    })
    .join('');
}

const checkboxes = (key, entries) =>
  entries
    .map(
      ([v, label, extra = '']) =>
        html`<label class="chk"
          ><input
            type="checkbox"
            data-f="${key}"
            value="${v}"
            ${state.filters[key].has(v) ? 'checked' : ''}
          />${label}${extra}</label
        >`,
    )
    .join('');

export function buildCategoryFilter() {
  const r = rangeOf(),
    n = {};
  state.entries.forEach((t) => inRange(t, r) && (n[t.cat] = (n[t.cat] || 0) + 1));
  $('#catPop').innerHTML = checkboxes(
    'cats',
    Object.keys(CATEGORIES).map((c) => [
      c,
      `<i style="--c:${categoryColor(c)}"></i>${c}`,
      `<small>${n[c] || 0}</small>`,
    ]),
  );
}

export function buildAccountFilter() {
  $('#accPop').innerHTML = checkboxes(
    'accs',
    state.accounts.map((a) => [a.id, a.id, `<small>${rupees(a.bal)}</small>`]),
  );
}

export function buildSourceFilter() {
  $('#srcList').innerHTML = checkboxes(
    'srcs',
    Object.entries(SOURCES).map(([k, [l]]) => [k, l]),
  );
}

export function openDetail(id) {
  const t = state.entries.find((x) => x.id === +id);
  state.selectedId = t.id;
  const src =
    t.src === 'sms'
      ? `From a ${escapeHtml(t.acc)} SMS${t.raw ? `<code>${escapeHtml(t.raw)}</code>` : ''}`
      : { chat: `You told me`, screenshot: 'From a screenshot', statement: 'From a bank statement' }[t.src];
  $('#detail').innerHTML = html`<div class="dh">
      ${categoryIcon(t.cat)}${escapeHtml(t.merchant)}<button
        class="sqr"
        data-act="closedetail"
        aria-label="Close"
      >
        ${icon('i-x')}
      </button>
    </div>
    <div class="db">
      <div class="amt">
        ${t.dir === 'in' ? '+' : ''}${rupees(t.amt)}<small>${dayLabel(t.at)}, ${timeLabel(t.at)}</small>
      </div>
      <div class="two" style="padding:0">
        <label class="field"
          >Category<select class="input" data-edit="cat">
            ${Object.keys(CATEGORIES)
              .map((c) => `<option ${c === t.cat ? 'selected' : ''}>${escapeHtml(c)}</option>`)
              .join('')}
          </select></label
        >
        <label class="field"
          >Account<select class="input" data-edit="acc" ${t.dir === 'move' ? ' disabled' : ''}>
            ${state.accounts.map((a) => `<option ${a.id === t.acc ? 'selected' : ''}>${escapeHtml(a.id)}</option>`).join('')}
          </select></label
        >
      </div>
      ${t.dir === 'out' ? html`<div class="chips"><button class="chip${t.worth === 'yes' ? ' picked' : ''}" data-worth-set="yes">${icon('i-yes')}Worth it</button><button class="chip${t.worth === 'no' ? ' picked' : ''}" data-worth-set="no">${icon('i-no')}Regret it</button></div>` : ''}
      <label class="field">Note<input class="input" data-edit="note" value="${escapeHtml(t.note)}" /></label>
      <div class="src">${src}</div>
    </div>
    <div class="dd">
      <button class="btn danger" data-act="deltx">${icon('i-trash')}Delete</button
      ><button class="btn" data-act="asktx">${icon('i-chat')}Ask</button>
    </div>`;
  const was = $('#split').classList.contains('open');
  $('#split').classList.add('open');
  $$('.tx').forEach((r) => r.classList.toggle('sel', +r.dataset.tx === t.id));
  if (!was)
    animateIn($('#detail'), innerWidth > 1080 ? { x: 20, y: 0, duration: 0.45 } : { y: 80, duration: 0.45 });
}

export function closeDetail() {
  state.selectedId = null;
  $('#split').classList.remove('open');
  $$('.tx.sel').forEach((r) => r.classList.remove('sel'));
}
