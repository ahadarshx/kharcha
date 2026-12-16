import { hourLabel, rupees } from '../lib/format.js';
import { DAY, inRange, startOfDay } from '../lib/time.js';
import { EVERYDAY, state } from '../state.js';
import { guess } from './learner.js';

const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const HINDI =
  /\b(?:ka|ki|ke|se|hai|hain|kya|kaise|kitna|kitne|kal|aaj|maine|mera|nahi|karo|raha|liya|diya)\b/;

const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const hourOf = (d) => d.getHours() + d.getMinutes() / 60;
const mostCommon = (list) => {
  const counts = new Map();
  for (const x of list) counts.set(x, (counts.get(x) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
};

function byShop(days) {
  const shops = {};
  for (const t of state.entries)
    if (t.dir === 'out' && EVERYDAY.has(t.cat) && t.at <= state.now && state.now - t.at < days * DAY)
      (shops[t.merchant] ||= []).push(t);
  return shops;
}

// a spend logged for an earlier day is saved at noon sharp, which says nothing about its real time
const timeKnown = (t) => hourOf(t.at) !== 12;

// the spend you most likely want to log now, or null when nothing fits this time of day
export function likelySpend() {
  const merchant = guess('shop', { at: state.now });
  if (!merchant || state.entries.some((t) => t.merchant === merchant && t.at >= state.today)) return null;
  const recent = state.entries.filter((t) => t.merchant === merchant && t.dir === 'out').slice(-7);
  return {
    merchant,
    amount: median(recent.map((t) => t.amt)),
    account: mostCommon(recent.map((t) => t.acc)),
  };
}

export function habits() {
  const list = Object.entries(byShop(30))
    .filter(([, spends]) => spends.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 3)
    .map(([shop, spends]) => {
      const hours = spends.filter(timeKnown).map((t) => hourOf(t.at));
      const when = hours.length >= 2 ? `, usually around ${hourLabel(median(hours))}` : '';
      return `${shop}: ${spends.length} times in 30 days${when}, about ${rupees(median(spends.map((t) => t.amt)))} each`;
    });
  const four = { start: new Date(+state.today - 28 * DAY), end: state.today };
  const recent = state.entries.filter((t) => inRange(t, four) && t.dir === 'out' && EVERYDAY.has(t.cat));
  const oldest = Math.min(...recent.map((t) => +startOfDay(t.at)));
  if (state.today - oldest < 21 * DAY) return list;
  const perDay = WEEKDAYS.map((_, i) => recent.filter((t) => t.at.getDay() === i));
  const totals = perDay.map((spends) => spends.reduce((sum, t) => sum + t.amt, 0));
  const top = totals.indexOf(Math.max(...totals));
  const usual = totals.reduce((a, b) => a + b, 0) / 7;
  if (totals[top] > usual * 1.5) list.push(`${WEEKDAYS[top]} are the most expensive day of the week`);
  return list;
}

// key names the suggestion in plain words, because the agent reads it too
export function recordChoice(key, said) {
  const choice = (state.choices[key] ||= { yes: 0, no: 0 });
  choice[said]++;
}

// starts at 1 and moves towards 2 with every yes and towards 0 with every no
export function liking(key) {
  const { yes = 0, no = 0 } = state.choices[key] || {};
  return (2 * (yes + 1)) / (yes + no + 2);
}

export const isUnwanted = (key) => (state.choices[key]?.no || 0) >= 2 + (state.choices[key]?.yes || 0);

// a running average, so the style follows the user if they change
export function noticeStyle(text) {
  const words = text.trim().split(/\s+/).length;
  const hindi = HINDI.test(text.toLowerCase()) ? 1 : 0;
  const { count = 0, length = words, hinglish = hindi } = state.style;
  const step = Math.max(0.1, 1 / (count + 1));
  state.style = {
    count: count + 1,
    length: length + (words - length) * step,
    hinglish: hinglish + (hindi - hinglish) * step,
  };
}

// what the agent gets told about this person
export function aboutUser() {
  const { count = 0, length, hinglish } = state.style;
  const refused = Object.keys(state.choices).filter(isUnwanted);
  const liked = Object.keys(state.choices).filter((key) => liking(key) > 1.3);
  return [
    ...habits(),
    refused.length &&
      `They have refused these, so never suggest or mention them: ${refused.join(', ')}. Find another idea.`,
    liked.length && `They said yes to: ${liked.join(', ')}.`,
    count >= 5 && length < 8 && 'They write very short messages, so answer in 1 or 2 sentences.',
    count >= 5 && hinglish > 0.5 && 'They write in Hinglish, so answer in simple Hinglish.',
  ].filter(Boolean);
}

export function forgetLearning() {
  state.choices = {};
  state.style = {};
}
