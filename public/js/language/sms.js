const AMT = String.raw`(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)`;

const NOT_A_TXN =
  /\b(otp|one[\s-]?time password|verification code|will be debited|to be debited|is due|due (?:on|date|by)|min(?:imum)? amount due|has requested|requested (?:money|payment|rs)|collect request|payment request|mandate|autopay (?:set ?up|registered|created)|failed|declined|unsuccessful|could not be processed|offer|cashback up to|win|loan of|pre-?approved|emi of rs.*available)\b/i;

function paise(s) {
  return Math.round(parseFloat(s.replace(/,/g, '')) * 100);
}

function tidyName(s) {
  const t = s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:]+$/, '');
  if (t.includes('@')) return t.toLowerCase();

  return t === t.toUpperCase() ? t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : t;
}

function bankOf(text) {
  if (/kotak/i.test(text)) return 'kotak';
  if (/\bbob\b|bank of baroda|\bbaroda\b/i.test(text)) return 'bob';
  return null;
}

function direction(text) {
  const near = text.match(new RegExp(AMT + String.raw`\s*(dr|cr|debited|credited)\b`, 'i'));
  if (near) return /^(dr|debited)$/i.test(near[2]) ? 'out' : 'in';

  if (/\b(debited|dr\.?\s+from|sent|spent|paid|withdrawn|purchase|transferred to)\b/i.test(text))
    return 'out';
  if (/\b(credited|received|deposited|refund(?:ed)?|cr\.?\s+to\s+(?:your\s+)?a\/?c)\b/i.test(text))
    return 'in';
  return null;
}

function account(text) {
  const m =
    text.match(/\b(?:a\/?c|acct|account)\b(?:\s*no\.?)?[^0-9\n]{0,14}?(\d{3,6})\b/i) ??
    text.match(/\b[x*]{1,}[.…\s]*(\d{3,6})\b/i);
  return m ? m[1].slice(-4) : undefined;
}

function payee(text, dir) {
  const vpa = String.raw`([\w.\-]+@[a-z][\w\-]*)`;
  const patterns =
    dir === 'out'
      ? [
          new RegExp(String.raw`\bcr\.?\s+to\s+` + vpa, 'i'),
          /\bto\s+(?:vpa\s+)?(.+?)\s+on\s+\d/i,
          /\bat\s+(.+?)\s+(?:on\s+\d|via|using|\.|ref|avl)/i,
          /\b(?:to|towards)\s+(.+?)(?:\.|\s+ref|\s+upi|\s+avl|$)/i,
          new RegExp(vpa, 'i'),
        ]
      : [
          /\bfrom\s+(?:vpa\s+)?(.+?)\s+on\s+\d/i,
          new RegExp(String.raw`\bfrom\s+` + vpa, 'i'),
          /\bby\s+(.+?)(?:\.|\s+ref|\s+avl|$)/i,
        ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const name = tidyName(m[1]);

    if (
      !name ||
      name.length > 60 ||
      /^(your\s+)?(a\/?c|account|kotak|bob|bank)\b/i.test(name) ||
      /^[x*]+\d+$/i.test(name)
    )
      continue;
    return name;
  }
  return undefined;
}

function reference(text) {
  const m =
    text.match(/\b(?:upi\s*)?ref(?:erence)?(?:\s*(?:no|number|id))?\.?\s*[:#\-]?\s*(\d{6,})/i) ??
    text.match(/\b(?:upi|txn|transaction)(?:\s*(?:id|no))?[:\s#]+(\d{9,})/i) ??
    text.match(/\brrn[:\s#]*(\d{6,})/i);
  return m?.[1];
}

function balance(text) {
  const m = text.match(
    /\b(?:avl\.?\s*bal(?:ance)?|avlbal|available\s+bal(?:ance)?|a\/?c\s+bal(?:ance)?|bal)\s*(?:is)?\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  );
  return m ? paise(m[1]) : undefined;
}

const pad = (n) => String(n).padStart(2, '0');

function stamp(text) {
  const m = text.match(/\b(20\d\d)[:\-\/](\d{1,2})[:\-\/](\d{1,2})[\sT,]+(\d{1,2}):(\d{2})/);
  if (!m) return undefined;
  const [, y, mo, d, h, mi] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +h > 23 || +mi > 59) return undefined;
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${mi}`;
}

export function parseSms(raw) {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text || NOT_A_TXN.test(text)) return null;
  const amt = text.match(new RegExp(AMT, 'i'));
  if (!amt) return null;
  const amount = paise(amt[1]);
  const dir = direction(text);
  if (!dir || !(amount > 0)) return null;
  return {
    bank: bankOf(text),
    amount,
    dir,
    last4: account(text),
    payee: payee(text, dir),
    ref: reference(text),
    balance: balance(text),
    at: stamp(text),
  };
}

export function upiName(vpa) {
  const local = vpa.split('@')[0] ?? '';
  const words = local
    .replace(/[0-9]+/g, ' ')
    .split(/[._\-\s]+/)
    .filter((w) => w.length > 1);
  if (!words.length || words.join('').length < 3) return null;
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
