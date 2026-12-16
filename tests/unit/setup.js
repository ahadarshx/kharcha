// a small made-up person, on a fixed day, for every unit test
import { tick } from '../../public/js/finance/engine.js';
import { LIMITS, state } from '../../public/js/state.js';

const NOW = new Date(2026, 10, 20, 21, 30);
const day = (n, hour = 12) => new Date(2026, 10, 20 - n, hour);

let id = 1;
export const spend = (amt, merchant, cat, ago = 0, more = {}) => ({
  id: id++,
  at: day(ago),
  amt,
  merchant,
  cat,
  acc: 'HDFC',
  dir: 'out',
  src: 'chat',
  ...more,
});

export function reset(more = {}) {
  Object.assign(state, {
    accounts: [
      { id: 'HDFC', bal: 20000, how: 'You told me', when: day(1) },
      { id: 'Cash', bal: 500, how: 'You told me', when: day(1) },
    ],
    entries: [],
    goals: [],
    wishes: [],
    rules: [],
    memory: [],
    choices: {},
    style: {},
    profile: {},
    saveGoal: 0,
    userName: 'Riya',
    ...more,
  });
  for (const c of Object.keys(LIMITS)) delete LIMITS[c];
  tick(NOW);
}
