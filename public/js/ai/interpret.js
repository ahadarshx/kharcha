import { readAmount } from '../language/amounts.js';
import { classify } from '../language/classify.js';
import { REPEAT_WORDS, fixCommand } from '../language/commands.js';
import { CLAUSE, dateless } from '../language/dates.js';
import { ADVICE_WORDS, intent } from '../language/questions.js';
import { plainSpend } from '../language/spends.js';
import { extractCommands, groundSpends } from './extract.js';

const SAYS_DELETE = /\b(?:delete|remove|undo|wrong|mistake|didn'?t|never|not|twice)\b|duplicat/;
const ASKS_WHY = /^(?:should|why)\b/;

// anything already this simple skips the model
function isPlain(said, asked, exact) {
  return (
    (exact && classify(said)) ||
    ['afford', 'plan', 'balances'].includes(asked) ||
    (asked === 'cut' && !ASKS_WHY.test(said)) ||
    plainSpend(said) ||
    (!readAmount(dateless(said)) && fixCommand(said))
  );
}

const wantsAdvice = (said, asked) =>
  ADVICE_WORDS.test(said) && !['howmuch', 'when'].includes(asked) && (asked !== 'cut' || ASKS_WHY.test(said));

// without a model, split a long message at commas and "and"
function splitByHand(said) {
  const parts = said
    .split(CLAUSE)
    .filter(Boolean)
    .map((line) => ({ line, found: classify(line) }))
    .filter(({ found }) => ['spends', 'balance'].includes(found?.type));
  const mixed = parts.some(({ found }) => found.type === 'balance' || found.data.some((i) => !i.amt));
  return parts.length > 1 && mixed ? parts.map((p) => p.line) : null;
}

// turns a message into { spends, actions }. chat is null when no model is running
export async function interpret(text, { chat, history = [], exact = false, fixRepeat = false } = {}) {
  const said = text.trim().toLowerCase();
  const asked = intent(said);
  const plain = isPlain(said, asked, exact);
  if (!plain && chat && wantsAdvice(said, asked))
    return { spends: [], actions: [{ type: 'ask', data: text }] };

  const commands = plain
    ? null
    : (chat && (await extractCommands(text, { chat, history }))) || splitByHand(said);
  const found = (commands || [said]).map((line) => ({ line, ...classify(line) })).filter((c) => c.type);
  const items = found.filter((c) => c.type === 'spends').flatMap((c) => c.data);
  const spends = commands ? groundSpends(items, text) : items;

  let actions = found.filter((c) => {
    const inventedDelete = commands && /^(?:delete|remove)\b/i.test(c.line) && !SAYS_DELETE.test(said);
    return c.type !== 'spends' && !inventedDelete;
  });
  if (fixRepeat && REPEAT_WORDS.test(said) && !actions.some((c) => c.type === 'fix'))
    actions.push({ type: 'fix', data: { kind: 'twice', q: said } });
  if (spends.length || actions.some((c) => c.type !== 'ask'))
    actions = actions.filter((c) => c.type !== 'ask');
  // corrections go first, so a balance is compared with the right entries
  actions.sort((a, b) => (b.type === 'fix') - (a.type === 'fix'));
  return { spends, actions };
}
