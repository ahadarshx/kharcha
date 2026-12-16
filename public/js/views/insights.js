import { everydaySpends, sumOf } from '../finance/engine.js';
import { savingIdeas } from '../finance/insights.js';
import { $ } from '../lib/dom.js';
import { rupees, shortDate } from '../lib/format.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { countingFigure } from '../lib/motion.js';
import { DAY } from '../lib/time.js';
import { state } from '../state.js';

export function renderInsights() {
  const f = savingIdeas(),
    r = everydaySpends(state.last30),
    hours = Array(24).fill(0);
  r.forEach((t) => (hours[t.at.getHours()] += t.amt));
  const hmax = Math.max(1, ...hours),
    we = sumOf(r.filter((t) => t.at.getDay() % 6 === 0)) / 8,
    wd = sumOf(r.filter((t) => t.at.getDay() % 6)) / 22;
  const stale = state.accounts.filter((a) => !/cash/i.test(a.id) && (state.now - new Date(a.when)) / DAY > 3);
  const pats = [
    r.length >= 10 &&
      we &&
      wd &&
      html`<li>
        <div class="grow">
          <b>Weekends cost ${Math.abs(Math.round((we / wd - 1) * 100))}% ${we >= wd ? 'more' : 'less'}</b
          ><small>${rupees(we)} vs ${rupees(wd)} a day</small>
        </div>
      </li>`,
    ...stale.map(
      (a) =>
        html`<li>
          <div class="grow">
            <b>${escapeHtml(a.id)} may be off</b><small>Last checked ${shortDate(new Date(a.when))}</small>
          </div>
          <button class="btn" data-prefill="${escapeHtml(a.id)} balance is ">Fix</button>
        </li>`,
    ),
  ].filter(Boolean);
  $('#insPage').innerHTML =
    (f.list.length
      ? html`<p class="headline">You could keep <em>${countingFigure(f.total)} a month.</em></p>
          <p class="note" style="margin-bottom:22px">From the last 30 days.</p>`
      : html`<p class="headline">Nothing to fix yet.</p>
          <p class="note" style="margin-bottom:22px">
            Log a couple of weeks of spending and I'll find where it leaks.
          </p>`) +
    `
  ${
    f.list.length
      ? `<section class="panel glass">${f.list
          .map(
            (x) =>
              html`<div class="fix">
                <h3>${escapeHtml(x.title)}</h3>
                <div class="gain">${rupees(x.gain)}<small>a month</small></div>
                <p>${escapeHtml(x.body)}</p>
                <div class="acts">
                  <button class="btn" data-go="${escapeHtml(JSON.stringify({ view: 'spends', f: x.f }))}">
                    ${icon('i-list')}See them</button
                  ><button class="btn ghost" data-say="${escapeHtml(x.ask)}">${icon('i-chat')}Ask</button
                  ><button class="btn ghost" data-act="notforme" data-key="${escapeHtml(x.key)}">
                    Not for me
                  </button>
                </div>
              </div>`,
          )
          .join('')}</section>`
      : ''
  }
  <div class="grid g2" style="margin-top:14px">
    <section class="panel glass"><h2>By hour</h2><svg class="chart" viewBox="0 0 720 164" role="img" aria-label="Spending by hour">${hours
      .map((v, i) => {
        const h = Math.max(2, (v / hmax) * 130),
          x = 10 + i * 29.6;
        return html`<rect
            x="${x}"
            y="${132 - h}"
            class="hbar"
            width="21"
            height="${h}"
            rx="5"
            fill="${i >= 22 ? 'var(--warn)' : 'var(--accent)'}"
            opacity="${i >= 22 ? 1 : 0.5}"
            ><title>${i}:00 · ${rupees(v)}</title></rect
          >${i % 3 ? '' : html`<text class="axis" x="${x + 10}" y="156" text-anchor="middle">${i % 12 || 12}${i < 12 ? 'a' : 'p'}</text>`}`;
      })
      .join('')}</svg>
      <p class="note">${sumOf(r) ? `After 10 pm is ${Math.round((f.lateSum / sumOf(r)) * 100)}% of everyday spending.` : 'Nothing in the last 30 days yet.'}</p></section>
    <section class="panel glass"><h2>Patterns</h2>${pats.length ? `<ul class="list">${pats.join('')}</ul>` : '<p class="note">None yet.</p>'}</section>
  </div>`;
}
