import { matchesSearch } from '../finance/ledger.js';
import { accountWords, accountsIn } from './accounts.js';
import { MONTHS, isoDate, shortDate } from '../lib/format.js';
import { DAY } from '../lib/time.js';
import { CATEGORIES, CAT_WORDS, state } from '../state.js';

export function intent(s) {
  if (accountWords()[s.replace(/[?.! ]+$/, '')]) return 'balances';
  if (
    !/\d/.test(s) &&
    (/\bbalances?\b/.test(s) ||
      (/^how much\b/.test(s) &&
        !/\b(?:spen[dt]|spending|pay|paid|got|get|earn\w*|receiv\w*|save|afford)\b/.test(s) &&
        (accountsIn(s).length || /\bdo i have\b|\bmoney\b/.test(s))))
  )
    return 'balances';
  if (/^when\b|\blast time\b/.test(s)) return 'when';
  if (
    /how much\b/.test(s) &&
    /\b(spen[dt]|spending|pa(y|id)|on|for|get|got|earn(ed)?|receiv(e|ed))\b/.test(s) &&
    !/\b(save|afford|left)\b/.test(s)
  )
    return 'howmuch';
  if (
    /\bafford\b|\b(?:can|could|should|may) i (?:buy|get|upgrade)\b|\b(?:what )?if i (?:buy|bought|get|got)\b|\bon (?:an? )?(?:[\w-]+ ){0,3}emi\b|\b(?:want|planning|thinking|like|going) (?:to|of|about) (?:buy|buying|get|getting)\b|^can i spend\b/.test(
      s,
    )
  )
    return 'afford';
  if (
    /\b(?:plan|make|create|build|suggest|set ?up|need|help)\b.*\bbudget\b|^budget\b(?!.*\d)|\b(?:split|divide|manage|plan) (?:my |the )?(?:salary|money|month)\b/.test(
      s,
    )
  )
    return 'plan';
  if (/\bcut\b|save more|reduce|leak|spend less|cancel|where can i save/.test(s)) return 'cut';
  if (
    /\bhow(?:['’]?s| is| was| am i| are we| have i)\b.*\b(?:month|cycle|going|doing|done|money)\b|\bon track\b|\bbehind\b|\bsummary\b|^(?:this )?month$/.test(
      s,
    )
  )
    return 'month';
  if (/\?$|^(how|what|why|where|when|which|can|should|is|am|do)\b/.test(s) && !/\d/.test(s)) return 'other';
}

const dayRange = (a, b, label) => ({
  r: { start: a, end: new Date(+b + DAY) },
  f: { range: 'custom', from: isoDate(a), to: isoDate(b) },
  label,
});

export const ALL_TIME = {
  r: { start: new Date(0), end: new Date(8.64e15) },
  f: { range: 'all' },
  label: 'so far',
};

const PERIODS = [
  [/\bthis (month|cycle)\b/, () => ({ r: state.cycle, f: { range: 'cycle' }, label: 'this month' })],
  [
    /\b(?:last|past) (\d{1,3}) days\b/,
    ([, n]) => dayRange(new Date(+state.today - (n - 1) * DAY), state.today, `in the last ${n} days`),
  ],
  [
    /\b(?:last|past) 30 days\b/,
    () => ({ r: state.last30, f: { range: '30' }, label: 'in the last 30 days' }),
  ],
  [/\blast (month|cycle)\b/, () => ({ r: state.lastCycle, f: { range: 'last' }, label: 'last month' })],
  [/\bthis week\b/, () => dayRange(new Date(+state.today - 6 * DAY), state.today, 'this week')],
  [/\byesterday\b/, () => dayRange(new Date(+state.today - DAY), new Date(+state.today - DAY), 'yesterday')],
  [/\btoday\b/, () => dayRange(state.today, state.today, 'today')],
  [/\b(ever|all time|so far)\b/, () => ALL_TIME],
];

export function readPeriod(s, fallback) {
  for (const [re, make] of PERIODS) {
    const found = s.match(re);
    if (found) return { ...make(found), rest: s.replace(re, ' ') };
  }
  const dm = s.match(/\b(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (dm) {
    const mo = MONTHS.findIndex((x) => x.toLowerCase() === dm[2]),
      d = new Date(state.today.getFullYear() - (mo > state.today.getMonth()), mo, +dm[1]);
    return { ...dayRange(d, d, `on ${shortDate(d)}`), rest: s.replace(dm[0], ' ') };
  }
  const m = MONTHS.findIndex((x) => new RegExp(`\\b${x.toLowerCase()}[a-z]*\\b`).test(s));
  if (m < 0) return { ...fallback, rest: s };
  const y = state.today.getFullYear() - (m > state.today.getMonth());
  return {
    ...dayRange(new Date(y, m, 1), new Date(y, m + 1, 0), `in ${MONTHS[m]}`),
    rest: s.replace(new RegExp(`\\b${MONTHS[m].toLowerCase()}[a-z]*\\b`), ' '),
  };
}

const FILLER =
  /\b(how|much|did|do|have|has|i|we|me|spend|spent|spending|pay|paid|on|for|at|in|to|the|my|total|what|was|when|last|time|buy|bought|order|ordered|get|got|earn|earned|receive|received|money|a|an|is|it|from|so|far|of)\b/g;

export const subjectWords = (rest) =>
  rest
    .replace(/[^a-z\s]/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function readSubject(w) {
  if (!w) return { on: '', test: () => true, f: {} };
  if (/late|night/.test(w))
    return { on: 'after 10 pm', test: (t) => t.at.getHours() >= 22, f: { late: true } };
  if (/regret/.test(w))
    return { on: 'on things you regretted', test: (t) => t.worth === 'no', f: { regret: true } };
  const cat = Object.keys(CATEGORIES).find((c) => [w, w + 's'].includes(c.toLowerCase()));
  if (cat) return { on: `on ${cat.toLowerCase()}`, test: (t) => t.cat === cat, f: { cats: [cat] } };
  const a = state.accounts.find((x) => x.id.toLowerCase() === w);
  if (a) return { on: `from ${a.id}`, test: (t) => t.acc === a.id, f: { accs: [a.id] } };
  const shop = state.entries.find((t) => t.merchant.toLowerCase().includes(w));
  if (state.entries.some((t) => matchesSearch(t, w)))
    return { on: `on ${shop ? shop.merchant : w}`, test: (t) => matchesSearch(t, w), f: { q: w } };
  const hint = CAT_WORDS.find(([re]) => re.test(w));
  if (hint)
    return { on: `on ${hint[1].toLowerCase()}`, test: (t) => t.cat === hint[1], f: { cats: [hint[1]] } };
  return { on: `on ${w}`, test: () => false, f: { q: w } };
}

export const ADVICE_WORDS =
  /\b(?:where (?:is|does|do|did) (?:all )?my money|too much|too many|should|shouldn'?t|why|what if|honest(?:ly)?|advice|advise|tips?|better|worth it|suggest|bad idea|good idea)\b/;

export const SMALL_TALK =
  /^(?:hi+|hey+|hello|thanks?(?: you)?|thank you|ok(?:ay)?|cool|nice|great|bye|good (?:morning|night|evening))\b[\s\w]{0,12}[!.]*$/;
