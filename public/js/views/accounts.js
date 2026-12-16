import { moneySummary } from '../finance/engine.js';
import { $ } from '../lib/dom.js';
import { dayLabel, rupees } from '../lib/format.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { DAY } from '../lib/time.js';
import { state } from '../state.js';

export function renderAccounts() {
  const e = moneySummary();
  $('#accPage').innerHTML = html`<div class="head">
      <h1>Accounts</h1>
      <p>${rupees(e.avail)} in total</p>
    </div>
    <section class="panel glass">
      ${state.accounts
        .map((a) => {
          const old = !/cash/i.test(a.id) && (state.now - new Date(a.when)) / DAY > 3;
          return html`<div class="acct">
            <span class="logo"
              >${/cash/i.test(a.id) ? icon('i-wallet') : escapeHtml(a.id.slice(0, 3).toUpperCase())}</span
            >
            <div>
              <b>${escapeHtml(a.id)}</b
              ><small class="${old ? 'drift' : ''}"
                >${a.how} · ${dayLabel(new Date(a.when))}${old ? ' · may be off' : ''}</small
              >
            </div>
            <span class="bal">${rupees(a.bal)}</span
            ><button class="btn ghost" data-prefill="${escapeHtml(a.id)} balance is ">
              ${icon('i-pen')}Fix
            </button>
          </div>`;
        })
        .join('')}
    </section>
    <form class="inline" data-form="acct" style="margin-top:14px">
      <input
        class="input"
        name="name"
        required
        placeholder="New account, e.g. HDFC"
        aria-label="Account name"
      /><input
        class="input"
        name="bal"
        type="number"
        step="0.01"
        inputmode="decimal"
        placeholder="Balance ₹"
        aria-label="Balance"
      /><button class="btn">Add account</button>
    </form>`;
}
