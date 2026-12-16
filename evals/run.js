// scores the real models on made-up messages and questions: npm run eval -- test quick
import { readFile, writeFile } from 'node:fs/promises';
import { runAgent } from '../public/js/ai/agent.js';
import { checkFigures } from '../public/js/ai/grounding.js';
import { interpret } from '../public/js/ai/interpret.js';
import { tick } from '../public/js/finance/engine.js';
import { startOfDay } from '../public/js/lib/time.js';
import { LIMITS, state } from '../public/js/state.js';
import { sampleData } from '../scripts/sample-data.js';
import { MODELS, chat } from '../server/ollama.js';

// a fixed day, so the data and the expected dates never move
const NOW = new Date(2026, 10, 20, 21, 30);
const DAY = 864e5;
const read = async (name) => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
const score = (list, test) => `${list.filter(test).length}/${list.length}`;
const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

function loadSample() {
  const { meta, put } = sampleData(NOW);
  Object.assign(state, {
    userName: meta.me,
    accounts: meta.accts,
    entries: put,
    saveGoal: meta.saveGoal,
    goals: meta.goals,
    wishes: meta.wishes,
    profile: meta.profile,
    memory: [],
    choices: {},
    style: {},
  });
  Object.assign(LIMITS, meta.limits);
  tick(NOW);
}

const timed = async (work) => {
  const start = performance.now();
  const result = await work();
  return [result, (performance.now() - start) / 1000];
};

const daysBack = (item) => (item.day ? Math.round((startOfDay(NOW) - startOfDay(item.day)) / DAY) : 0);

async function scoreMessages(messages, model) {
  const rows = [];
  for (const expected of messages) {
    loadSample();
    let calls = 0;
    const ask = model && ((list, format) => (calls++, chat({ model, messages: list, format })));
    const [{ spends, actions }, seconds] = await timed(() => interpret(expected.text, { chat: ask }));
    const wanted = expected.spends || [];
    const pairs = wanted.map((want) => [want, spends.find((s) => s.amt === want[0])]);
    const invented = spends.filter((s) => !wanted.some(([amt]) => amt === s.amt));
    // the app hands anything it can't place to the agent
    const types = spends.length || actions.length ? actions.map((a) => a.type).join() : 'ask';
    const row = {
      text: expected.text,
      amounts: pairs.every(([, got]) => got) && !invented.length && spends.length === wanted.length,
      direction: pairs.every(([want, got]) => got?.dir === (want[4] || 'out')),
      category: pairs.every(([want, got]) => got && (!want[1] || got.cat === want[1])),
      account: pairs.every(([want, got]) => got && got.acc === want[2]),
      date: pairs.every(([want, got]) => got && daysBack(got) === want[3]),
      action: types === (expected.actions || []).join(),
      seconds,
      calls,
      got: { spends: spends.map((s) => [s.amt, s.cat, s.acc, daysBack(s), s.dir]), actions: types },
    };
    row.correct = ['amounts', 'direction', 'category', 'account', 'date', 'action'].every((key) => row[key]);
    rows.push(row);
  }
  const logged = rows.filter((_, i) => messages[i].spends);
  const fields = ['amounts', 'category', 'account', 'date'].map((key) => [key, score(logged, (r) => r[key])]);
  const summary = {
    fullyCorrect: score(rows, (r) => r.correct),
    ...Object.fromEntries(fields),
    action: score(rows, (r) => r.action),
    skippedModel: score(rows, (r) => !r.calls),
    medianSeconds: model ? median(rows.filter((r) => r.calls).map((r) => r.seconds)).toFixed(1) : '0.0',
  };
  return { summary, rows };
}

async function scoreQuestions(questions, model) {
  const rows = [];
  for (const expected of questions) {
    loadSample();
    const ask = (messages, format) => chat({ model, messages, format });
    const [run, seconds] = await timed(() =>
      runAgent(expected.text, { chat: ask }).catch((e) => ({
        text: '',
        trace: [],
        proposals: [],
        error: e.message,
      })),
    );
    const evidence = [expected.text, ...run.trace.map((t) => JSON.stringify(t.result)), ...state.memory].join(
      '\n',
    );
    rows.push({
      text: expected.text,
      answered: !!run.text,
      rightTool: run.trace.some((t) => expected.tools.includes(t.tool)),
      grounded: !checkFigures(run.text, evidence).dropped.length,
      firstDraftGrounded: !run.corrected,
      firstDraftDropped: run.corrected || [],
      proposal: !expected.proposal || run.proposals.some((p) => p.kind === expected.proposal),
      remembered: !expected.remembers || state.memory.length > 0,
      seconds,
      tools: run.trace.map((t) => `${t.tool}(${JSON.stringify(t.args)})${t.result.error ? ' refused' : ''}`),
      answer: run.text,
      error: run.error,
    });
  }
  const summary = {
    answered: score(rows, (r) => r.answered),
    usedRightTool: score(rows, (r) => r.rightTool),
    firstDraftGrounded: score(rows, (r) => r.firstDraftGrounded),
    finalGrounded: score(rows, (r) => r.grounded),
    medianSeconds: median(rows.map((r) => r.seconds)).toFixed(1),
  };
  return { summary, rows };
}

const args = process.argv.slice(2);
const set = args.includes('dev') ? 'dev' : 'test';
const models = args.filter((a) => a !== 'dev' && a !== 'test');
const allMessages = await read(`messages-${set}.json`);
const allQuestions = await read(`questions-${set}.json`);

loadSample();
for (const name of models.length ? models : ['rules', 'quick', 'deep']) {
  const model = name === 'rules' ? null : MODELS[name];
  // the first call loads the model, so it isn't timed
  if (model)
    await interpret('a plate of momos set me back 90', {
      chat: (m, format) => chat({ model, messages: m, format }),
    });
  const result = { model: model || 'rules only', messages: await scoreMessages(allMessages, model) };
  if (model) result.questions = await scoreQuestions(allQuestions, model);
  console.log(`\n${result.model}`);
  console.table({ messages: result.messages.summary });
  if (model) console.table({ questions: result.questions.summary });
  await writeFile(
    new URL(`results/${set}-${name}.json`, import.meta.url),
    JSON.stringify(result, null, 2) + '\n',
  );
}
