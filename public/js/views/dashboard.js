import { moneySummary, spendByCategory, spendTrend, sumOf } from '../finance/engine.js';
import { $ } from '../lib/dom.js';
import { rupees, shortDate } from '../lib/format.js';
import { categoryColor, categoryIcon, escapeHtml, figureLink, html, icon } from '../lib/markup.js';
import { countingFigure } from '../lib/motion.js';
import { DAY, inRange } from '../lib/time.js';
import { EVERYDAY, state } from '../state.js';

export function renderDashboard() {
  const e = moneySummary(),
    t = spendTrend(),
    cats = spendByCategory(state.cycle),
    was = spendByCategory({
      start: state.lastCycle.start,
      end: new Date(+state.lastCycle.start + (state.now - state.cycle.start)),
    });
  const rows = Object.entries(cats)
    .filter(([c]) => EVERYDAY.has(c))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const W = 720,
    H = 200,
    max = Math.ceil(Math.max(1000, ...t.last, ...t.now) / 5000) * 5000;
  const x = (i) => 50 + (i / (t.len - 1)) * (W - 66),
    y = (v) => 10 + (1 - v / max) * (H - 38);
  const path = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const regret = state.entries.filter((x) => inRange(x, state.cycle) && x.worth === 'no');
  const ACC_C = ['var(--accent)', 'var(--c-trans)', 'var(--c-subs)', 'var(--c-fun)'];
  const regCat = Object.entries(regret.reduce((m, x) => ((m[x.cat] = (m[x.cat] || 0) + x.amt), m), {})).sort(
    (a, b) => b[1] - a[1],
  )[0]?.[0];
  $('#dashPage').innerHTML = html`<div class="head">
      <h1>Dashboard</h1>
      <p>Day ${e.elapsed + 1} of ${t.len} · payday around ${shortDate(state.cycle.end)}</p>
    </div>
    <div class="grid g2">
      <section class="panel glass">
        <h2>Left today</h2>
        <div class="lead">${countingFigure(e.left)} <small>of ${rupees(e.perDay)} a day</small></div>
        <p class="note">
          ${rupees(e.avail)} in your accounts, less ${rupees(e.pending)} to save and ${rupees(e.billsDue)} in
          bills, over ${e.daysLeft} days.
        </p>
        <div class="stack">
          ${state.accounts.map((a, i) => `<i style="flex:${Math.max(0, a.bal)};background:${ACC_C[i % 4]}"></i>`).join('')}
        </div>
        <div class="key">
          ${state.accounts.map((a, i) => `<span><i style="--c:${ACC_C[i % 4]}"></i>${escapeHtml(a.id)} ${rupees(a.bal)}</span>`).join('')}
        </div>
      </section>
      ${
        state.saveGoal
          ? html`<section class="panel glass">
              <h2>
                Saved this month
                <span class="tag ${e.short ? 'warn' : ''}"
                  >${icon(e.short ? 'i-warn' : 'i-check')}${e.short ? 'Behind' : 'On track'}</span
                >
              </h2>
              <div class="lead">${countingFigure(e.saved)} <small>of ${rupees(state.saveGoal)}</small></div>
              <div class="bar"><i style="width:${Math.min(100, (e.saved / state.saveGoal) * 100)}%"></i></div>
              <p class="note" style="margin-top:12px">
                ${e.short ? `Keep to ${rupees(e.keepTo)} a day to catch up.` : `At ${rupees(e.pace)} a day, you'll make it.`}
              </p>
            </section>`
          : html`<section class="panel glass">
              <h2>Saved this month</h2>
              <div class="lead">${countingFigure(e.saved)}</div>
              <p class="note">
                No monthly target yet. <button class="fig" data-prefill="Save  a month">Set one</button>
              </p>
            </section>`
      }
    </div>
    <section class="panel glass" style="margin-top:14px">
      <h2>
        Everyday spending
        ${t.pct == null ? '' : html`<span style="color:${t.pct > 0 ? 'var(--warn)' : 'var(--accent)'}">${Math.abs(t.pct)}% ${t.pct > 0 ? 'above' : 'below'} last month</span>`}
      </h2>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="This month against last month">
        ${[0, 0.5, 1].map((f) => html`<line x1="50" x2="${W - 16}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--line)" /><text class="axis" x="42" y="${y(max * f) + 4}" text-anchor="end">${rupees(max * f)}</text>`).join('')}
        ${[0, 7, 14, 21, t.len - 1].map((i) => html`<text class="axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${shortDate(new Date(+state.cycle.start + i * DAY))}</text>`).join('')}
        <path
          d="${path(t.last)}"
          fill="none"
          stroke="var(--ink-3)"
          stroke-width="1.5"
          stroke-dasharray="4 5"
        />
        <path
          class="now-line"
          d="${path(t.now)}"
          fill="none"
          stroke="var(--accent)"
          stroke-width="2.5"
          stroke-linejoin="round"
        />
        <circle
          class="now-dot"
          cx="${x(t.el - 1)}"
          cy="${y(t.now[t.el - 1])}"
          r="4.5"
          fill="var(--bg)"
          stroke="var(--accent)"
          stroke-width="2.5"
        />
        <text
          class="now-dot"
          x="${x(t.el - 1) + 10}"
          y="${y(t.now[t.el - 1]) - 8}"
          font-size="13"
          font-weight="650"
          fill="var(--ink)"
        >
          ${rupees(t.now[t.el - 1])}
        </text>
      </svg>
      <div class="key">
        <span><i style="--c:var(--accent)"></i>This month</span
        ><span><i style="--c:var(--ink-3)"></i>Last month</span>
      </div>
    </section>
    <div class="grid g3" style="margin-top:14px">
      <section class="panel glass">
        <h2>Where it went</h2>
        ${rows.length ? '' : '<p class="note">Nothing yet this month.</p>'}${rows
          .map(([c, v]) => {
            const d = was[c] ? Math.round((v / was[c] - 1) * 100) : 0;
            return html`<div class="catrow" style="--c:${categoryColor(c)}">
              ${categoryIcon(c)}
              <div>
                <div class="t">
                  ${c}${was[c] ? `<small class="${d > 15 ? 'up' : ''}">${d > 0 ? '+' : ''}${d}%</small>` : ''}
                </div>
                <div class="bar"><i style="width:${(v / rows[0][1]) * 100}%"></i></div>
              </div>
              <span class="v">${rupees(v)}</span>
            </div>`;
          })
          .join('')}
      </section>
      <section class="panel glass">
        <h2>Due before payday</h2>
        ${e.bills.length ? '' : '<p class="note">Nothing I know of. I learn your monthly bills as you pay them.</p>'}
        <ul class="list">
          ${e.bills
            .map(
              ([n, c, amt, due]) =>
                html`<li>
                  ${categoryIcon(c)}
                  <div class="grow"><b>${escapeHtml(n)}</b><small>${shortDate(due)}</small></div>
                  <span class="v">${rupees(amt)}</span>
                </li>`,
            )
            .join('')}
        </ul>
      </section>
      <section class="panel glass">
        <h2>Regretted</h2>
        <div class="lead">${countingFigure(sumOf(regret))}</div>
        <p class="note">
          ${regret.length ? `${regret.length} ${regret.length === 1 ? 'thing' : 'things'} this month. Mostly ${figureLink(regCat.toLowerCase(), { view: 'spends', f: { regret: true } })}.` : 'Nothing this month. Mark spends “regret it” in Spends.'}
        </p>
      </section>
    </div>`;
}
