import { isSalary, moneySummary } from '../finance/engine.js';
import { $ } from '../lib/dom.js';
import { rupees, shortDate } from '../lib/format.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { DAY } from '../lib/time.js';
import { state } from '../state.js';

export function renderGoals() {
  const e = moneySummary();
  const sal = state.entries.filter(isSalary).sort((a, b) => b.at - a.at)[0]?.amt;
  $('#goalPage').innerHTML = html`<div class="head">
      <h1>Goals</h1>
      <button class="btn primary" data-prefill="Goal ">${icon('i-plus')}New goal</button>
      <p>
        ${state.saveGoal ? `${rupees(state.saveGoal)} a month · ${rupees(e.pending)} to go this month` : `No monthly target. Tell me “save 5k a month”.`}
      </p>
    </div>
    <section class="panel glass">
      ${state.goals.length ? '' : '<p class="note">No goals yet. Try “goal Goa trip 30k by March”.</p>'}${state.goals
        .map((g) => {
          const p = g.saved / g.target,
            months = g.by && Math.max(1, (g.by - state.now) / (30.4 * DAY));
          const behind = g.by ? Math.round(g.target * ((state.now - g.from) / (g.by - g.from)) - g.saved) : 0,
            late = behind > g.target * 0.02;
          return html`<div class="goal">
            <div class="t">
              <b>${escapeHtml(g.name)}</b><span>${rupees(g.saved)} of ${rupees(g.target)}</span>
            </div>
            <div class="bar"><i class="${late ? 'warn' : ''}" style="width:${p * 100}%"></i></div>
            <div class="m">
              ${g.by ? html`<span class="tag ${late ? 'warn' : ''}">${late ? `${rupees(behind)} behind` : 'On track'}</span>By ${shortDate(g.by)} · ${rupees(Math.ceil((g.target - g.saved) / months / 100) * 100)} a month` : `${Math.round(p * 100)}% · no date`}
            </div>
          </div>`;
        })
        .join('')}
    </section>
    <section class="panel glass" style="margin-top:14px">
      <h2>Wait 48 hours <button class="btn" data-prefill="Wishlist ">${icon('i-plus')}Add</button></h2>
      ${state.wishes.length ? '' : '<p class="note">Want something? Add it here and decide in 48 hours.</p>'}${state.wishes
        .map(([name, price, added], i) => {
          const left = Math.ceil(48 - (state.now - added) / 36e5);
          return html`<div class="wish">
            <div>
              <b>${escapeHtml(name)}</b
              ><small
                >${rupees(price)}${sal ? ` · ${Math.round(price / (sal / 176))} hours of work` : ''}</small
              >
            </div>
            ${left > 0 ? `<span class="clock">${icon('i-clock')}${left}h</span>` : html`<button class="btn ghost" data-act="skipwish" data-i="${i}">Skip</button><button class="btn" data-act="buywish" data-i="${i}">Buy</button>`}
          </div>`;
        })
        .join('')}
    </section>`;
}
