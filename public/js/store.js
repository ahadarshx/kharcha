import { api } from './lib/api.js';
import { toast } from './lib/dom.js';
import { CATEGORIES, CAT_WORDS, CUSTOM_COLORS, EVERYDAY, LIMITS, state } from './state.js';

export const lastSaved = { meta: '', tx: new Map(), chats: new Map() };

export const currentMeta = () => ({
  v: 1,
  onboarded: state.onboarded,
  me: state.userName,
  accts: state.accounts,
  cats: CATEGORIES,
  custom: CUSTOM_COLORS,
  rules: state.rules,
  limits: LIMITS,
  everyday: [...EVERYDAY],
  catWords: CAT_WORDS.map((x) => x[1]),
  saveGoal: state.saveGoal,
  goals: state.goals,
  wishes: state.wishes,
  profile: state.profile,
  memory: state.memory,
  choices: state.choices,
  style: state.style,
});

const replaceContents = (o, n) => {
  Object.keys(o).forEach((k) => delete o[k]);
  Object.assign(o, n);
};

export function loadMeta(m) {
  state.onboarded = !!m.onboarded;
  state.userName = m.me || '';
  state.saveGoal = m.saveGoal || 0;
  state.rules = m.rules || [];
  state.profile = m.profile || {};
  state.memory = m.memory || [];
  state.choices = m.choices || {};
  state.style = m.style || {};
  state.accounts = (m.accts || []).map((a) => ({ ...a, when: a.when && new Date(a.when) }));
  if (m.cats) replaceContents(CATEGORIES, m.cats);
  replaceContents(CUSTOM_COLORS, m.custom || {});
  replaceContents(LIMITS, m.limits || {});
  if (m.everyday) {
    EVERYDAY.clear();
    m.everyday.forEach((c) => EVERYDAY.add(c));
  }
  (m.catWords || []).forEach((c, i) => CAT_WORDS[i] && (CAT_WORDS[i][1] = c));
  state.goals = (m.goals || []).map((g) => ({
    ...g,
    by: g.by && new Date(g.by),
    from: g.from && new Date(g.from),
  }));
  state.wishes = (m.wishes || []).map(([n, p, a]) => [n, p, new Date(a)]);
}

export const queueSave = () => {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => (state.saving = state.saving.then(saveNow)), 300);
};

export async function saveNow() {
  const meta = JSON.stringify(currentMeta()),
    out = {},
    ids = new Set(),
    put = [];
  for (const t of state.entries) {
    ids.add(t.id);
    const j = JSON.stringify(t);
    if (lastSaved.tx.get(t.id) !== j) put.push([t.id, j]);
  }
  const del = [...lastSaved.tx.keys()].filter((id) => !ids.has(id));
  const ch = state.chats.filter(
    (c) => c.html !== undefined && lastSaved.chats.get(c.id) !== c.title + '\0' + c.html,
  );
  if (meta !== lastSaved.meta) out.meta = JSON.parse(meta);
  if (put.length) out.put = put.map(([, j]) => JSON.parse(j));
  if (del.length) out.del = del;
  if (ch.length)
    out.chats = ch.map((c) => ({ id: c.id, title: c.title, at: new Date(c.at).toISOString(), html: c.html }));
  if (!Object.keys(out).length) return;
  try {
    await api('/api/save', out);
    lastSaved.meta = meta;
    put.forEach(([id, j]) => lastSaved.tx.set(id, j));
    del.forEach((id) => lastSaved.tx.delete(id));
    ch.forEach((c) => lastSaved.chats.set(c.id, c.title + '\0' + c.html));
  } catch (e) {
    toast(`Couldn't save: ${e.message}. Is the Kharcha server running?`);
  }
}
