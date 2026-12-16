import { guess } from '../ai/learner.js';
import { titleCase } from '../lib/format.js';
import { CATEGORIES, CAT_WORDS, CUSTOM_COLORS, EVERYDAY, FIXED, LIMITS, SWATCHES, state } from '../state.js';

export const findCategory = (w) => {
  w = w.trim().toLowerCase();
  return Object.keys(CATEGORIES).find((c) => [w, w + 's', w.replace(/s$/, '')].includes(c.toLowerCase()));
};

export function addCategory(name, colour) {
  const have = findCategory(name);
  if (have) return have;
  name = titleCase(name);
  CATEGORIES[name] = 'tag';
  CUSTOM_COLORS[name] = colour || SWATCHES[Object.keys(CUSTOM_COLORS).length % SWATCHES.length];
  EVERYDAY.add(name);
  state.rules.push({ match: name.toLowerCase().replace(/s$/, ''), cat: name });
  return name;
}

export function addRule(shop, cat) {
  shop = shop.trim().toLowerCase();
  state.rules = state.rules.filter((r) => r.match !== shop);
  state.rules.push({ match: shop, cat });
  const moved = state.entries.filter(
    (t) => t.dir === 'out' && t.merchant.toLowerCase().includes(shop) && t.cat !== cat,
  );
  moved.forEach((t) => (t.cat = cat));
  return moved.length;
}

export function renameCategory(from, to) {
  to = titleCase(to);
  CATEGORIES[to] = CATEGORIES[from];
  delete CATEGORIES[from];
  for (const m of [CUSTOM_COLORS, LIMITS])
    if (from in m) {
      m[to] = m[from];
      delete m[from];
    }
  if (EVERYDAY.delete(from)) EVERYDAY.add(to);
  for (const x of [...state.rules, ...state.entries]) if (x.cat === from) x.cat = to;
  for (const x of CAT_WORDS) if (x[1] === from) x[1] = to;
  return to;
}

export function deleteCategory(c) {
  state.entries.forEach((t) => t.cat === c && (t.cat = 'Other'));
  state.rules = state.rules.filter((r) => r.cat !== c);
  delete CATEGORIES[c];
  delete CUSTOM_COLORS[c];
  delete LIMITS[c];
  EVERYDAY.delete(c);
}

// what you filed this kind of thing under before
function learnedCategory(merchant) {
  const cat = guess('category', { merchant });
  return cat !== 'Other' && cat in CATEGORIES && cat;
}

export const categoryFor = (words, dir) =>
  dir === 'in'
    ? 'Income'
    : (!FIXED.has(findCategory(words)) && findCategory(words)) ||
      state.rules.find((r) => words.toLowerCase().includes(r.match))?.cat ||
      learnedCategory(words) ||
      (CAT_WORDS.find(([re]) => re.test(words.toLowerCase())) || [, 'Other'])[1];
