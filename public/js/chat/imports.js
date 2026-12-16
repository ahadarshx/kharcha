import { warmUpModel } from '../ai/extract.js';
import { replySpends } from './logging.js';
import { categoryFor } from '../finance/categories.js';
import { alreadySaved } from '../finance/ledger.js';
import { accountsIn } from '../language/accounts.js';
import { parseSms, upiName } from '../language/sms.js';
import { parseStatement } from '../language/statement.js';
import { api } from '../lib/api.js';
import { titleCase } from '../lib/format.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { accountById, state } from '../state.js';

export function smsChunks(text) {
  if (!/not you|avl\.?\s?bal|\ba\/c\b|debited|credited|\bdr\.|\bcr\./i.test(text)) return [];
  let parts = text.split(/\n\s*\n/);
  if (parts.length === 1) parts = text.split('\n');
  return parts.map((x) => x.trim()).filter((x) => /(?:rs\.?|inr|₹)\s*\d/i.test(x));
}

const payeeName = (payee) =>
  !payee
    ? ''
    : payee.includes('@')
      ? (/^[\dx*]+$/i.test(payee.split('@')[0]) ? '' : upiName(payee)) || 'UPI payment'
      : payee === payee.toUpperCase()
        ? titleCase(payee.toLowerCase())
        : payee;

function smsItem(p, raw) {
  const merchant = payeeName(p.payee) || (p.dir === 'in' ? 'Money in' : 'Payment');
  return {
    amt: p.amount / 100,
    dir: p.dir,
    merchant,
    cat: categoryFor(`${merchant} ${p.payee || ''}`, p.dir),
    acc: p.bank ? accountsIn(p.bank)[0] || null : null,
    at: p.at ? new Date(p.at) : new Date(state.now),
    ref: p.ref,
    raw,
    note: p.payee && p.payee !== merchant ? p.payee : '',
    balance: p.balance != null ? p.balance / 100 : null,
  };
}

async function statementItems(file) {
  if (!/\.(csv|txt)$/i.test(file.name))
    return {
      note: `I can read statements as CSV. Download one from net banking (it's usually under “Download as CSV/Excel”), then attach it.`,
    };
  const text = await file.text(),
    st = parseStatement(text);
  if (!st) return { note: `I couldn't find a table of transactions in ${escapeHtml(file.name)}.` };
  const acc0 =
    accountsIn(file.name.toLowerCase())[0] || accountsIn(text.slice(0, 2000).toLowerCase())[0] || null;
  const items = st.rows.map((r) => {
    const merchant =
      payeeName(r.payee) ||
      titleCase(r.narration.split(/[/|-]/).find((x) => /[a-z]{3}/i.test(x)) || 'Bank entry').slice(0, 40);
    return {
      amt: r.amount / 100,
      dir: r.dir,
      merchant,
      cat: categoryFor(`${merchant} ${r.narration}`, r.dir),
      acc: acc0,
      at: new Date(r.date + 'T12:00'),
      ref: r.ref,
      note: r.narration.slice(0, 80),
    };
  });
  const last = st.rows.at(-1);
  return {
    items,
    steps: [`Read ${st.rows.length} rows`],
    closing: last.balance != null && {
      acc: acc0,
      bal: last.balance / 100,
      at: new Date(last.date + 'T23:59'),
    },
  };
}

const SCREENSHOT_PROMPT = `This is a screenshot from a payment app, a bank SMS or a receipt. List each completed payment you can read: the amount in rupees, who it was paid to or received from, whether it was paid or received, the bank if shown, and the date as YYYY-MM-DD if shown. Return an empty list if there is no completed payment. Don't guess anything you can't read.`;

const SCREENSHOT_SCHEMA = {
  type: 'object',
  properties: {
    payments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          amount: { type: 'number' },
          to: { type: 'string' },
          direction: { type: 'string', enum: ['paid', 'received'] },
          bank: { type: 'string' },
          date: { type: 'string' },
        },
        required: ['amount', 'to', 'direction'],
      },
    },
  },
  required: ['payments'],
};

async function screenshotItems(file) {
  if (!state.status.vision)
    return { note: `Reading screenshots needs the vision model, and it isn't installed yet.` };
  const b64 = await new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.readAsDataURL(file);
  });
  const pays =
    JSON.parse(
      (
        await api('/api/ai', {
          model: 'vision',
          messages: [{ role: 'user', content: SCREENSHOT_PROMPT, images: [b64] }],
          format: SCREENSHOT_SCHEMA,
        })
      ).content,
    ).payments || [];
  const items = pays
    .filter((x) => x.amount > 0 && x.amount < 1e7)
    .map((x) => {
      const dir = x.direction === 'received' ? 'in' : 'out',
        when = /^\d{4}-\d\d-\d\d$/.test(x.date || '') && new Date(x.date + 'T12:00');
      const merchant = titleCase(payeeName(x.to) || 'Payment').slice(0, 40);
      return {
        amt: Math.round(x.amount * 100) / 100,
        dir,
        merchant,
        cat: categoryFor(merchant, dir),
        acc: accountsIn(String(x.bank || '').toLowerCase())[0] || null,
        at: when && when <= state.now ? when : new Date(state.now),
      };
    });
  return {
    items,
    steps: ['Read the screenshot'],
    note: items.length ? '' : `I couldn't see a completed payment in that screenshot.`,
  };
}

export async function readInputs(atts, sms) {
  const items = [],
    steps = [],
    notes = [];
  let closing = null,
    skipped = 0;
  if (sms.length) {
    const got = sms.map((raw) => [parseSms(raw), raw]);
    got.forEach(([p, raw]) =>
      p
        ? items.push({ ...smsItem(p, raw), src: 'sms' })
        : notes.push(`One message didn't look like a finished payment, so I left it out.`),
    );
    steps.push(`Read ${sms.length} SMS`);
  }
  for (const a of atts) {
    const r = a.kind === 'stmt' ? await statementItems(a.file) : await screenshotItems(a.file);
    r.items?.forEach((i) => items.push({ ...i, src: a.kind === 'stmt' ? 'statement' : 'screenshot' }));
    if (a.kind !== 'stmt')
      setTimeout(() => {
        state.wokeAt = 0;
        warmUpModel();
      }, 1000);
    steps.push(...(r.steps || []));
    if (r.note) notes.push(r.note);
    if (r.closing) closing = r.closing;
  }
  const fresh = items.filter((i) => !alreadySaved(i) || (skipped++, false)).sort((a, b) => a.at - b.at);
  if (skipped) steps.push(`Skipped ${skipped} already saved`);
  if (!fresh.length)
    return { steps, html: `<p>${notes.join(' ') || 'Nothing new there. I already have all of it.'}</p>` };
  const r = replySpends(fresh, fresh[0].src);

  if (
    closing?.acc &&
    fresh.every((i) => i.acc) &&
    (!accountById(closing.acc).when || closing.at >= new Date(accountById(closing.acc).when))
  )
    Object.assign(accountById(closing.acc), { bal: closing.bal, how: 'Statement', when: closing.at });
  return {
    ...r,
    steps: [...steps, ...r.steps],
    html:
      r.html +
      notes.map((n) => `<p>${n}</p>`).join('') +
      (fresh.some((i) => i.src === 'screenshot')
        ? html`<p>Worth it?</p>
            <div class="chips">
              <button class="chip" data-worth="yes">${icon('i-yes')}Yes</button
              ><button class="chip" data-worth="no">${icon('i-no')}Not really</button>
            </div>`
        : ''),
  };
}
