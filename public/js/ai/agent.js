import { amountsIn } from '../language/amounts.js';
import { CATEGORIES, LIMITS, state } from '../state.js';
import { spendByCategory } from '../finance/engine.js';
import { rupees } from '../lib/format.js';
import { checkFigures } from './grounding.js';
import { aboutUser } from './learning.js';
import { TOOLS, runTool } from './tools.js';

const MAX_STEPS = 5;

const PERSONA = `You are Kharcha, a warm, straight-talking friend who is good with money. The user lives in India and talks to you inside their own budgeting app.
You know nothing about their money until you look it up. Work in steps: pick one tool, read its result, then pick another or answer.
How to work:
- Look things up before judging. One or two tools is usually enough. Never call the same tool twice with the same args.
- Copy figures exactly from tool results. Never do sums yourself; use what_if for that.
- To suggest a limit, savings target or goal, call the matching propose tool, then ask if they want it.
- If they tell you something lasting about their life or plans, call remember.
- Only say something went up, down or stayed the same if a result compares it with before.
- "covers" says what a result is about. Never describe it as another period or thing.
- If daysLogged is under 14, or the results don't cover the question, say you can't tell yet.
How to answer:
- Talk like a friend texting: 1 to 4 short sentences, contractions, no headings, lists or emoji. Don't greet them or open with their name.
- Say the honest verdict first, then why, then one thing to do. Only put an amount on that suggestion if a tool gave you it. Be kind, never preachy, and never compare them with other people.
- Write money like ₹1,23,456.`;

// the model never sees the schema itself, so the prompt has to spell out each argument
const describeArgs = (args) =>
  Object.entries(args)
    .map(([name, { description }]) => `\n  ${name}: ${description}`)
    .join('');

const toolList = () =>
  Object.entries(TOOLS)
    .map(([name, { description, args }]) => `${name}: ${description}${describeArgs(args)}`)
    .join('\n');

const callSchema = (tool, properties) => ({
  type: 'object',
  properties: {
    tool: { type: 'string', enum: [tool] },
    args: { type: 'object', properties, required: Object.keys(properties) },
  },
  required: ['tool', 'args'],
});

const ANSWER_CALL = callSchema('answer', { text: { type: 'string' } });

// the schema is enforced while the model writes, so every step is a valid tool call
const stepSchema = (calls) => ({
  type: 'object',
  properties: {
    thought: { type: 'string', maxLength: 140 },
    action: calls.length > 1 ? { anyOf: calls } : calls[0],
  },
  required: ['thought', 'action'],
});

const TOOL_CALLS = Object.entries(TOOLS).map(([name, { args }]) => callSchema(name, args));
// the first step has to be a lookup, or a small model answers from thin air
const LOOK_UP = stepSchema(TOOL_CALLS);
const ANY_STEP = stepSchema([...TOOL_CALLS, ANSWER_CALL]);
const ANSWER_ONLY = stepSchema([ANSWER_CALL]);

// letters stand in for figures, so the example can't be mistaken for the user's data
const EXAMPLE = `Example of the steps, for someone else who asked "do i order in too much?":
1. {"thought":"I need their food spending.","action":{"tool":"spending","args":{"about":"food","period":"last 30 days"}}}
2. The result says they spent A, which is B of salary, mostly at shop C.
3. {"thought":"C is most of it. I can answer.","action":{"tool":"answer","args":{"text":"Honestly, yes. Food took A last month, B of your salary, and most of that was C. Pick two nights a week to cook and you'll feel the difference."}}}`;

const systemPrompt = (noticed) =>
  [
    PERSONA,
    `Tools:\n${toolList()}\nanswer(text): reply to the user`,
    EXAMPLE,
    `Today is ${state.now.toDateString()}.${state.userName ? ` The user is called ${state.userName}.` : ''}`,
    state.memory.length && `What they've told you before:\n${state.memory.map((m) => `- ${m}`).join('\n')}`,
    noticed.length &&
      `What you've noticed about them. Use it only when it fits the question:\n${noticed.map((m) => `- ${m}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');

// small models greet on every reply, however they're asked not to
const withoutGreeting = (text) =>
  text.replace(/^(?:hey|hi|hello)\b[^.,!?]{0,20}[.,!]\s*(\w)/i, (_, first) => first.toUpperCase());

const ASKS_FOR_LIMIT = /\b(?:suggest|what|which|should|pick|set|give)\b.*\b(?:limit|cap)\b/i;
const NUDGE =
  'They want an actual limit. Call what_if about the whole category with a 10 to 20 percent cut, then propose_limit with the "after" amount.';

// a limit offered only in words still gets its yes button
function limitIn(text, question, trace) {
  const sentence = text.split(/(?<=[.!?])\s+/).find((s) => /\b(?:limit|cap)/i.test(s) && /₹/.test(s));
  if (!sentence || !(ASKS_FOR_LIMIT.test(question) || /\b(?:suggest|try|set|how about)/i.test(sentence)))
    return null;
  // a figure about one shop isn't a limit for its whole category
  if (state.entries.some((t) => t.merchant && sentence.toLowerCase().includes(t.merchant.toLowerCase())))
    return null;
  const places = [sentence, question, ...trace.map((t) => t.args.about || '')];
  const named = (words) => Object.keys(CATEGORIES).find((c) => words.toLowerCase().includes(c.toLowerCase()));
  const category = places.map(named).find(Boolean);
  const near =
    sentence.match(/\b(?:limit|cap)\w*\b[^₹]*(₹[\d,]+)/i) || sentence.match(/(₹[\d,]+)[^₹]*\b(?:limit|cap)/i);
  const amount = near && amountsIn(near[1])[0];
  return category && amount !== LIMITS[category] ? { category, amount } : null;
}

// when the model can't manage it, 15 percent under what they spend now
function ownLimit(question) {
  const category = Object.keys(CATEGORIES).find((c) => question.toLowerCase().includes(c.toLowerCase()));
  const spent = category && Math.round(spendByCategory(state.last30)[category] || 0);
  const amount = Math.round((spent * 0.85) / 10) * 10;
  if (!amount) return null;
  const { proposal } = runTool('propose_limit', { category, amount }, { evidence: `${amount}`, question });
  if (!proposal) return null;
  return {
    text: `You spent ${rupees(spent)} on ${category.toLowerCase()} in the last 30 days. I'd try ${rupees(amount)}, about 15% less.`,
    proposals: [proposal],
  };
}

const CLAIMS_DONE =
  /\b(?:i|you|we)['’]?(?:ve| have) (?:just |now )?set\b|\b(?:i|we) (?:just )?set\b|\b(?:limit|target|goal) (?:(?:is|has been) (?:now )?)?set (?:at|to)\b|\bnotif/i;

// nothing is set until they press yes, so never say that it is
const withoutClaims = (text) =>
  text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !CLAIMS_DONE.test(s))
    .join(' ') || "Here's what I'd try.";

// chat(messages, schema) resolves to the model's json text, so tests can pass in a fake one
export async function runAgent(question, { chat, history = [], onStep = () => {} }) {
  const earlier = history.map((t) => `${t.role === 'user' ? 'User' : 'You'}: ${t.content}`).join('\n');
  const noticed = aboutUser();
  const messages = [
    { role: 'system', content: systemPrompt(noticed) },
    { role: 'user', content: earlier ? `Earlier:\n${earlier}\n\nNow: ${question}` : question },
  ];
  const trace = [];
  const proposals = [];
  let evidence = [question, earlier, ...state.memory, ...noticed].join('\n');
  let corrected = null;
  let nudged = false;

  for (let turn = 0; turn <= MAX_STEPS + 1; turn++) {
    const mustAnswer = turn >= MAX_STEPS || (corrected && !nudged);
    const schema =
      turn === 0 || messages.at(-1).content === NUDGE ? LOOK_UP : mustAnswer ? ANSWER_ONLY : ANY_STEP;
    const reply = await chat(messages, schema);
    const { action } = JSON.parse(reply);
    messages.push({ role: 'assistant', content: reply });

    if (action.tool === 'answer') {
      const { text, dropped } = checkFigures(withoutGreeting(action.args.text), evidence);
      if (!dropped.length || corrected) {
        const limit = !proposals.length && limitIn(text, question, trace);
        const offer = limit && runTool('propose_limit', limit, { evidence, question, trace }).proposal;
        if (offer) proposals.push(offer);
        if (!proposals.length && ASKS_FOR_LIMIT.test(question) && !nudged && turn < MAX_STEPS) {
          nudged = true;
          messages.push({ role: 'user', content: NUDGE });
          continue;
        }
        const own = !proposals.length && ASKS_FOR_LIMIT.test(question) && ownLimit(question);
        if (own) return { ...own, trace, corrected, dropped };
        return { text: proposals.length ? withoutClaims(text) : text, trace, proposals, corrected, dropped };
      }
      corrected = dropped;
      messages.push({
        role: 'user',
        content: `These sentences have figures that aren't in your results: ${dropped.join(' ')}\nThe user hasn't seen that draft. Write the whole answer again using only exact figures from the results, or no figures.`,
      });
      continue;
    }

    const repeated = trace.some((t) => t.tool === action.tool && sameArgs(t.args, action.args));
    const result = repeated
      ? { error: 'you already have this result, so answer now' }
      : runTool(action.tool, action.args, { evidence, question, trace });
    if (!repeated) trace.push({ tool: action.tool, args: action.args, result });
    if (result.proposal) proposals.push(result.proposal);
    if (!result.error) onStep(TOOLS[action.tool].label(action.args));
    const content = `Result: ${JSON.stringify(result)}`;
    evidence += `\n${content}`;
    messages.push({ role: 'user', content });
  }
  return { text: '', trace, proposals, corrected, dropped: [] };
}

const sameArgs = (a, b) => JSON.stringify(a) === JSON.stringify(b);
