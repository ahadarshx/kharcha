import { interpret } from '../ai/interpret.js';
import { noticeStyle } from '../ai/learning.js';
import { tick } from '../finance/engine.js';
import { findRepeats } from '../finance/ledger.js';
import { REPEAT_WORDS, goalCommand, parseBalance } from '../language/commands.js';
import { SMALL_TALK, intent } from '../language/questions.js';
import { missingField, parseSpends } from '../language/spends.js';
import { $, $$, input, thread } from '../lib/dom.js';
import { isoDate, shortDate } from '../lib/format.js';
import { escapeHtml } from '../lib/markup.js';
import { state } from '../state.js';
import { showView } from '../views/shell.js';
import { askModel, replyAsk } from './agent.js';
import { replyBalances, replyCut, replyHelp, replyHowMuch, replyMonth, replyWhen } from './answers.js';
import { autosize, renderAttachments } from './composer.js';
import { openChat, renderHistory } from './history.js';
import { readInputs, smsChunks } from './imports.js';
import { answerSpend, finishLogging, replyBalance, replyMove, replySpends } from './logging.js';
import { addAssistantMessage, addUserMessage, recentTurns, reply } from './messages.js';
import { answerNumber, replyAfford, replyPlan, replyProfile } from './planning.js';
import { replyCategory, replyFix, replyGoal } from './updates.js';

const REPLIES = {
  help: replyHelp,
  ask: replyAsk,
  profile: replyProfile,
  goal: replyGoal,
  move: replyMove,
  category: replyCategory,
  fix: replyFix,
  balance: replyBalance,
  balances: replyBalances,
  afford: replyAfford,
  plan: replyPlan,
  cut: replyCut,
  when: replyWhen,
  howmuch: replyHowMuch,
  month: replyMonth,
};

const SAYS_YES = /^(?:yes|yeah|yep|yup|sure|ok(?:ay)?|haan?|do it|go ahead|please do)\b[\s\w,]{0,14}[!.]*$/;

function replySmallTalk(said) {
  const name = state.userName ? ` ${escapeHtml(state.userName)}` : '';
  const line = /^(?:thank|ok|cool|nice|great)/.test(said)
    ? 'Anytime.'
    : /^(?:bye|good night)/.test(said)
      ? 'See you. Tell me about tomorrow when it happens.'
      : `Hi${name}. What did you spend?`;
  return { steps: [], html: `<p>${line}</p>` };
}

// an unanswered "how much was it?" and a balance are clues to each other, so hold on to both
function holdBalance(balance) {
  state.balanceCheck = { ...balance };
  return { steps: [], ...finishLogging('') };
}

async function respond(text, attachments, exact) {
  const said = text.trim().toLowerCase();
  const messages = smsChunks(text);
  if (attachments.length || messages.length) return reply(() => readInputs(attachments, messages));
  $$('[data-ask] .chip', thread).forEach((chip) => (chip.disabled = true));

  let fixRepeat = REPEAT_WORDS.test(said);
  if (fixRepeat && state.queue.length && findRepeats().length) {
    await reply(() => replyFix({ kind: 'twice', q: said }));
    fixRepeat = false;
  }
  const answered = answerNumber(said) || answerSpend(said);
  if (answered) return reply(() => answered);
  const offer = $$('.msg', thread).at(-2)?.querySelector('[data-act="approve"]:not(:disabled)');
  if (offer && SAYS_YES.test(said)) {
    offer.click();
    return reply(() => ({ steps: [], html: '<p>Done. You can change it any time.</p>' }));
  }
  if (SMALL_TALK.test(said)) return reply(() => replySmallTalk(said));

  if (!exact) noticeStyle(text);
  let bubble = addAssistantMessage();
  $('.mark', bubble).classList.add('busy');
  const chat = state.status.quick ? askModel('quick') : null;
  const { spends, actions } = await interpret(text, { chat, history: recentTurns(), exact, fixRepeat });

  const answer = async (build) => {
    await reply(build, bubble);
    bubble = undefined;
  };
  if (!spends.length && !actions.length) return answer((onStep) => replyAsk(text, onStep));

  const balance = actions.find((a) => a.type === 'balance');
  if (spends.length) await answer(() => replySpends(spends, 'chat', balance?.data));
  const waiting = state.queue.some((i) => missingField(i) === 'amt');
  for (const action of actions) {
    if (action === balance && spends.length) continue;
    if (action === balance && waiting) await answer(() => holdBalance(balance.data));
    else await answer((onStep) => REPLIES[action.type](action.data, onStep));
  }
}

// quick logs share one chat a day, and anything else starts its own
async function startChat(text, attachments) {
  const said = text.toLowerCase();
  const isLog =
    !attachments.length && !intent(said) && !parseBalance(said) && !goalCommand(said) && parseSpends(said);
  const id = isLog ? `log-${isoDate(state.today)}` : `c${Date.now()}`;
  if (isLog && state.chats.some((c) => c.id === id)) return openChat(id);
  const title = isLog ? `Spends, ${shortDate(state.today)}` : (text || attachments[0].name).slice(0, 60);
  state.chats.unshift({ id, title, at: new Date(), html: '' });
  state.currentChat = id;
  renderHistory();
}

export async function send(text = input.value, exact = false) {
  text = text.trim();
  const attachments = state.attachments;
  if (!text && !attachments.length) return;
  tick();
  if (state.view !== 'chat') showView('chat');
  if (!state.currentChat) await startChat(text, attachments);
  addUserMessage(text, attachments);
  input.value = '';
  state.attachments = [];
  renderAttachments();
  autosize();
  await respond(text, attachments, exact);
}
