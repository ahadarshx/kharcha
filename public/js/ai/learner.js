// a naive bayes model of your own entries. it learns from the first one, and because it
// reads them fresh every time, a new entry, an edit or a delete changes the next guess
import { wordsIn } from '../language/spends.js';
import { DAY } from '../lib/time.js';
import { state } from '../state.js';

// how alike two entries are, 0 to 1, and how alike two unrelated ones would be by chance
const CLUES = {
  words: { chance: 0.05, alike: (a, b) => (a.some((w) => b.includes(w)) ? 1 : 0) },
  hour: { chance: 0.15, alike: (a, b) => bell(Math.min(Math.abs(a - b), 24 - Math.abs(a - b)) / 1.5) },
  weekend: { chance: 0.5, alike: (a, b) => (a === b ? 1 : 0) },
  size: { chance: 0.25, alike: (a, b) => bell((a - b) / 0.5) },
};

const TARGETS = {
  category: { field: 'cat', clues: ['words', 'size', 'hour'], sure: 0.6 },
  account: { field: 'acc', clues: ['words', 'size'], sure: 0.5 },
  shop: { field: 'merchant', clues: ['hour', 'weekend'], sure: 0.3 },
};

// how many days until an entry counts half as much. each target keeps whichever did best so far
const MEMORY_SPANS = [45, 10, 180];
const CHECKED = 100;

const bell = (x) => Math.exp((-x * x) / 2);
const teaches = (t) => t.dir === 'out' && t.cat !== 'Savings' && t.merchant;

// a spend saved for an earlier day sits at noon sharp, which isn't its real time
function cluesOf({ merchant, amt, at }) {
  const hour = at && at.getHours() + at.getMinutes() / 60;
  return {
    words: merchant ? wordsIn(merchant) : null,
    size: amt > 0 ? Math.log(amt) : null,
    hour: at && hour !== 12 ? hour : null,
    weekend: at ? [0, 6].includes(at.getDay()) : null,
  };
}

function predict(target, about, lessons, now, span) {
  const { field, clues } = TARGETS[target];
  const asked = cluesOf(about);
  const used = clues.filter((name) => asked[name] != null);
  const groups = new Map();
  let total = 0;
  for (const { entry, known } of lessons) {
    const weight = 0.5 ** (Math.max(0, now - entry.at) / DAY / span);
    const group = groups.get(entry[field]) || { weight: 0, alike: used.map(() => 0) };
    group.weight += weight;
    used.forEach((name, i) => {
      const { chance, alike } = CLUES[name];
      group.alike[i] += weight * (known[name] == null ? chance : alike(asked[name], known[name]));
    });
    groups.set(entry[field], group);
    total += weight;
  }
  // "something new" always competes, so one entry can't make the model sure of everything
  const luck = used.reduce((p, name) => p * CLUES[name].chance, 1);
  let sum = luck / (total + 1);
  const scores = [...groups].map(([value, group]) => {
    const fit = used.reduce(
      (p, name, i) => p * ((group.alike[i] + CLUES[name].chance) / (group.weight + 1)),
      1,
    );
    const score = (group.weight / (total + 1)) * fit;
    sum += score;
    return { value, score, fits: fit > luck };
  });
  // common isn't enough: a guess also has to match the clues better than luck would
  return scores
    .filter((x) => x.fits)
    .map(({ value, score }) => ({ value, chance: score / sum }))
    .sort((a, b) => b.chance - a.chance);
}

const toLessons = (entries) => entries.filter(teaches).map((entry) => ({ entry, known: cluesOf(entry) }));

// replays the past: guess each entry from only those before it, then see if the guess was right
function replay(target, lessons, span) {
  const { field, sure } = TARGETS[target];
  const from = Math.max(1, lessons.length - CHECKED);
  let right = 0;
  let wrong = 0;
  for (let i = from; i < lessons.length; i++) {
    const { entry } = lessons[i];
    const [best] = predict(target, entry, lessons.slice(0, i), entry.at, span);
    if (!best || best.chance < sure) continue;
    if (best.value === entry[field]) right++;
    else wrong++;
  }
  return { right, wrong, span };
}

let seen = '';
let records = {};

// its own score on your data, which also picks the best memory span. redone only when entries change
export function trackRecord(target) {
  const entries = state.entries.filter(teaches);
  const now = entries.map((t) => `${t.id}${t.merchant}${t.cat}${t.acc}${t.amt}${+t.at}`).join();
  if (now !== seen) [seen, records] = [now, {}];
  if (!records[target]) {
    const lessons = toLessons(entries.sort((a, b) => a.id - b.id));
    const runs = MEMORY_SPANS.map((span) => replay(target, lessons, span));
    records[target] = runs.reduce((a, b) => (b.right - b.wrong > a.right - a.wrong ? b : a));
  }
  return records[target];
}

// the best guess, or null when it isn't sure or has been wrong more often than right
export function guess(target, about) {
  const { right, wrong, span } = trackRecord(target);
  if (wrong > right + 2) return null;
  const [best] = predict(target, about, toLessons(state.entries), state.now, span);
  return best?.chance >= TARGETS[target].sure ? best.value : null;
}
