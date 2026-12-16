import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { amountsIn, readAmount } from '../../public/js/language/amounts.js';
import { classify } from '../../public/js/language/classify.js';
import { readDeadline, takeDates } from '../../public/js/language/dates.js';
import { parseSms, upiName } from '../../public/js/language/sms.js';
import { missingField } from '../../public/js/language/spends.js';
import { parseStatement } from '../../public/js/language/statement.js';
import { isoDate } from '../../public/js/lib/format.js';
import { reset } from './setup.js';

beforeEach(() => reset());

test('reads indian amounts', () => {
  assert.equal(readAmount('₹1,20,000').v, 120000);
  assert.equal(readAmount('1.2 lakh').v, 120000);
  assert.equal(readAmount('42k').v, 42000);
  assert.deepEqual(amountsIn('249.50 and rs. 99'), [249.5, 99]);
  assert.equal(readAmount('no money here'), null);
});

test('reads dates the way people write them', () => {
  const when = (text) => {
    const { dates } = takeDates(text);
    return dates[0]?.day && isoDate(dates[0].day);
  };
  assert.equal(when('chai yesterday'), '2026-11-19');
  assert.equal(when('chai kal'), '2026-11-19');
  assert.equal(when('rent 3 days ago'), '2026-11-17');
  assert.equal(when('shoes on 12/11/26'), '2026-11-12');
  assert.equal(when('shoes on 9 nov'), '2026-11-09');
  assert.equal(when('gift on 25 dec'), '2025-12-25', 'a date still to come means last year');
  assert.equal(when('chai on 31/02/26'), null, 'a day that does not exist');
  assert.equal(isoDate(readDeadline('by march')), '2027-03-28');
});

test('reads a spend and knows what is missing', () => {
  const [item] = classify('220 biryani from hdfc yesterday').data;
  assert.deepEqual([item.amt, item.merchant, item.cat, item.acc], [220, 'Biryani', 'Food', 'HDFC']);
  assert.equal(missingField(item), null);
  assert.equal(missingField(classify('15 spent yesterday').data[0]), 'what');
  assert.equal(missingField(classify('90 momos').data[0]), 'acc');
  assert.equal(missingField(classify('bought shoes yesterday').data[0]), 'amt');
});

test('tells commands apart', () => {
  const type = (text) => classify(text)?.type;
  assert.equal(type('hdfc balance is 17,250'), 'balance');
  assert.equal(type('moved 500 from hdfc to cash'), 'move');
  assert.equal(type('delete netflix'), 'fix');
  assert.equal(type('help me make a budget'), 'plan');
  assert.equal(type('haircut 150 cash'), 'spends');
  assert.equal(type('how much on food this month'), 'howmuch');
});

test('reads bank messages and ignores the rest', () => {
  const sms = parseSms(
    'Sent Rs.212.00 from Kotak Bank AC X0000 to Sample Store on 12-12-26.UPI Ref 000011112222.',
  );
  assert.deepEqual(
    [sms.bank, sms.amount, sms.dir, sms.last4, sms.payee, sms.ref],
    ['kotak', 21200, 'out', '0000', 'Sample Store', '000011112222'],
  );
  assert.equal(parseSms('Rs.500 credited to A/c XX0000 from test@upi').dir, 'in');
  assert.equal(parseSms('123456 is your OTP for Rs.500'), null);
  assert.equal(parseSms('Rs.999 will be debited tomorrow for your mandate'), null);
  assert.equal(upiName('sample.store@upi'), 'Sample Store');
});

test('reads a bank statement', () => {
  const csv = [
    'Account statement',
    'Date,Narration,Withdrawal,Deposit,Balance',
    '01/11/2026,"UPI/Sample, Store/000011112222",212.00,,9788.00',
    '02/11/2026,Salary,,"42,000.00","51,788.00"',
    '03/11/2026,Closing balance,,,"51,788.00"',
  ].join('\n');
  const { rows, from, to, skipped } = parseStatement(csv);
  assert.deepEqual(
    rows.map((r) => [r.date, r.amount, r.dir]),
    [
      ['2026-11-01', 21200, 'out'],
      ['2026-11-02', 4200000, 'in'],
    ],
  );
  assert.deepEqual([from, to, skipped], ['2026-11-01', '2026-11-02', 0]);
  assert.equal(parseStatement('just,some\nother,file'), null);
});
