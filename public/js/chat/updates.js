import { changeCard, entryPicker } from './cards.js';
import { addCategory, addRule, findCategory, renameCategory } from '../finance/categories.js';
import { spentInCategory } from '../finance/engine.js';
import {
  applyToBalance,
  balanceIsNewer,
  entryTime,
  findRepeats,
  removeEntry,
  snapshot,
} from '../finance/ledger.js';
import { accountsIn } from '../language/accounts.js';
import { readAmount } from '../language/amounts.js';
import { findEntries } from '../language/commands.js';
import { takeDates } from '../language/dates.js';
import { wordsIn } from '../language/spends.js';
import { rupees, shortDate, titleCase } from '../lib/format.js';
import { escapeHtml, figureLink, html } from '../lib/markup.js';
import { DAY, startOfDay } from '../lib/time.js';
import { FIXED, LIMITS, accountById, state } from '../state.js';

export function replyCategory(c) {
  const link = (n) => figureLink(escapeHtml(n), { view: 'cats' });
  if (c.kind === 'new') {
    if (findCategory(c.name))
      return { steps: [], html: `<p>You already have ${link(findCategory(c.name))}.</p>` };
    const n = addCategory(c.name);
    return {
      steps: ['Category added'],
      html: html`<p>
          Made ${link(n)}. Anything that mentions “${escapeHtml(n.toLowerCase().replace(/s$/, ''))}” goes
          there. Want a monthly limit?
        </p>
        <div class="chips">
          ${[1000, 2000, 5000].map((v) => html`<button class="chip" data-say="Limit ${escapeHtml(n.toLowerCase())} to ${v} a month">${rupees(v)}</button>`).join('')}
        </div>`,
    };
  }
  if (c.kind === 'rule') {
    const isNew = !findCategory(c.cat),
      n = addCategory(c.cat),
      moved = addRule(c.shop, n);
    return {
      steps: ['Rule added'],
      html: html`<p>
        ${escapeHtml(titleCase(c.shop))} goes under ${link(n)} from now
        on${moved ? `. I moved ${moved} past ${moved === 1 ? 'spend' : 'spends'} there too` : ''}.${isNew ? ` ${escapeHtml(n)} is a new category.` : ''}
      </p>`,
    };
  }
  if (c.kind === 'limit') {
    LIMITS[c.cat] = c.amt;
    const spent = spentInCategory(c.cat);
    return {
      steps: ['Limit set'],
      html: html`<p>
        ${link(c.cat)} is capped at ${rupees(c.amt)} a month. You're at
        ${figureLink(rupees(spent), { view: 'spends', f: { cats: [c.cat] } })}${spent > c.amt ? ', already over' : `, ${rupees(c.amt - spent)} to go`}.
      </p>`,
    };
  }
  const from = findCategory(c.from);
  if (!from) return { steps: [], html: `<p>I don't have a category called “${escapeHtml(c.from)}”.</p>` };
  if (FIXED.has(from))
    return { steps: [], html: `<p>${escapeHtml(from)} can't be renamed. The money maths depends on it.</p>` };
  if (findCategory(c.to)) return { steps: [], html: `<p>You already have ${link(findCategory(c.to))}.</p>` };
  const to = renameCategory(from, c.to);
  return { steps: ['Renamed'], html: `<p>${escapeHtml(from)} is now ${link(to)}.</p>` };
}

export function replyFix(f) {
  const recent = [...state.entries].sort((a, b) => b.id - a.id).slice(0, 4),
    keepBalances = () => {
      const b = snapshot();
      return () =>
        state.accounts.forEach((a) => {
          if (a.id in b.bal) a.bal = b.bal[a.id];
        });
    };
  const nowAt = (t) =>
    state.accounts.some((a) => a.id === t.acc)
      ? `${escapeHtml(t.acc)} is at ${figureLink(rupees(accountById(t.acc).bal), { view: 'accounts' })}.`
      : '';
  const drop = (t, title) => {
    const bal = keepBalances();
    removeEntry(t);
    return changeCard(title, t, nowAt(t), () => {
      state.entries.push(t);
      bal();
    });
  };
  if (!state.entries.length) return { steps: [], html: `<p>There's nothing saved yet to change.</p>` };
  if (f.kind === 'twice') {
    const all = findRepeats(),
      said = wordsIn(f.q),
      named = all.filter((t) => wordsIn(t.merchant).some((w) => said.includes(w))),
      l = named.length ? named : all;
    if (!l.length)
      return entryPicker(
        recent,
        `I don't see anything saved twice now. If one of these is wrong, tap it to delete it.`,
      );
    return l.length > 1
      ? entryPicker(l, `These look like repeats. Which one should go?`)
      : drop(l[0], `Removed the extra ${escapeHtml(l[0].merchant)}`);
  }
  if (f.kind === 'which')
    return entryPicker(
      recent,
      `Which one is wrong? Tap to delete it, or say “change ${escapeHtml(recent[0].merchant.toLowerCase())} to 500”.`,
    );
  if (f.kind === 'del') {
    const l = findEntries(f.q);
    if (!l.length) return entryPicker(recent, `I couldn't find that one. Is it one of these?`);
    return l.length > 1 && !/\blast|latest\b/.test(f.q)
      ? entryPicker(l.slice(0, 5), `I found ${l.length}. Which one should go?`)
      : drop(l[0], `Deleted ${escapeHtml(l[0].merchant)}`);
  }
  const { t, to } = f,
    old = { ...t },
    bal = keepBalances(),
    d = takeDates(to),
    a = readAmount(d.s),
    c = findCategory(to.replace(/ category$/, '')),
    id = accountsIn(to)[0],
    day = d.dates[0]?.day,
    time = d.times[0];
  applyToBalance(t, -1);
  if (c && (t.dir === 'out' ? !FIXED.has(c) : c === 'Income')) t.cat = c;
  else if (day || time) {
    t.at = entryTime({
      day: day || startOfDay(t.at),
      time: time || { h: t.at.getHours(), m: t.at.getMinutes() },
    });
    if (balanceIsNewer(t.acc, t.at)) t.nobal = [t.acc];
    else delete t.nobal;
  } else if (id) t.acc = id;
  else if (a?.v > 0) t.amt = a.v;
  else t.merchant = titleCase(to).slice(0, 40);
  applyToBalance(t, 1);
  return changeCard(`Changed ${escapeHtml(old.merchant)}`, t, nowAt(t), () => {
    Object.keys(t).forEach((k) => delete t[k]);
    Object.assign(t, old);
    bal();
  });
}

export function replyGoal(g) {
  if (g.kind === 'monthly') {
    state.saveGoal = g.amt;
    delete state.profile.saveAfter;
    return {
      steps: ['Target set'],
      html: html`<p>
        I'll hold back ${figureLink(rupees(g.amt), { view: 'goals' })} each month before telling you what's
        safe to spend.
      </p>`,
    };
  }
  if (g.kind === 'goal') {
    state.goals.push({ name: g.name, target: g.amt, saved: 0, by: g.by, from: new Date(state.now) });
    const months = g.by && Math.max(1, (g.by - state.now) / (30.4 * DAY));
    return {
      steps: ['Goal added'],
      html: html`<p>
        ${figureLink(escapeHtml(g.name), { view: 'goals' })}:
        ${rupees(g.amt)}${g.by ? ` by ${shortDate(g.by)} ${g.by.getFullYear()}. That's about ${rupees(Math.ceil(g.amt / months / 100) * 100)} a month` : ''}.
        Tell me when you put money in.
      </p>`,
    };
  }
  if (g.kind === 'put') {
    g.goal.saved += g.amt;
    return {
      steps: ['Goal updated'],
      html: html`<p>
        ${escapeHtml(g.goal.name)} is at ${figureLink(rupees(g.goal.saved), { view: 'goals' })} of
        ${rupees(g.goal.target)}.
      </p>`,
    };
  }
  state.wishes.unshift([g.name, g.amt, new Date(state.now)]);
  return {
    steps: ['On your wishlist'],
    html: html`<p>
      ${escapeHtml(g.name)} is on your ${figureLink('wishlist', { view: 'goals' })}. If you still want it in
      48 hours, buy it.
    </p>`,
  };
}
