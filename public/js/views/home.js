import { likelySpend } from '../ai/learning.js';
import { everydaySpends, moneySummary, spentInCategory } from '../finance/engine.js';
import { savingIdeas } from '../finance/insights.js';
import { $, app } from '../lib/dom.js';
import { rupees } from '../lib/format.js';
import { categoryColor, escapeHtml, html } from '../lib/markup.js';
import { DAY } from '../lib/time.js';
import { LIMITS, state } from '../state.js';

export function renderHome() {
  const e = moneySummary(),
    h = state.now.getHours();
  app.dataset.mood = e.short ? 'behind' : '';
  const today = everydaySpends({ start: state.today, end: new Date(+state.today + DAY) }).sort(
      (a, b) => b.at - a.at,
    ),
    last = today[0];
  const since = (d) =>
    d.getHours() < 12
      ? 'this morning'
      : d.getHours() < 15
        ? 'lunch'
        : d.getHours() < 18
          ? 'this afternoon'
          : 'this evening';
  $('#greet').textContent = !last
    ? `What did you spend today${state.userName ? ', ' + state.userName : ''}?`
    : h >= 22
      ? 'Anything else before bed?'
      : (state.now - last.at) / 36e5 >= 2
        ? `Anything since ${since(last.at)}?`
        : 'Anything else today?';

  const ctx = [];
  const likely = likelySpend();
  if (likely)
    ctx.push([
      `${likely.merchant} ${rupees(likely.amount)}?`,
      `data-prefill="${escapeHtml(`${likely.amount} ${likely.merchant} from ${likely.account}`)}"`,
    ]);
  else if (h >= 19 && !today.some((t) => t.cat === 'Food' && t.at.getHours() >= 18))
    ctx.push(['Log dinner', 'data-prefill="Dinner "']);
  const stale = state.accounts.find((a) => a.id !== 'Cash' && (state.now - a.when) / DAY > 3);
  if (stale) ctx.push([`Update ${stale.id}`, `data-prefill="${stale.id} balance is "`]);
  const near = Object.entries(LIMITS)
    .map(([c, l]) => [c, spentInCategory(c) / l])
    .filter(([, r]) => r >= 0.8)
    .sort((a, b) => b[1] - a[1])[0];
  if (near)
    ctx.unshift([`${near[0]} at ${Math.round(near[1] * 100)}% of its limit`, `data-go='{"view":"cats"}'`]);
  const ready = state.wishes.find(([, , added]) => state.now - added >= 48 * 36e5);
  if (!state.entries.length) ctx.push(['How does this work?', `data-say="What can you do?"`]);
  if (ready) ctx.push([`${ready[0]}: buy or skip?`, `data-go='{"view":"goals"}'`]);
  $('#pills').innerHTML = ctx
    .slice(0, 2)
    .map(([l, a]) => `<button class="pill" ${a}>${escapeHtml(l)}</button>`)
    .join('');
  const per = {};
  today.forEach((t) => (per[t.cat] = (per[t.cat] || 0) + t.amt));
  $('#insN').hidden = !($('#insN').textContent = savingIdeas().list.length || '');
  const scale = Math.max(e.perDay, e.todaySpent) || 1,
    over = Math.round(e.todaySpent - e.perDay);
  const bar = $('#today');
  bar.title = `Today's budget is ${rupees(e.perDay)}: your money minus bills and savings, spread over the ${e.daysLeft} days to payday. Spent today: ${rupees(e.todaySpent)}.`;
  bar.innerHTML = html`<span class="track"
      >${Object.entries(per)
        .sort((a, b) => b[1] - a[1])
        .map(([c, v]) => `<i style="width:${(v / scale) * 100}%;--c:${categoryColor(c)}"></i>`)
        .join('')}</span
    >
    <span
      >${over > 0 ? `<b class="over">${rupees(over)}</b> over budget today` : `<b>${rupees(e.left)}</b> left to spend today`}</span
    >`;
}
