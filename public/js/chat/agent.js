import { runAgent } from '../ai/agent.js';
import { recordChoice } from '../ai/learning.js';
import { limitKey } from '../ai/tools.js';
import { api } from '../lib/api.js';
import { rupees, shortDate } from '../lib/format.js';
import { escapeHtml, html, plainMarkdown } from '../lib/markup.js';
import { LIMITS, state } from '../state.js';
import { replyMonth } from './answers.js';
import { recentTurns } from './messages.js';

export const askModel = (model) => {
  state.wokeAt = Date.now();
  return async (messages, format) => (await api('/api/ai', { model, messages, format })).content;
};

// each key is how the suggestion reads in "they said yes to: ..."
const PROPOSALS = {
  limit: {
    key: limitKey,
    title: (p) => `Limit ${p.category} to ${rupees(p.amount)} a month?`,
    apply: (p) => (LIMITS[p.category] = p.amount),
  },
  target: {
    key: () => 'a savings target',
    title: (p) => `Save ${rupees(p.amount)} a month?`,
    apply(p) {
      state.saveGoal = p.amount;
      delete state.profile.saveAfter;
    },
  },
  goal: {
    key: () => 'a new goal',
    title: (p) =>
      `Start a goal: ${p.name}, ${rupees(p.amount)}${p.by ? ` by ${shortDate(new Date(p.by))}` : ''}?`,
    apply: (p) =>
      state.goals.push({
        name: p.name,
        target: p.amount,
        saved: 0,
        by: p.by && new Date(p.by),
        from: new Date(state.now),
      }),
  },
};

const proposalCard = (p) =>
  html`<div class="card proposal" data-proposal="${escapeHtml(JSON.stringify(p))}">
    <div class="card-h"><span class="ch">${escapeHtml(PROPOSALS[p.kind].title(p))}</span></div>
    <div class="chips">
      <button class="chip" data-act="approve">Yes, do it</button
      ><button class="chip" data-act="decline">Not now</button>
    </div>
  </div>`;

export function applyProposal(card) {
  const p = JSON.parse(card.dataset.proposal);
  PROPOSALS[p.kind].apply(p);
  recordChoice(PROPOSALS[p.kind].key(p), 'yes');
}

export function refuseProposal(card) {
  const p = JSON.parse(card.dataset.proposal);
  recordChoice(PROPOSALS[p.kind].key(p), 'no');
}

const isEcho = (answer, question) => {
  const bare = (s) => s.toLowerCase().replace(/\W/g, '');
  return bare(answer) === bare(question);
};

export async function replyAsk(question, onStep = () => {}) {
  if (!state.status.quick)
    return {
      steps: [],
      html: `<p>I need the local model for that, and it isn't running. Logging, balances and “how much” questions still work.</p>`,
    };
  const model = state.model === 'Deep' && state.status.deep ? 'deep' : 'quick';
  const steps = [];
  const { text, proposals } = await runAgent(question, {
    chat: askModel(model),
    history: recentTurns(3),
    onStep(label) {
      steps.push(label);
      onStep(steps);
    },
  });
  if (!text || isEcho(text, question)) {
    const month = replyMonth();
    return {
      steps,
      html: `<p>I couldn't answer that reliably from your numbers. Here's where things stand:</p>${month.html}`,
    };
  }
  return {
    steps,
    html: `<div class="ai-text">${plainMarkdown(text)}</div>${proposals.map(proposalCard).join('')}`,
  };
}
