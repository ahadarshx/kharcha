import { $, $$ } from '../lib/dom.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { animateIn } from '../lib/motion.js';
import { state } from '../state.js';
import { queueSave } from '../store.js';
import { showView } from './shell.js';
import { renderProfile } from './status.js';

const accountRow = (name = '', bal = '') =>
  html`<div class="ob-acct">
    <input
      class="input"
      name="an"
      value="${escapeHtml(name)}"
      placeholder="Account"
      aria-label="Account name"
    /><label class="money"
      ><span>₹</span
      ><input
        class="input"
        name="ab"
        type="number"
        step="0.01"
        inputmode="decimal"
        value="${bal}"
        placeholder="0"
        aria-label="Balance" /></label
    ><button type="button" class="sqr" data-act="obdel" aria-label="Remove">${icon('i-x')}</button>
  </div>`;

export function renderOnboarding() {
  const steps = html`<div class="ob-steps">
    ${[0, 1, 2].map((i) => `<i class="${i <= state.onboardStep ? 'on' : ''}"></i>`).join('')}
  </div>`;
  $('#obForm').innerHTML =
    steps +
    [
      html`<span class="mark lg"></span>
        <h1>Hi. What should I call you?</h1>
        <input
          class="input"
          name="me"
          value="${escapeHtml(state.userName)}"
          required
          autofocus
          aria-label="Your name"
        />
        <p class="ob-err" id="obErr"></p>
        <div class="ob-foot"><button class="btn primary">Continue</button></div>`,
      html`<h1>What's in your accounts right now?</h1>
        <p>Roughly is fine. You can fix it later by telling me.</p>
        <div class="ob-accts" id="obAccts">
          ${(state.accounts.length ? state.accounts.map((a) => accountRow(a.id, a.bal)) : [accountRow('Bank'), accountRow('Cash')]).join('')}
        </div>
        <button type="button" class="add" data-act="obadd">${icon('i-plus')}Add account</button>
        <p class="ob-err" id="obErr"></p>
        <div class="ob-foot"><button class="btn primary">Continue</button></div>`,
      html`<h1>How much do you want to save each month?</h1>
        <p>I'll hold it back before telling you what's safe to spend.</p>
        <div class="ob-acct" style="grid-template-columns:1fr">
          <label class="money"
            ><span>₹</span
            ><input
              class="input"
              name="save"
              type="number"
              inputmode="numeric"
              value="${state.saveGoal || ''}"
              placeholder="e.g. 5000"
              aria-label="Monthly savings"
              style="text-align:left"
          /></label>
        </div>
        <p class="ob-err" id="obErr"></p>
        <div class="ob-foot">
          <button class="btn primary">Start</button
          ><button type="button" class="btn ghost" data-act="obskip">Skip</button>
        </div>`,
    ][state.onboardStep];
  $('#obForm input')?.focus();
  animateIn($$('#obForm > *'), { y: 10, stagger: 0.05 });
}

export function addAccountRow() {
  $('#obAccts').insertAdjacentHTML('beforeend', accountRow());
  $('#obAccts .ob-acct:last-child input').focus();
}

export function nextOnboardingStep(skip) {
  const f = $('#obForm'),
    err = (m) => ($('#obErr').textContent = m);
  if (state.onboardStep === 0) state.userName = f.me.value.trim();
  if (state.onboardStep === 1) {
    const rows = $$('.ob-acct', f)
      .map((r) => [r.querySelector('[name=an]').value.trim(), r.querySelector('[name=ab]').value])
      .filter(([n]) => n);
    if (!rows.length) return err('Add at least one account.');
    if (new Set(rows.map(([n]) => n.toLowerCase())).size < rows.length)
      return err('Two accounts have the same name.');
    state.accounts = rows.map(([id, b]) => ({ id, bal: +b || 0, how: 'You told me', when: new Date() }));
  }
  if (state.onboardStep === 2) {
    state.saveGoal = skip ? 0 : Math.max(0, +f.save.value || 0);
    state.onboarded = true;
    $('#onboard').hidden = true;
    renderProfile();
    showView('chat');
    queueSave();
    return;
  }
  state.onboardStep++;
  renderOnboarding();
  queueSave();
}
