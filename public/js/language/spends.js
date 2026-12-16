import { categoryFor, findCategory } from '../finance/categories.js';
import { accountWords, accountsIn, escapeRegExp } from './accounts.js';
import { amountsIn, readAmount } from './amounts.js';
import { CLAUSE, markedIn, takeDates } from './dates.js';
import { titleCase } from '../lib/format.js';
import { FIXED } from '../state.js';

const NOISE =
  'se|ka|ki|ke|me|mein|ko|kiya|diya|liya|off|spent|spend|paid|pay|bought|buy|for|on|at|to|from|via|in|an|a|the|rs|rupees|bucks|inr|got|received|ordered|had|with|using|upi|card|account|it|was|is|i|we|my|some|of|just|about|around|only|and';

export const subjectIn = (p) =>
  p
    .replace(
      new RegExp(
        `\\b(${NOISE}|${Object.keys(accountWords()).map(escapeRegExp).join('|') || 'cash'})\\b`,
        'g',
      ),
      ' ',
    )
    .replace(/[^a-z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');

export function parseSpends(text) {
  const tag = text.match(/#\s*([a-z]+)/),
    { s, dates, times } = takeDates(text.replace(/#\s*[a-z]+/g, ' ')),
    named = accountsIn(s),
    tagged = tag && findCategory(tag[1]);
  let on = dates[0];
  const item = (p, a) => {
    const income = /\b(got|received|salary|refund|credited|paid me)\b/.test(p),
      what = subjectIn(a ? p.replace(a.raw, ' ') : p).replace(/^refund (.+)/, '$1 refund'),
      cat = what || income ? categoryFor(what, income ? 'in' : 'out') : 'Other';
    on = markedIn(p, dates, 0xe000) || on;
    return {
      amt: a ? a.v : 0,
      merchant: what ? titleCase(what) : income ? 'Money in' : '',
      cat: cat === 'Other' && tagged && !FIXED.has(tagged) ? tagged : cat,
      acc: accountsIn(p)[0] || (named.length === 1 ? named[0] : null),
      dir: income ? 'in' : 'out',
      day: on?.day || null,
      badDay: on && !on.day ? on.raw : '',
      time: markedIn(p, times, 0xe100) || null,
    };
  };
  const items = s
    .split(CLAUSE)
    .map((p) => {
      const a = readAmount(p);
      return a && item(p, a);
    })
    .filter(Boolean);

  if (
    !items.length &&
    (/^(?:i |we )?(?:just |have )?(?:spent|paid|bought|ordered)\b/.test(s) ||
      /^(?:i )?(?:got|received)\b.*\b(?:salary|refund|cashback|bonus)\b/.test(s)) &&
    !/\?$/.test(s)
  ) {
    const i = item(s, null);
    if (i.merchant || i.acc || i.day) items.push(i);
  }
  return items.length ? items : null;
}

export const missingField = (i) =>
  !(i.amt > 0) ? 'amt' : !i.merchant ? 'what' : i.badDay ? 'day' : !i.acc ? 'acc' : null;

export const wordsIn = (x) => x.toLowerCase().match(/[a-z]{3,}/g) || [];

export function plainSpend(s) {
  const t = takeDates(s)
      .s.replace(/[\ue000-\uf8ff]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    a = readAmount(t),
    accs = Object.keys(accountWords()).map(escapeRegExp).join('|');
  return (
    !!a &&
    amountsIn(t).length === 1 &&
    new RegExp(
      `^(?:(?:i )?(?:spent|paid) )?# ?(?:spent|(?:on |for |at )?(?!from|in|on|via)[a-z]+(?: (?!from|in|on|via)[a-z]+)?)?(?: (?:from|in|on|via|with) (?:${accs}))?$`,
    ).test(t.replace(a.raw.trim(), '#'))
  );
}
