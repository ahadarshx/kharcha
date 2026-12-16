import { accountsIn } from '../language/accounts.js';
import { amountsIn } from '../language/amounts.js';
import { findItem, findPrice } from '../language/commands.js';
import { CLAUSE, dateless, markedIn, takeDates } from '../language/dates.js';
import { wordsIn } from '../language/spends.js';
import { api } from '../lib/api.js';
import { CATEGORIES, state } from '../state.js';

const INSTRUCTIONS = `Rewrite the user's message into simple commands, one per item, using ONLY these forms:
<amount> <what> from <account> <date>   (a spend; copy the date exactly as they wrote it, such as yesterday or 12/12/26; leave out any part they didn't say, and leave out clock times. End every spend with # and the category that fits best)
got <amount> <what> in <account>   (money coming in: salary, refund, someone paying back)
moved <amount> from <account> to <account>   (between their own accounts; ATM withdrawals go to cash)
<account> balance is <amount>
show balances
delete <what> | change <what> to <new amount, category, account or date>   (fixing something already saved)
how much on <thing> <period>   (period: today, yesterday, this week, this month, last month, a month name, or ever)
when did i last buy <thing>
how's this month going
where can i cut back
can i afford <thing> for <amount>   (they want to buy something; leave out "for ..." without a price)
plan my budget
my salary is <amount> | my rent and bills are <amount>   (monthly figures they tell you, not money arriving now)
file <shop> as <category> | limit <category> to <amount> a month | add a category called <name> | rename <category> to <name>
save <amount> a month   (their monthly savings target)
goal <name> <amount> by <month year>   (a new savings goal; leave out "by ..." without a date)
put <amount> in <goal name>
wishlist <thing> <amount>
ask: <question>   (anything else: advice, why-questions, small talk)
Rules: copy amounts exactly as written (500, 1.2k, 8k). Never invent an amount, account or shop. Only use the new message: never repeat something from earlier. #food is only for things you eat or drink; cosmetics, clothes and gadgets are #shopping. Leave out the account, the date or what it was for if they didn't say it. Keep <what> to 1-3 words.`;

const EXAMPLES = [
  ['450 zomato and 120 for an auto', ['450 zomato #food', '120 auto #transport']],
  [
    'had lunch for 220 on my kotak card, then 40 cash for chai',
    ['220 lunch from kotak #food', '40 chai from cash #food'],
  ],
  [
    'bought a kurta for 780.50 today around 11am, flipkart sent a refund yesterday. also 149 for youtube premium yesterday. bob balance is 3120.40 now, does it match?',
    [
      '780.50 kurta today #shopping',
      'got refund from flipkart yesterday',
      '149 youtube premium yesterday #subscriptions',
      'bob balance is 3120.40',
    ],
  ],
  ['the auto was 60 not 80', ['change auto to 60']],
  ['15 spent on 12/12/26', ['15 on 12/12/26']],
  ['spent 300 yesterday', ['300 yesterday']],
  ['salary came, 45k in bob', ['got 45k salary in bob']],
  [
    'kotak has 6900 now. also took 2000 out of the bob atm',
    ['kotak balance is 6900', 'moved 2000 from bob to cash'],
  ],
  ['how much have i blown on swiggy in november?', ['how much on swiggy in nov']],
  ['should i get airpods? they are 24k', ['can i afford airpods for 24k']],
  [
    'i want to save 10k every month and need 30k for goa by march',
    ['save 10k a month', 'goal goa trip 30k by march'],
  ],
  ['blinkit is groceries from now on', ['file blinkit as groceries']],
  ['thinking about a new macbook, is that a bad idea?', ['can i afford macbook']],
  [
    'i take home 45k and pay 10k in rent, help me budget',
    ['my salary is 45k', 'my rent and bills are 10k', 'plan my budget'],
  ],
  ['why am i always broke by the 20th', ['ask: why am i always broke by the 20th']],
];

const COMMANDS_SCHEMA = {
  type: 'object',
  properties: { commands: { type: 'array', items: { type: 'string' } } },
  required: ['commands'],
};

const buildPrompt = () => [
  {
    role: 'system',
    content: `${INSTRUCTIONS}\nTheir accounts: ${state.accounts.map((a) => a.id).join(', ') || 'none yet'}. Categories: ${Object.keys(CATEGORIES).join(', ')}. Today is ${state.now.toDateString()}.`,
  },
  ...EXAMPLES.flatMap(([u, c]) => [
    { role: 'user', content: u },
    { role: 'assistant', content: JSON.stringify({ commands: c }) },
  ]),
];

export function warmUpModel() {
  if (!state.status.quick || Date.now() - state.wokeAt < 25 * 6e4) return;
  state.wokeAt = Date.now();
  api('/api/ai', {
    model: 'quick',
    format: COMMANDS_SCHEMA,
    messages: [...buildPrompt(), { role: 'user', content: '10 chai' }],
  }).catch(() => (state.wokeAt = 0));
}

export async function extractCommands(text, { chat, history = [] }) {
  const earlier = history.map((t) => `${t.role === 'user' ? 'User' : 'Kharcha'}: ${t.content}`).join('\n');
  const content = earlier ? `Earlier:\n${earlier}\n\nNew message: ${text}` : text;
  try {
    const answer = await chat([...buildPrompt(), { role: 'user', content }], COMMANDS_SCHEMA);
    const commands = JSON.parse(answer)
      .commands.map((c) => String(c).trim())
      .filter(Boolean);
    const trusted = commands.filter((c) => onlyUsesWhatWasSaid(c.toLowerCase(), text.toLowerCase()));
    // one question can come back many times over, but two equal spends can be real
    const unique = trusted.filter((c, i) => /^\d/.test(c) || trusted.indexOf(c) === i);
    return unique.length ? unique : null;
  } catch (e) {
    console.warn('model', e.message);
    return null;
  }
}

// the model can't make up money or things to buy: both must be in the message
function onlyUsesWhatWasSaid(command, said) {
  const amounts = amountsIn(dateless(said));
  if (!command.startsWith('ask:') && !amountsIn(dateless(command)).every((n) => amounts.includes(n)))
    return false;
  if (!command.startsWith('can i afford ')) return true;
  return wordsIn(findItem(command, findPrice(command))).some((w) => said.includes(w));
}

// each amount in the message belongs to one spend, and the account and day come from the words around it
export function groundSpends(items, text) {
  const { s: t, dates, times } = takeDates(text.toLowerCase()),
    accs = accountsIn(t),
    days = new Set(dates.map((d) => +d.day));
  let on = null;
  const parts = t
      .split(CLAUSE)
      .filter(Boolean)
      .map((p) => ({ p, on: (on = markedIn(p, dates, 0xe000) || on), time: markedIn(p, times, 0xe100) })),
    said = parts.flatMap((x) => amountsIn(x.p).map((v) => ({ v, ...x })));
  return items.filter((i) => {
    const n = i.amt ? said.findIndex((x) => x.v === i.amt) : -1;
    if (i.amt && n < 0) return false;
    const from = i.amt
      ? said.splice(n, 1)[0]
      : parts.find((x) => wordsIn(i.merchant).some((w) => x.p.includes(w)));
    if (
      i.merchant &&
      i.merchant !== 'Money in' &&
      !i.merchant
        .toLowerCase()
        .split(' ')
        .some((w) => w.length > 1 && t.includes(w.slice(0, 4)))
    )
      Object.assign(i, {
        merchant: i.dir === 'in' ? 'Money in' : '',
        cat: i.dir === 'in' ? 'Income' : 'Other',
      });
    const here = accountsIn(from?.p || ''),
      many = [...(from?.p || '')].filter((c) => dates[c.charCodeAt(0) - 0xe000]).length > 1;
    i.acc =
      (here.length === 1 ? here[0] : null) ||
      (accs.includes(i.acc) ? i.acc : null) ||
      (accs.length === 1 ? accs[0] : null);
    const d = (!many && from?.on) || (i.day && days.has(+i.day) ? i : dates.length === 1 ? dates[0] : null);
    return Object.assign(i, {
      day: d?.day || null,
      badDay: d && !d.day ? d.raw || d.badDay || '' : '',
      time: from?.time || null,
    });
  });
}
