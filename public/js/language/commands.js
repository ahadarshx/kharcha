import { findCategory } from '../finance/categories.js';
import { findRepeats } from '../finance/ledger.js';
import { accountsIn } from './accounts.js';
import { AMOUNT, amountOf, readAmount } from './amounts.js';
import { readDeadline, takeDates } from './dates.js';
import { subjectIn, wordsIn } from './spends.js';
import { titleCase } from '../lib/format.js';
import { startOfDay } from '../lib/time.js';
import { state } from '../state.js';

export function parseBalance(s) {
  if (!/balance|actually|\bhas\b|\bis\b/.test(s) || /spent|paid|bought|ordered/.test(s)) return null;
  const a = accountsIn(s),
    amt = readAmount(s);
  return a.length === 1 && amt ? { acc: a[0], amt: amt.v } : null;
}

export function categoryCommand(s) {
  s = s
    .replace(/[.!?]+$/, '')
    .replace(/\bplease\b/g, '')
    .trim();
  let m;
  if ((m = s.match(/^rename (?:the )?(.+?)(?: category)? (?:to|as) (.+)$/)))
    return { kind: 'rename', from: m[1], to: m[2] };
  if (
    (m = s.match(
      /\b(?:new|add|create|make)(?: a| an)?(?: new)? categor(?:y|ies)(?: called| named| for)? (.+)$/,
    ))
  )
    return { kind: 'new', name: m[1].replace(/ with .*$/, '') };
  if (
    (m = s.match(
      /^(?:always |from now on,? )?(?:file|put|move|count|treat|tag) (.+?) (?:as|under|in|into|to) (?:the )?(.+?)(?: from now on| always| category)*$/,
    )) &&
    !/^(₹|rs)?\s*\d/.test(m[1])
  )
    return { kind: 'rule', shop: m[1], cat: m[2] };
  const amt = readAmount(s);
  if (/\b(limit|cap|budget)\b/.test(s) && amt) {
    const cat = findCategory(
      s
        .replace(amt.raw, ' ')
        .replace(/[^a-z\s]/g, ' ')
        .replace(
          /\b(set|a|an|the|my|limit|cap|budget|of|to|at|on|for|per|month|monthly|rs|max|spending|keep|under)\b/g,
          ' ',
        )
        .replace(/\s+/g, ' '),
    );
    if (cat) return { kind: 'limit', cat, amt: amt.v };
  }
}

export function profileCommand(s) {
  const m = s.match(
      /^(?:my |i )?(?:monthly )?(salary|income|take ?home|earn|make|(?:(?:rent|emis?|bills|fixed costs?)(?:,? and |, )?)+)(?: pay)?(?: is| are| comes? to| =|:)? (.+)$/,
    ),
    a = m && readAmount(m[2]);
  return a && !accountsIn(s).length && (/^my|^i /.test(s) || / (?:is|are) /.test(s)) && a.v >= 500
    ? { kind: /^(?:rent|emi|bill|fixed)/.test(m[1]) ? 'fixed' : 'salary', v: a.v }
    : null;
}

export function findPrice(s) {
  const all = [...s.matchAll(new RegExp(AMOUNT, 'gi'))].map((m) => ({
    v: amountOf(m),
    sure:
      !!m[2] ||
      /₹|rs/i.test(m[0]) ||
      /\b(?:for|at|costs?|costing|is|are|of|worth|around|about|spend)\s*$/.test(
        s.slice(0, m.index + m[0].search(/\S/)),
      ),
    raw: m[0],
  }));
  return all.filter((x) => x.sure || x.v >= 1000).sort((a, b) => b.v - a.v)[0];
}

export function findItem(s, price) {
  if (price) s = s.replace(price.raw, ' ');
  const t = s
    .replace(/^can i spend\b.*?\bon\b/, '')
    .replace(/^.*?\b(?:afford|buy(?:ing)?|bought|get(?:ting)?|got|upgrade)\b(?: to)?/, '')
    .replace(/\b(?:for|at|costs?|costing|worth|around|about|that|which|they|it'?s?|is|are|of|rs)\b.*$/, '')
    .replace(/\b(?:this|next) (?:month|week|year)\b|\b(?:right now|now|soon|today|please)\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/^\s*(?:(?:a|an|the|some|new|my|myself)\s+)+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t || 'it';
}

export function parseMove(s) {
  let m = s.match(/^(?:moved|move|transferred|transfer|sent)\s+(.+?)\s+from\s+(.+?)\s+to\s+(.+)$/);
  if (m) {
    const amt = readAmount(m[1]),
      from = accountsIn(m[2])[0],
      to = accountsIn(m[3])[0];
    return amt && from && to && from !== to ? { amt: amt.v, from, to } : null;
  }
  m = s.match(/^(?:withdrew|took out|atm)\s+(.+?)(?:\s+from\s+(?:the\s+)?(.+?))?(?:\s+atm)?$/);
  const cash = state.accounts.find((a) => /cash/i.test(a.id))?.id,
    amt = m && readAmount(m[1]),
    from = m && accountsIn(m[2] || '')[0];
  return amt && cash && from && from !== cash ? { amt: amt.v, from, to: cash } : null;
}

export const REPEAT_WORDS =
  /\bduplicat\w*|\bdouble (?:entry|entries|count\w*)\b|\b(?:count|add|sav|logg?|enter|record)\w*\b.*\btwice\b|\btwice\b.*\b(?:count|add|sav|logg?|enter|record)\w*/;

export function findEntries(q) {
  const id = q.match(/#(\d+)/);
  if (id) return state.entries.filter((t) => t.id === +id[1]);
  const { s, dates } = takeDates(q),
    a = readAmount(s),
    accs = accountsIn(s),
    day = dates[0]?.day;
  const w = wordsIn(subjectIn(a ? s.replace(a.raw, ' ') : s)).filter(
    (x) =>
      !/^(?:that|this|last|latest|recent|entry|entries|payment|transaction|one|extra|wrong|duplicate|please|amount|category|date)$/.test(
        x,
      ),
  );
  const all = [...state.entries].sort((x, y) => y.id - x.id);
  if (!w.length && !a && !day)
    return /\b(?:last|latest|recent|it|that|this)\b/.test(q) ? all.slice(0, 1) : [];
  return all.filter(
    (t) =>
      w.every((x) => `${t.merchant} ${t.cat}`.toLowerCase().includes(x)) &&
      (!a || Math.abs(t.amt - a.v) < 1) &&
      (!accs.length || accs.includes(t.acc)) &&
      (!day || +startOfDay(t.at) === +day),
  );
}

export function fixCommand(s) {
  let m;
  if (REPEAT_WORDS.test(s)) return { kind: 'twice', q: s };
  if (/\b(?:categor|limit|goal|rule|account|budget|balance|wishlist)/.test(s)) return null;
  if (
    /^(?:yes|yeah|ok|okay|please|then|so|just|can you|could you|,|\s)*(?:fix|correct|sort) (?:it|that|this|them)(?: out)?(?: now| please)?\??$/.test(
      s,
    )
  )
    return findRepeats().length ? { kind: 'twice', q: '' } : { kind: 'which' };
  if (
    (m = s.match(
      /^(?:please |can you |could you |just |yes,? )*(?:delete|remove|undo) (.+?)(?: please)?\??$/,
    ))
  )
    return { kind: 'del', q: m[1].split(/[,.;]|\b(?:because|since|as i|i (?:never|did))\b/)[0] };
  if (
    (m = s.match(/^(?:please |can you |could you )*(?:change|edit|correct|update) (.+?) (?:to|as) (.+)$/)) ||
    (m = s.match(/^(.+?) (?:was|is|should be) (?:actually |only )?([^,]+?),? not .+$/))
  ) {
    const t = findEntries(m[1])[0];
    return t ? { kind: 'edit', t, to: m[2] } : { kind: 'which' };
  }
  return null;
}

export function goalCommand(s) {
  let m;
  if ((m = s.match(/^(?:i want to |i'd like to )?save (.+?) (?:a|per|every|each) month$/))) {
    const a = readAmount(m[1]);
    return a && { kind: 'monthly', amt: a.v };
  }
  if (
    (m = s.match(
      /^(?:goal|save for|saving for)\s+(.+?)\s+((?:₹|rs\.?)?\s*\d[\d,.]*\s*(?:k|lakhs?|lacs?)?)(?:\s+by\s+(.+))?$/,
    ))
  )
    return {
      kind: 'goal',
      name: titleCase(m[1]),
      amt: readAmount(m[2]).v,
      by: m[3] ? readDeadline(m[3]) : null,
    };
  if (
    (m = s.match(
      /^(?:put|add|saved?|kept)\s+(.+?)\s+(?:in|into|to|towards|for)\s+(?:the |my )?(.+?)(?: goal)?$/,
    ))
  ) {
    const a = readAmount(m[1]),
      g = state.goals.find((x) => x.name.toLowerCase().includes(m[2]) || m[2].includes(x.name.toLowerCase()));
    if (a && g) return { kind: 'put', amt: a.v, goal: g };
  }
  if (
    (m = s.match(
      /^(?:wishlist|wish list|add to (?:my )?wishlist):?\s+(.+?)\s+((?:₹|rs\.?)?\s*\d[\d,.]*\s*k?)$/,
    ))
  )
    return { kind: 'wish', name: titleCase(m[1]), amt: readAmount(m[2]).v };
}
