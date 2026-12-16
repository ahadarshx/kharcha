import { forgetLearning, recordChoice } from './ai/learning.js';
import { applyProposal, refuseProposal } from './chat/agent.js';
import { prefill, renderAttachments } from './chat/composer.js';
import { keepChat, newChat, openChat, renderHistory } from './chat/history.js';
import { send } from './chat/router.js';
import { deleteCategory } from './finance/categories.js';
import { monthlyFigures, moneySummary } from './finance/engine.js';
import { movesBalance, removeEntry } from './finance/ledger.js';
import { $, $$, toast } from './lib/dom.js';
import { roundPaise, rupees, shortDate } from './lib/format.js';
import { icon } from './lib/markup.js';
import { animateIn } from './lib/motion.js';
import { LIMITS, accountById, state } from './state.js';
import { renderCategories, setRowOpen } from './views/categories.js';
import { renderGoals } from './views/goals.js';
import { renderHome } from './views/home.js';
import { renderInsights } from './views/insights.js';
import { addAccountRow, nextOnboardingStep } from './views/onboarding.js';
import { closePopover, goTo, openPalette, showView, toggleSide } from './views/shell.js';
import { closeDetail, filtered, openDetail, renderSpends, resetFilters, syncInputs } from './views/spends.js';
import { forget, renderStatus } from './views/status.js';

const selectedEntry = () => state.entries.find((t) => t.id === state.selectedId);

function finishCard(button, title) {
  const card = button.closest('.card');
  card.classList.add('undone');
  const heading = $('.ch', card);
  if (title && heading) heading.textContent = title;
  button.remove();
  renderHome();
}

function settleProposal(button, label) {
  const chips = $$('.chip', button.parentElement);
  chips.forEach((chip) => (chip.disabled = true));
  button.classList.add('picked');
  button.textContent = label;
  renderHome();
  keepChat();
}

// buttons with data-act="name"
const ACTIONS = {
  newchat: newChat,
  search: openPalette,
  side: toggleSide,
  closedetail: closeDetail,
  attach: () => $('#file').click(),
  obadd: addAccountRow,
  obskip: () => nextOnboardingStep(true),
  obdel: (button) => button.closest('.ob-acct').remove(),
  forget: (button) => forget(+button.dataset.i),

  approve(button) {
    applyProposal(button.closest('.card'));
    settleProposal(button, 'Done');
  },

  decline(button) {
    refuseProposal(button.closest('.card'));
    settleProposal(button, 'Skipped');
  },

  // one tap here is clear enough to hide the idea
  notforme(button) {
    recordChoice(button.dataset.key, 'no');
    recordChoice(button.dataset.key, 'no');
    renderInsights();
    renderHome();
  },

  relearn() {
    forgetLearning();
    renderStatus();
    renderHome();
  },

  older() {
    const shown = $$('#hist [data-chat]').length;
    state.historyShown += 25;
    renderHistory();
    animateIn($$('#hist [data-chat]').slice(shown), { y: 8, stagger: 0.015, duration: 0.35 });
  },

  cattoggle(button) {
    const row = button.closest('.crow');
    const { cat } = row.dataset;
    const other = $$('#catPage .crow').find((r) => r.dataset.cat === state.openCategory && r !== row);
    if (other) setRowOpen(other, false);
    state.openCategory = state.openCategory === cat ? null : cat;
    setRowOpen(row, state.openCategory === cat);
  },

  newcat() {
    const form = $('#newcat');
    form.hidden = !form.hidden;
    if (form.hidden) return;
    animateIn(form, { y: -8, duration: 0.35 });
    form.name.focus();
  },

  unrule(button) {
    const { cat } = button.closest('.crow').dataset;
    state.rules = state.rules.filter((r) => !(r.cat === cat && r.match === button.dataset.match));
    renderCategories();
  },

  delcat(button) {
    const { cat } = button.closest('.crow').dataset;
    deleteCategory(cat);
    state.openCategory = null;
    renderCategories();
    toast(`Deleted ${cat}. Its spends moved to Other.`);
  },

  clearf() {
    resetFilters();
    syncInputs();
    renderSpends();
  },

  askabout() {
    const tags = $$('#tokens .token').map((token) => token.textContent);
    const count = filtered().length;
    newChat();
    prefill(`About these ${count} spends${tags.length ? ` (${tags.join(', ')})` : ''}: `);
  },

  asktx() {
    const entry = selectedEntry();
    closeDetail();
    newChat();
    prefill(`About ${rupees(entry.amt)} at ${entry.merchant} on ${shortDate(entry.at)}: `);
  },

  deltx() {
    const entry = selectedEntry();
    removeEntry(entry);
    closeDetail();
    renderSpends();
    toast(`Deleted ${entry.merchant}`);
  },

  useplan(button) {
    const plan = JSON.parse(button.dataset.plan);
    const now = moneySummary();
    const { income, fixed } = monthlyFigures();
    const spare = now.avail - now.billsDue - Math.max(0, plan.save - now.saved);
    // if this month can't cover the new target, start it next payday
    const startsLater = spare < ((income - fixed - plan.save) / 30) * now.daysLeft;
    Object.assign(LIMITS, plan.limits);
    state.saveGoal = plan.save;
    if (startsLater) state.profile.saveAfter = state.now.toISOString();
    else delete state.profile.saveAfter;
    button.disabled = true;
    button.classList.add('picked');
    renderHome();
    keepChat();
    toast(startsLater ? 'Plan set. Saving starts from your next payday.' : 'Plan set. See it in Categories.');
  },

  skipwish(button) {
    const [[name, price]] = state.wishes.splice(+button.dataset.i, 1);
    renderGoals();
    toast(`Skipped ${name}. ${rupees(price)} not spent.`);
  },

  buywish(button) {
    const [[name, price]] = state.wishes.splice(+button.dataset.i, 1);
    newChat();
    prefill(`${price} ${name.toLowerCase()} from `);
  },

  undo(button) {
    const card = button.closest('.card');
    if (!card.items) return toast('Undo only works right after saving. Delete it in Spends instead.');
    const title = card.classList.contains('open') ? 'Cancelled' : 'Undone';
    for (const item of [...card.items].reverse()) {
      if (!item.tx) continue;
      const account = accountById(item.acc);
      if (movesBalance(item.tx, item.acc)) account.bal = roundPaise(account.bal - item.delta);
      state.entries = state.entries.filter((t) => t !== item.tx);
      item.tx = null;
    }
    state.queue = state.queue.filter((item) => !card.items.includes(item));
    $$('.chip', card.parentElement).forEach((chip) => (chip.disabled = true));
    finishCard(button, title);
  },

  putback(button) {
    const card = button.closest('.card');
    if (!card.back) return toast('Undo only works right after the change.');
    card.back();
    card.back = null;
    $('p', card.parentElement)?.remove();
    finishCard(button, 'Put back');
  },

  undobal(button) {
    const { id, old, when } = button.closest('.card').dataset;
    Object.assign(accountById(id), { bal: +old, when: when ? new Date(+when) : undefined });
    finishCard(button);
  },
};

const FILTER_RESETS = {
  range: { range: 'cycle', from: '', to: '' },
  type: { type: 'all' },
  amt: { min: '', max: '' },
  regret: { regret: false },
  late: { late: false },
  q: { q: '' },
};

// anything else you can tap, matched in order
const TARGETS = [
  ['[data-go]', (el) => goTo(JSON.parse(el.dataset.go))],
  ['.nav [data-view]', (el) => (el.dataset.view === 'chat' ? newChat() : showView(el.dataset.view))],
  ['[data-prefill]', (el) => prefill(el.dataset.prefill)],
  ['[data-chat]', (el) => openChat(el.dataset.chat)],
  ['[data-tx]', (el) => openDetail(el.dataset.tx)],

  [
    '[data-say]',
    (el) => {
      if (el.classList.contains('chip')) el.disabled = true;
      if (el.closest('[data-ask]')) el.classList.add('picked');
      send(el.dataset.say, true);
    },
  ],

  [
    '[data-res]',
    (el) => {
      goTo({ view: 'spends', f: { range: 'all', q: $('#palQ').value.trim() } });
      if (el.dataset.res !== 'all') openDetail(el.dataset.res);
    },
  ],

  [
    '[data-model]',
    (el) => {
      state.model = el.dataset.model;
      if (state.model === 'Deep' && !state.status.deep)
        toast(`The Deep model isn't installed yet, so I'll use Quick.`);
      $$('[data-model]').forEach((option) => option.setAttribute('aria-checked', option === el));
      const symbol = icon(state.model === 'Quick' ? 'i-bolt' : 'i-brain');
      $('#modelBtn').innerHTML = `${symbol}<span>${state.model}</span>${icon('i-chev')}`;
      closePopover();
    },
  ],

  [
    '[data-rm]',
    (el) => {
      state.attachments.splice(+el.dataset.rm, 1);
      renderAttachments();
    },
  ],

  [
    '[data-worth]',
    (el) => {
      state.entries.at(-1).worth = el.dataset.worth;
      $$('.chip', el.parentElement).forEach((chip) => (chip.disabled = chip !== el));
      el.classList.add('picked');
    },
  ],

  [
    '[data-worth-set]',
    (el) => {
      const entry = selectedEntry();
      entry.worth = entry.worth === el.dataset.worthSet ? null : el.dataset.worthSet;
      renderSpends();
      openDetail(entry.id);
    },
  ],

  [
    '[data-range]',
    (el) => {
      Object.assign(state.filters, { range: el.dataset.range, from: '', to: '' });
      syncInputs();
      closePopover();
      renderSpends();
    },
  ],

  [
    '[data-sort]',
    (el) => {
      state.filters.sort = el.dataset.sort;
      closePopover();
      renderSpends();
    },
  ],

  [
    '[data-type]',
    (el) => {
      state.filters.type = el.dataset.type;
      renderSpends();
    },
  ],

  [
    '[data-tok]',
    (el) => {
      const [key, value] = el.dataset.tok.split(':');
      if (value) state.filters[key].delete(value);
      else Object.assign(state.filters, FILTER_RESETS[key]);
      syncInputs();
      renderSpends();
    },
  ],
];

export function runAction(target) {
  for (const [selector, run] of TARGETS) {
    const el = target.closest(selector);
    if (el) return (run(el), true);
  }
  const button = target.closest('[data-act]');
  if (!button || !ACTIONS[button.dataset.act]) return false;
  ACTIONS[button.dataset.act](button);
  return true;
}
