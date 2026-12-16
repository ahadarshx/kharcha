import { runAction } from './actions.js';
import { warmUpModel } from './ai/extract.js';
import { autosize, renderAttachments } from './chat/composer.js';
import { keepChat, renderHistory } from './chat/history.js';
import { send } from './chat/router.js';
import { addCategory, addRule } from './finance/categories.js';
import { tick } from './finance/engine.js';
import { api } from './lib/api.js';
import { $, app, input, sendBtn, toast } from './lib/dom.js';
import { html } from './lib/markup.js';
import { LIMITS, accountById, state } from './state.js';
import { currentMeta, lastSaved, loadMeta, queueSave, saveNow } from './store.js';
import { renderAccounts } from './views/accounts.js';
import { renderCategories } from './views/categories.js';
import { renderHome } from './views/home.js';
import { nextOnboardingStep, renderOnboarding } from './views/onboarding.js';
import {
  closePalette,
  closePopover,
  openPalette,
  renderPalette,
  setRail,
  togglePopover,
  toggleSide,
} from './views/shell.js';
import { closeDetail, openDetail, renderSpends } from './views/spends.js';
import { refreshStatus, renderProfile } from './views/status.js';

document.addEventListener('click', ({ target }) => {
  const inside = (selector) => target.closest(selector);
  if (inside('#palette') && !inside('.pal')) return closePalette();
  if (inside('.pal .res')) closePalette();
  const opener = inside('[data-pop]');
  if (opener) return togglePopover(opener.dataset.pop, opener);
  if (state.openPopover && !inside('.pop')) closePopover();
  if (!runAction(target) && !inside('.side')) app.classList.remove('drawer');
});

document.addEventListener('submit', (ev) => {
  const f = ev.target,
    d = new FormData(f),
    c = f.closest('.crow')?.dataset.cat;
  ev.preventDefault();
  if (f.id === 'obForm') return nextOnboardingStep();
  if (f.dataset.form === 'acct') {
    const n = d.get('name').trim();
    if (accountById(n)) return toast(`You already have ${n}.`);
    state.accounts.push({ id: n, bal: +d.get('bal') || 0, how: 'You told me', when: new Date() });
    renderAccounts();
    return toast(`Added ${n}`);
  }
  if (f.id === 'newcat') {
    const n = addCategory(d.get('name'), d.get('colour'));
    if (+d.get('limit')) LIMITS[n] = +d.get('limit');
    state.openCategory = n;
    renderCategories();
    return toast(`Added ${n}`);
  }
  if (f.dataset.form === 'rule' && d.get('shop').trim()) {
    const n = addRule(d.get('shop'), c);
    renderCategories();
    return toast(n ? `Moved ${n} past ${n === 1 ? 'spend' : 'spends'} to ${c}` : 'Rule added');
  }
  if (f.dataset.form === 'limit') {
    if (+d.get('amt')) LIMITS[c] = +d.get('amt');
    else delete LIMITS[c];
    renderCategories();
    return toast('Limit saved');
  }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'file') {
    for (const f of t.files) {
      const img = f.type.startsWith('image/');
      state.attachments.push({
        kind: img ? 'shot' : 'stmt',
        ic: img ? 'i-image' : 'i-file',
        name: f.name,
        url: img ? URL.createObjectURL(f) : null,
        file: f,
      });
    }
    t.value = '';
    renderAttachments();
    input.focus();
  }
  if (t.dataset.f) {
    t.checked ? state.filters[t.dataset.f].add(t.value) : state.filters[t.dataset.f].delete(t.value);
    renderSpends();
  }
  if (t.id === 'fRegret' || t.id === 'fLate') {
    state.filters[t.id === 'fRegret' ? 'regret' : 'late'] = t.checked;
    renderSpends();
  }
  if (t.id === 'fFrom' || t.id === 'fTo') {
    Object.assign(state.filters, { range: 'custom', from: $('#fFrom').value, to: $('#fTo').value });
    renderSpends();
  }
  if (t.dataset.edit) {
    const tx = state.entries.find((x) => x.id === state.selectedId),
      sign = tx.dir === 'in' ? 1 : -1;
    if (t.dataset.edit === 'acc') {
      if (accountById(tx.acc)) accountById(tx.acc).bal -= sign * tx.amt;
      accountById(t.value).bal += sign * tx.amt;
    }
    tx[t.dataset.edit] = t.value;
    renderSpends();
    openDetail(tx.id);
    toast('Saved');
  }
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'q') {
    state.filters.q = t.value;
    renderSpends();
  }
  if (t.id === 'fMin' || t.id === 'fMax') {
    state.filters.min = $('#fMin').value;
    state.filters.max = $('#fMax').value;
    renderSpends();
  }
  if (t.id === 'palQ') renderPalette();
  if (t === input) autosize();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    closePopover();
    closeDetail();
    closePalette();
    app.classList.remove('drawer');
  }
  if (ev.target.id === 'palQ' && ev.key === 'Enter') $('#palRes .res')?.click();
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'k') {
    ev.preventDefault();
    openPalette();
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key === '.') {
    ev.preventDefault();
    toggleSide();
  }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.tx')) {
    ev.preventDefault();
    openDetail(ev.target.dataset.tx);
  }
  if (ev.target === input && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    send();
  }
});

sendBtn.addEventListener('click', () => send());

setRail(localStorage.getItem('kharcha-side') === 'off');

['click', 'change', 'submit'].forEach((t) => document.addEventListener(t, queueSave));

addEventListener('beforeunload', () => {
  keepChat();
  clearTimeout(state.saveTimer);
  saveNow();
});

async function boot() {
  let d;
  try {
    d = await api('/api/load');
  } catch {
    document.body.innerHTML = html`<p style="padding:40px;max-width:520px">
      Kharcha's server isn't running. Start it with <code>npm start</code>, then reload.
    </p>`;
    return;
  }
  if (d.meta) loadMeta(d.meta);
  state.entries = d.tx.map((t) => ({ ...t, at: new Date(t.at) }));
  state.nextId = state.entries.reduce((m, t) => Math.max(m, t.id), 0) + 1;
  state.chats = d.chats.map((c) => ({ ...c, at: new Date(c.at), html: undefined }));
  lastSaved.meta = JSON.stringify(currentMeta());
  state.entries.forEach((t) => lastSaved.tx.set(t.id, JSON.stringify(t)));
  tick();
  if (state.accounts.length) input.placeholder = `Spent 200 on lunch from ${state.accounts[0].id}…`;
  renderProfile();
  renderHistory();
  renderHome();
  refreshStatus();
  if (!state.onboarded) {
    $('#onboard').hidden = false;
    renderOnboarding();
  }
}

input.addEventListener('focus', warmUpModel);

boot();
