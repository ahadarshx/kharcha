import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { addEntry, applyToBalance, findRepeats } from '../../public/js/finance/ledger.js';
import { affordability, budgetPlan } from '../../public/js/finance/planning.js';
import { accountById, state } from '../../public/js/state.js';
import { reset, spend } from './setup.js';

beforeEach(() => reset());

test('a budget adds up to the last rupee', () => {
  const plan = { income: 41999, fixed: 11117, save: 6000, usual: null };
  const { rows } = budgetPlan(plan);
  const total = rows.reduce((sum, [, v]) => sum + v, 0);
  assert.equal(total + plan.fixed + plan.save, plan.income);
});

test('a budget with nothing left over has no rows', () => {
  assert.deepEqual(budgetPlan({ income: 10000, fixed: 9000, save: 2000, usual: null }).rows, []);
});

test('affordability asks for what it does not know', () => {
  assert.equal(affordability(100).verdict, 'yes');
  assert.deepEqual(affordability(60000), { verdict: 'unknown', missing: 'salary' });
  state.profile = { salary: 42000 };
  assert.deepEqual(affordability(60000), { verdict: 'unknown', missing: 'fixed' });
});

test('a big purchase comes with ways to reach it', () => {
  reset({ profile: { salary: 42000, fixed: 11000 }, saveGoal: 6000 });
  const { verdict, plans, spare, emi } = affordability(60000);
  assert.equal(verdict, 'later');
  for (const p of plans) assert(spare + p.rate * p.months >= 60000, 'the plan reaches the price');
  assert.equal(emi.monthly, 5000);
});

test('money in a goal is not free to spend', () => {
  assert.equal(affordability(6000).verdict, 'yes');
  state.goals = [{ name: 'Trip', target: 30000, saved: 19000 }];
  assert.notEqual(affordability(6000).verdict, 'yes');
});

test('a spend moves the balance and undo puts it back', () => {
  const entry = spend(120, 'Chai', 'Food');
  applyToBalance(entry, 1);
  const after = accountById('HDFC').bal;
  applyToBalance(entry, -1);
  assert.deepEqual([after, accountById('HDFC').bal], [19880, 20000]);
});

test('finds an entry saved twice', () => {
  addEntry(spend(250, 'Shampoo', 'Shopping'));
  addEntry(spend(60, 'Metro', 'Transport'));
  assert.equal(findRepeats().length, 0);
  addEntry(spend(250, 'Shampoo', 'Shopping'));
  assert.equal(findRepeats().length, 1);
});
