import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { runAgent } from '../../public/js/ai/agent.js';
import { guess, trackRecord } from '../../public/js/ai/learner.js';
import * as learning from '../../public/js/ai/learning.js';
import { categoryFor } from '../../public/js/finance/categories.js';
import { tick } from '../../public/js/finance/engine.js';
import { savingIdeas } from '../../public/js/finance/insights.js';
import { LIMITS, state } from '../../public/js/state.js';
import { reset, spend } from './setup.js';

const at = (ago, hour) => ({ at: new Date(2026, 10, 20 - ago, hour, 15) });
const every = (days, hour, amt, shop, cat) => days.map((d) => spend(amt, shop, cat, d, at(d, hour)));

// chai in the afternoon and swiggy at night, on the last few weekdays
const routine = () => [
  ...every([1, 2, 3, 4, 7, 8, 9], 17, 20, 'Chai', 'Food'),
  ...every([1, 3, 4, 8, 9, 10, 11], 21, 300, 'Swiggy', 'Food'),
];

beforeEach(() => reset({ entries: routine() }));

test('guesses the next spend from the time of day', () => {
  assert.deepEqual(learning.likelySpend(), { merchant: 'Swiggy', amount: 300, account: 'HDFC' });
  tick(new Date(2026, 10, 20, 17));
  assert.equal(learning.likelySpend().merchant, 'Chai');
  tick(new Date(2026, 10, 20, 9));
  assert.equal(learning.likelySpend(), null, 'nothing usual at 9 am');
});

test('offers nothing once it is logged, or with nothing to learn from', () => {
  state.entries = [...routine(), spend(310, 'Swiggy', 'Food', 0, at(0, 20))];
  assert.notEqual(learning.likelySpend()?.merchant, 'Swiggy');
  state.entries = [];
  assert.equal(learning.likelySpend(), null);
});

test('a spend saved at noon does not count as a lunchtime habit', () => {
  state.entries = [1, 2, 3, 4, 7, 8].map((d) => spend(90, 'Momos', 'Food', d));
  assert.match(learning.habits()[0], /^Momos: 6 times in 30 days, about ₹90 each$/);
});

test('learns a category from a single entry, and unlearns it with the entry', () => {
  const read = () => categoryFor('dawai', 'out');
  assert.equal(read(), 'Other');
  state.entries.push(spend(260, 'Dawai', 'Health', 1));
  assert.equal(read(), 'Health');
  assert.equal(categoryFor('zxcv', 'out'), 'Other', 'one entry says nothing about other words');
  state.entries.at(-1).cat = 'Fun';
  assert.equal(read(), 'Fun', 'a correction changes the next guess');
  state.entries.pop();
  assert.equal(read(), 'Other');
});

test('your own entries beat the built-in words', () => {
  assert.equal(categoryFor('coffee', 'out'), 'Food');
  state.entries.push(spend(200, 'Coffee', 'Fun', 1), spend(220, 'Coffee', 'Fun', 2));
  assert.equal(categoryFor('coffee', 'out'), 'Fun');
});

test('learns which account you use for what', () => {
  state.entries.push(
    spend(40, 'Auto', 'Transport', 1, { acc: 'Cash' }),
    spend(50, 'Auto', 'Transport', 3, { acc: 'Cash' }),
  );
  assert.equal(guess('account', { merchant: 'Auto', amt: 45 }), 'Cash');
  assert.equal(guess('account', { merchant: 'Swiggy', amt: 300 }), 'HDFC');
});

test('scores itself on the past, and stays quiet where it keeps missing', () => {
  const good = trackRecord('category');
  assert(good.right > 5 && good.wrong === 0);
  const shops = ['Blue', 'Green'];
  state.entries = Array.from({ length: 30 }, (_, i) =>
    spend(100, 'Stall', 'Food', 30 - i, { acc: shops[i % 2] }),
  );
  const bad = trackRecord('account');
  if (bad.wrong > bad.right + 2) assert.equal(guess('account', { merchant: 'Stall', amt: 100 }), null);
  assert(bad.right + bad.wrong > 0);
});

test('follows a change of habit', () => {
  const old = Array.from({ length: 20 }, (_, i) => spend(60, 'Cafe', 'Food', 90 - i, { acc: 'Cash' }));
  const now = Array.from({ length: 8 }, (_, i) => spend(60, 'Cafe', 'Food', 8 - i, { acc: 'HDFC' }));
  state.entries = [...old, ...now];
  assert.equal(guess('account', { merchant: 'Cafe', amt: 60 }), 'HDFC');
});

test('stays fast with years of entries', () => {
  state.entries = Array.from({ length: 4000 }, (_, i) =>
    spend(
      20 + (i % 300),
      `Shop ${'abcdefgh'[i % 8]}xyz`,
      'Food',
      Math.floor(i / 6),
      at(Math.floor(i / 6), i % 24),
    ),
  );
  const start = performance.now();
  guess('category', { merchant: 'Shop' });
  assert(performance.now() - start < 1500);
});

test('saving ideas follow what was accepted and refused', () => {
  const keys = () => savingIdeas().list.map((x) => x.key);
  assert(keys().includes('less Swiggy'));
  learning.recordChoice('less Swiggy', 'no');
  assert(keys().includes('less Swiggy'), 'one no is not enough');
  learning.recordChoice('less Swiggy', 'no');
  assert(!keys().includes('less Swiggy'));
  learning.recordChoice('less Swiggy', 'yes');
  assert(keys().includes('less Swiggy'), 'a yes brings it back');
});

test('picks up how they write, and changes when they do', () => {
  for (let i = 0; i < 6; i++) learning.noticeStyle('aaj 50 ka chai piya');
  assert.match(learning.aboutUser().join('\n'), /very short[\s\S]*Hinglish/);
  for (let i = 0; i < 30; i++)
    learning.noticeStyle('today i spent some money on lunch with my friends from work');
  assert.doesNotMatch(learning.aboutUser().join('\n'), /very short|Hinglish/);
});

const step = (tool, args = {}) => JSON.stringify({ thought: '', action: { tool, args } });
const scripted = (...replies) => {
  const seen = [];
  const chat = async (messages) => (seen.push(messages.map((m) => m.content)), replies.shift());
  return { chat, seen };
};
const look = step('spending', { about: 'food', period: 'last 30 days' });
const cut = step('what_if', { about: 'food', cut_percent: 50 });

test('the agent is told the habits and the refusals', async () => {
  learning.recordChoice('a limit on Shopping', 'no');
  learning.recordChoice('a limit on Shopping', 'no');
  const { chat, seen } = scripted(look, step('answer', { text: 'Mostly Swiggy.' }));
  await runAgent('am i eating out too much?', { chat });
  assert.match(seen[0][0], /Swiggy: 7 times/);
  assert.match(seen[0][0], /never suggest or mention them: a limit on Shopping/);
});

test('a limit offered only in words still gets its button', async () => {
  const { chat } = scripted(look, cut, step('answer', { text: 'I suggest a food limit of ₹1,120 a month.' }));
  const { proposals } = await runAgent('what limit should i put on food?', { chat });
  assert.deepEqual(proposals, [{ kind: 'limit', category: 'Food', amount: 1120 }]);
});

test('asks again when a limit was wanted and none came', async () => {
  const { chat, seen } = scripted(
    look,
    step('answer', { text: 'Food is most of it.' }),
    cut,
    step('propose_limit', { category: 'Food', amount: 1120 }),
    step('answer', { text: "You've set a food limit of ₹1,120. Cook twice a week." }),
  );
  const { proposals, text } = await runAgent('suggest a limit for food', { chat });
  assert.equal(proposals.length, 1);
  assert.equal(seen.length, 5);
  assert.equal(text, 'Cook twice a week.', 'it never claims to have set it');
});

test('talking about an old limit is not a new offer', async () => {
  LIMITS.Food = 3000;
  const { chat } = scripted(step('goals'), step('answer', { text: 'You have a ₹3,000 food limit.' }));
  assert.deepEqual((await runAgent('am i ok on food?', { chat })).proposals, []);
});

test('a shop amount never becomes a category limit, nor does what they already spend', async () => {
  const { chat } = scripted(
    look,
    step('propose_limit', { category: 'Swiggy', amount: 2100 }),
    step('propose_limit', { category: 'Food', amount: 2240 }),
    cut,
    step('propose_limit', { category: 'Food', amount: 1120 }),
    step('answer', { text: 'Try ₹1,120 a month.' }),
  );
  const run = await runAgent('suggest a food limit', { chat });
  assert.match(run.trace[1].result.error, /Swiggy is a shop in Food/);
  assert.match(run.trace[2].result.error, /no lower than/);
  assert.deepEqual(
    run.proposals.map((p) => p.amount),
    [1120],
  );
});

test('an amount worked out for one shop is not offered for the category', async () => {
  const { chat } = scripted(
    step('what_if', { about: 'swiggy', cut_percent: 50 }),
    step('answer', { text: 'Try a food limit of ₹1,050 a month.' }),
    cut,
    step('answer', { text: 'Try a food limit of ₹1,120 a month.' }),
  );
  const { proposals } = await runAgent('suggest a food limit', { chat });
  assert.deepEqual(
    proposals.map((p) => p.amount),
    [1120],
  );
});

test('works out a limit itself when the model cannot', async () => {
  const { chat } = scripted(look, step('answer', { text: 'Hmm.' }), look, step('answer', { text: 'Hmm.' }));
  const { proposals, text } = await runAgent('suggest a food limit', { chat });
  assert.equal(proposals[0].amount, 1900);
  assert.match(text, /₹2,240 on food.*₹1,900/);
});
