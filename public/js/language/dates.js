import { MONTHS } from '../lib/format.js';
import { daysAgo } from '../lib/time.js';
import { state } from '../state.js';

const MONTH_NAMES =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const monthIndex = (w) => MONTHS.findIndex((x) => w.startsWith(x.toLowerCase()));

function pastDay(d, m, y) {
  const yr = y ? (+y < 100 ? 2000 + +y : +y) : state.today.getFullYear(),
    real = (n) => {
      const x = new Date(n, m, d);
      return x.getMonth() === +m && x.getDate() === +d ? x : null;
    };
  const x = real(yr);
  return !y && x && x > state.today ? real(yr - 1) : x && x <= state.today ? x : null;
}

const COUNT = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

const DATES = [
  [/\b(?:the )?day before yesterday\b|\bparso(?:n)?\b/g, () => daysAgo(2)],
  [/\byesterday(?: (?:morning|afternoon|evening|night))?\b|\blast night\b|\bkal\b/g, () => daysAgo(1)],
  [/\b(?:today|aaj|tonight|this (?:morning|afternoon|evening))\b/g, () => daysAgo(0)],
  [
    /\b(\d{1,3}|a|one|two|three|four|five|six) (day|week)s? (?:ago|back)\b/g,
    (m) => daysAgo((COUNT[m[1]] ?? +m[1]) * (m[2] === 'week' ? 7 : 1)),
  ],
  [
    /\b(on|last|this) (sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|day|sday|nesday|rsday|urday)?\b/g,
    (m) =>
      daysAgo(
        (state.today.getDay() - 'sun mon tue wed thu fri sat'.split(' ').indexOf(m[2]) + 7) % 7 ||
          (m[1] === 'last' ? 7 : 0),
      ),
  ],
  [/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/g, (m) => pastDay(m[3], m[2] - 1, m[1])],
  [/\b(?:on )?(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/g, (m) => pastDay(m[1], m[3] - 1, m[4])],
  [
    /\bon (\d{1,2})[/-](\d{1,2})\b|\b(\d{1,2})\/(\d{1,2})(?=\s*$)/g,
    (m) => pastDay(m[1] || m[3], (m[2] || m[4]) - 1),
  ],
  [
    new RegExp(
      `\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH_NAMES})\\b(?:,? (20\\d\\d)\\b)?`,
      'g',
    ),
    (m) => pastDay(m[1], monthIndex(m[2]), m[3]),
  ],
  [
    new RegExp(`\\b(?:on )?(${MONTH_NAMES}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (20\\d\\d)\\b)?`, 'g'),
    (m) => pastDay(m[2], monthIndex(m[1]), m[3]),
  ],
  [
    /\bon (?:the )?(\d{1,2})(?:st|nd|rd|th)\b/g,
    (m) => pastDay(m[1], state.today.getMonth()) || pastDay(m[1], (state.today.getMonth() + 11) % 12),
  ],
];

const TIMES = [
  [/\b(?:(?:at|around|by) )?(\d{1,2})[:.](\d{2}) ?([ap])\.?m\b/g, (m) => [+m[1], +m[2], m[3]]],
  [/\b(?:(?:at|around|by) )?(\d{1,2}) ?([ap])\.?m\b/g, (m) => [+m[1], 0, m[2]]],
  [/\b(?:(?:at|around|by) )?(\d{1,2}):(\d{2})\b/g, (m) => [+m[1], +m[2]]],
];

export const CLAUSE =
  /\s*(?:(?<!\d),|,(?!\d)|\band\b|\baur\b|\bthen\b|\bphir\b|&|\n|;|(?<!\brs)\.(?:\s+|$))\s*/;

export const markedIn = (p, list, base) =>
  list[[...p].map((c) => c.charCodeAt(0) - base).find((n) => list[n])];

export function takeDates(s) {
  const dates = [],
    times = [];
  for (const [re, read] of TIMES)
    s = s.replace(re, (...m) => {
      const [h, min, ap] = read(m);
      if (h > (ap ? 12 : 23) || min > 59 || (ap && !h)) return m[0];
      times.push({ h: ap ? (h % 12) + (ap === 'p' ? 12 : 0) : h, m: min });
      return ` ${String.fromCharCode(0xe100 + times.length - 1)} `;
    });
  for (const [re, day] of DATES)
    s = s.replace(re, (...m) => {
      dates.push({ day: day(m), raw: m[0].replace(/^on /, '') });
      return ` ${String.fromCharCode(0xe000 + dates.length - 1)} `;
    });
  return { s, dates, times };
}

export const dateless = (s) => takeDates(s.toLowerCase()).s;

export function readDeadline(w) {
  const m = MONTHS.findIndex((x) => new RegExp(`\\b${x.toLowerCase()}`).test(w));
  if (m < 0) return null;
  const y = +(w.match(/\b(20\d\d)\b/)?.[1] || 0),
    d = +(w.match(/\b(\d{1,2})\b/)?.[1] || 28);
  const date = new Date(y || state.today.getFullYear(), m, d);
  return !y && date < state.today ? new Date(date.getFullYear() + 1, m, d) : date;
}
