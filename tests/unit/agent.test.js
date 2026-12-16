import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { runAgent } from '../../public/js/ai/agent.js';
import { checkFigures } from '../../public/js/ai/grounding.js';
import { interpret } from '../../public/js/ai/interpret.js';
import { LIMITS, state } from '../../public/js/state.js';
import { reset, spend } from './setup.js';

const entries = () => [
  spend(400, 'Swiggy', 'Food', 1),
  spend(200, 'Canteen', 'Food', 2),
  spend(1000, 'Myntra', 'Shopping', 3),
];

beforeEach(() => reset({ entries: entries() }));

const step = (tool, args = {}) => JSON.stringify({ thought: '', action: { tool, args } });

// plays back one reply per step and keeps what the model was sent
function scripted(...replies) {
  const seen = [];
  const chat = async (messages, schema) => {
    seen.push({ last: messages.at(-1).content, schema });
    return replies.length > 1 ? replies.shift() : replies[0];
  };
  return { chat, seen };
}

test('looks something up, then answers from it', async () => {
  const { chat, seen } = scripted(
    step('spending', { about: 'food', period: 'last 30 days' }),
    step('answer', { text: 'Food took ₹600.' }),
  );
  const run = await runAgent('do i eat out too much?', { chat });
  assert.equal(run.text, 'Food took ₹600.');
  assert.equal(run.trace[0].result.total, '₹600');
  assert.match(seen[1].last, /₹600/, 'the result goes back to the model');
  assert.equal(run.corrected, null);
});

test('the first step cannot be an answer', async () => {
  const { chat, seen } = scripted(step('money_overview'), step('answer', { text: 'Fine.' }));
  await runAgent('am i ok?', { chat });
  const tools = (call) => JSON.stringify(call.schema);
  assert.doesNotMatch(tools(seen[0]), /"answer"/);
  assert.match(tools(seen[1]), /"answer"/);
});

test('an invented figure gets one retry, then is cut', async () => {
  const { chat, seen } = scripted(
    step('spending', { about: 'food', period: 'last 30 days' }),
    step('answer', { text: 'You spent ₹9,999.' }),
    step('answer', { text: 'You spent ₹600. Others spend ₹8,888.' }),
  );
  const run = await runAgent('how is my food spending?', { chat });
  assert.match(seen[2].last, /₹9,999/);
  assert.equal(run.text, 'You spent ₹600.');
  assert.deepEqual(run.dropped, ['Others spend ₹8,888.']);
});

test('suggestions need a known amount and change nothing by themselves', async () => {
  const { chat } = scripted(
    step('propose_limit', { category: 'Food', amount: 4321 }),
    step('what_if', { about: 'food', cut_percent: 50 }),
    step('propose_limit', { category: 'Food', amount: 300 }),
    step('answer', { text: 'Try ₹300 a month?' }),
  );
  const run = await runAgent('suggest a food limit', { chat });
  assert.match(run.trace[0].result.error, /only propose an amount/);
  assert.deepEqual(run.proposals, [{ kind: 'limit', category: 'Food', amount: 300 }]);
  assert.deepEqual(LIMITS, {});
});

test('stops a model that never answers', async () => {
  const { chat, seen } = scripted(step('money_overview'));
  const run = await runAgent('am i ok?', { chat });
  assert.equal(run.text, '');
  assert(seen.length <= 7);
});

test('only remembers what the user said', async () => {
  const { chat } = scripted(
    step('remember', { fact: 'Has a brother in Canada' }),
    step('remember', { fact: 'Moving to Pune' }),
    step('answer', { text: 'Noted.' }),
  );
  await runAgent("i'm moving to pune soon", { chat });
  assert.deepEqual(state.memory, ['Moving to Pune']);
});

test('checks amounts and percentages, not small counts', () => {
  const source = '{"total":"₹1,200","share":"18%"}';
  assert.equal(checkFigures('₹1,200 is 18%. Cook 2 nights a week.', source).dropped.length, 0);
  assert.equal(checkFigures('That is 40% of it.', source).dropped.length, 1);
});

test('drops a spend the model made up', async () => {
  const chat = async () => '{"commands":["80 auto from cash","9999 gold from hdfc"]}';
  const { spends } = await interpret('took an auto, cost me like 80 in cash i think', { chat });
  assert.deepEqual(
    spends.map((s) => [s.amt, s.acc]),
    [[80, 'Cash']],
  );
});

test('a plain message never reaches the model', async () => {
  const chat = () => assert.fail('the model was called');
  const { spends } = await interpret('90 momos cash', { chat });
  assert.equal(spends[0].amt, 90);
});
