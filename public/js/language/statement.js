function splitTable(text) {
  const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const firstLines = lines.split('\n').slice(0, 30).join('\n');
  const delim =
    (firstLines.match(/\t/g)?.length ?? 0) > (firstLines.match(/,/g)?.length ?? 0) / 2
      ? '\t'
      : firstLines.includes(';') && !firstLines.includes(',')
        ? ';'
        : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < lines.length; i++) {
    const c = lines[i];
    if (quoted) {
      if (c === '"' && lines[i + 1] === '"') ((cell += '"'), i++);
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ''));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function parseDate(s) {
  const t = s.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?$/i, '');
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2}|\d{4})$/);
  if (m) return ymd(year(m[3]), +m[2], +m[1]);
  m = t.match(/^(\d{1,2})[/\-. ]([a-z]{3})[a-z]*[/\-. ,]+(\d{2}|\d{4})$/i);
  if (m && MONTHS.includes(m[2].toLowerCase()))
    return ymd(year(m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  return null;
}
const year = (y) => (y.length === 2 ? 2000 + +y : +y);
function ymd(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseAmount(s) {
  const t = s.replace(/[₹,\s]|rs\.?|inr/gi, '').replace(/(dr|cr)\.?$/i, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Math.abs(parseFloat(t)) * 100);
}

function findColumns(header) {
  const h = header.map((x) =>
    x
      .toLowerCase()
      .replace(/[^a-z/ ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  const find = (...res) => {
    for (const re of res) {
      const i = h.findIndex((x) => re.test(x));
      if (i >= 0) return i;
    }
    return -1;
  };
  const c = {
    date: find(/^(txn|tran|transaction) ?date/, /^date$/, /posting date/, /date/),
    narration: find(/narration/, /description/, /particulars/, /remarks/, /details/),
    debit: find(/withdrawal/, /^debit/, /^dr( amount)?$/, /paid out/),
    credit: find(/deposit/, /^credit/, /^cr( amount)?$/, /paid in/),
    amount: find(/^amount/, /^txn amount/, /^transaction amount/),
    type: find(/dr ?\/ ?cr/, /cr ?\/ ?dr/, /^type$/, /debit ?\/ ?credit/),
    balance: find(/balance/),
    ref: find(/ref/, /chq/, /cheque/, /utr/),
  };
  if (c.date < 0 || c.narration < 0) return null;
  if (c.debit < 0 && c.credit < 0 && c.amount < 0) return null;
  return c;
}

function payeeFrom(narration) {
  const vpa = narration.match(/[\w.\-]+@[a-z]+/i)?.[0];
  const parts = narration.split(/[/|]/).map((x) => x.trim());
  if (parts.length > 1 && /^(upi|imps|neft|rtgs|mb|ib)/i.test(parts[0])) {
    const name = parts
      .slice(1)
      .find(
        (x) =>
          /[a-z]{3}/i.test(x) &&
          !/^(dr|cr|upi|payment|p2a|p2m|ref)$/i.test(x) &&
          !x.includes('@') &&
          !/^[a-z]{4}0[a-z0-9]{6}$/i.test(x) &&
          !/\bbank\b/i.test(x),
      );
    if (name) return name.replace(/\s+/g, ' ');
  }
  return vpa;
}

export function parseStatement(text) {
  const table = splitTable(text);
  let at = -1;
  let cols = null;
  for (let i = 0; i < Math.min(table.length, 60) && !cols; i++) {
    cols = findColumns(table[i]);
    if (cols) at = i;
  }
  if (!cols) return null;
  const rows = [];
  let skipped = 0;
  for (const r of table.slice(at + 1)) {
    const date = parseDate(r[cols.date] ?? '');
    let amount = null;
    let dir = null;
    const debit = cols.debit >= 0 ? parseAmount(r[cols.debit] ?? '') : null;
    const credit = cols.credit >= 0 ? parseAmount(r[cols.credit] ?? '') : null;
    if (debit) ((amount = debit), (dir = 'out'));
    else if (credit) ((amount = credit), (dir = 'in'));
    else if (cols.amount >= 0) {
      const raw = r[cols.amount] ?? '';
      amount = parseAmount(raw);
      const type = `${cols.type >= 0 ? r[cols.type] : ''} ${raw}`.toLowerCase();
      dir = /\bcr\b|credit|cr\.?$/.test(type)
        ? 'in'
        : /\bdr\b|debit|dr\.?$|^-/.test(type) || raw.trim().startsWith('-')
          ? 'out'
          : null;
    }
    if (!date || !amount || !dir) {
      const what = r.join(' ');
      if ((date || amount) && !/opening|closing|total|b\/f|brought forward|carried forward/i.test(what))
        skipped++;
      continue;
    }
    const narration = (r[cols.narration] ?? '').replace(/\s+/g, ' ').trim();
    const ref =
      (cols.ref >= 0 && /\d{6,}/.test(r[cols.ref] ?? '') ? r[cols.ref].match(/\d{6,}/)[0] : undefined) ??
      narration.match(/\b\d{12}\b/)?.[0];
    const balance = cols.balance >= 0 ? (parseAmount(r[cols.balance] ?? '') ?? undefined) : undefined;
    rows.push({ date, amount, dir, narration, ref, balance, payee: payeeFrom(narration) });
  }
  if (!rows.length) return null;
  const dates = rows.map((r) => r.date).sort();
  return { rows, from: dates[0], to: dates[dates.length - 1], skipped, columns: table[at] };
}
