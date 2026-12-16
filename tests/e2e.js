// drives the whole app in a real browser, against a throwaway database and a scripted model
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firefox } from 'playwright';

const PORT = 4799;
const APP = `http://localhost:${PORT}`;
const DAY = 864e5;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const isoDay = (n) => daysAgo(n).toLocaleDateString('en-CA');
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// plays back model replies in order, so the agent's behaviour is tested without a gpu
const script = [];
const modelCalls = [];
const fakeOllama = createServer(async (request, response) => {
  let body = '';
  for await (const part of request) body += part;
  if (request.url === '/api/tags')
    return response.end(JSON.stringify({ models: [{ name: 'qwen3:4b' }, { name: 'qwen3:8b' }] }));
  const { messages } = JSON.parse(body);
  const isWarmUp = messages.at(-1).content === '10 chai';
  if (!isWarmUp) modelCalls.push(messages);
  const content = isWarmUp ? '{"commands":[]}' : script.shift();
  response.end(JSON.stringify({ message: { content: JSON.stringify(content) } }));
}).listen(0, '127.0.0.1');
await new Promise((done) => fakeOllama.once('listening', done));

const data = await mkdtemp(join(tmpdir(), 'kharcha-test-'));
const server = spawn(process.execPath, [join(import.meta.dirname, '../server/index.js')], {
  env: {
    ...process.env,
    KHARCHA_PORT: PORT,
    KHARCHA_DATA: data,
    OLLAMA_URL: `http://127.0.0.1:${fakeOllama.address().port}`,
    NODE_NO_WARNINGS: 1,
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((done) => server.stdout.once('data', done));

const accounts = { BOB: 650, Kotak: 7000, Cash: 900 };
await fetch(`${APP}/api/save`, {
  method: 'POST',
  body: JSON.stringify({
    meta: {
      v: 1,
      onboarded: true,
      me: 'Test',
      accts: Object.entries(accounts).map(([id, bal]) => ({ id, bal, how: 'You told me', when: daysAgo(2) })),
    },
  }),
});

const browser = await firefox.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

async function open({ ai }) {
  await page.unroute('**/api/status');
  if (!ai) await page.route('**/api/status', (route) => route.fulfill({ json: { voice: true, models: {} } }));
  await page.goto(APP);
  await pause(900);
  // the same modules the app uses, so checks can read its state
  await page.evaluate(async () => {
    const files = ['state', 'finance/engine', 'finance/ledger', 'finance/planning', 'lib/time'];
    window.k = Object.assign({}, ...(await Promise.all(files.map((f) => import(`/js/${f}.js`)))));
  });
}

const last = () => page.locator('.msg').last();
async function settled() {
  await page.waitForFunction(() => !document.querySelector('.mark.busy'));
  await pause(650);
  return (await last().innerText()).replace(/\s+/g, ' ').trim();
}
async function say(text) {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
  return settled();
}
async function tap(label) {
  await last().locator('.chip', { hasText: label }).first().click();
  return settled();
}
const newChat = () => page.click('[data-act="newchat"]');
const balance = (id) => page.evaluate((x) => k.accountById(x).bal, id);
const entryCount = () => page.evaluate(() => k.state.entries.length);
const latest = () =>
  page.evaluate(() => {
    const t = k.state.entries.at(-1);
    return { ...t, day: t.at.toLocaleDateString('en-CA') };
  });
const setKotak = (bal) =>
  page.evaluate((b) => Object.assign(k.accountById('Kotak'), { bal: b, when: k.daysAgo(2) }), bal);

const tests = {
  async 'asks for whatever a spend is missing'() {
    assert.match(await say('15 spent yesterday'), /What was the ₹15 for/);
    assert.match(await tap('Food'), /Which account paid/);
    await tap('Kotak');
    let t = await latest();
    assert.deepEqual([t.amt, t.cat, t.acc, t.day], [15, 'Food', 'Kotak', isoDay(1)]);
    assert.equal(await balance('Kotak'), 6985);

    assert.match(await say('bought shoes 3 days ago'), /How much did you pay for the shoes/);
    await say('1200');
    await say('bob');
    t = await latest();
    assert.deepEqual([t.amt, t.cat, t.day], [1200, 'Shopping', isoDay(3)]);
    assert.equal(await balance('BOB'), 650, 'a spend older than the balance does not change it');

    assert.match(await say('200 chai on 31/02/26 from cash'), /isn't a past date/);
    await tap('Yesterday');
    assert.equal(await balance('Cash'), 700);
    await say('90 spent today');
    assert.match(await say('skip'), /left that out/);
  },

  async 'undo only takes back its own spend'() {
    await page.locator('[data-act="undo"]').first().click();
    await pause(300);
    assert.equal(await balance('Kotak'), 7000);
    assert.equal(await balance('Cash'), 700);
  },

  async 'works out whether something is affordable'() {
    await newChat();
    assert.match(await say('can i buy a new laptop'), /price of the laptop/);
    assert.match(await say('1.2 lakh'), /salary reaches/);
    assert.match(await say('50'), /too small/);
    assert.match(await say('about 40k'), /rent, EMIs/);
    assert.match(await say('10k'), /Ways to get there/);
    assert.match(await tap('Start saving'), /Laptop: ₹1,20,000/);
    assert.match(await say('can i afford a coffee for 150'), /Yes/);
  },

  async 'plans a budget that adds up exactly'() {
    assert.match(await say('plan my budget'), /Everyday money/);
    const [total, income] = await page.evaluate(() => {
      const m = k.monthlyFigures();
      const { rows } = k.budgetPlan(m);
      return [rows.reduce((sum, [, v]) => sum + v, 0) + m.fixed + m.save, m.income];
    });
    assert.equal(total, income);
    await last().locator('[data-act="useplan"]').click();
    await pause(300);
    assert(await page.evaluate(() => k.LIMITS.Food > 0 && k.state.saveGoal > 0));
  },

  async 'finds a missing amount from the balance'() {
    await newChat();
    await setKotak(5000);
    const reply = await say(
      'bought earphones for 320.25 today at 9:05am, got a refund from flipkart yesterday. spent 149 for youtube premium yesterday. kotak balance is 4680.75, does it match?',
    );
    assert.match(reply, /If it was ₹150, Kotak comes to exactly the ₹4,680\.75/);
    assert.match(await tap('₹150'), /It all matches/);
    assert.equal(await balance('Kotak'), 4680.75);
  },

  async 'finds, removes and restores a repeated entry'() {
    const before = await entryCount();
    await page.evaluate(() => {
      const earphones = k.state.entries.find((t) => t.merchant === 'Earphones');
      k.addEntry({ ...earphones, id: k.state.nextId++, at: new Date() });
      k.accountById('Kotak').bal -= 320.25;
    });
    assert.match(await say('you have done a duplicate entry.'), /Removed the extra Earphones/);
    assert.equal(await entryCount(), before);
    assert.equal(await balance('Kotak'), 4680.75);
    await last().locator('[data-act="putback"]').click();
    assert.equal(await entryCount(), before + 1);
    assert.match(await say('fix it'), /Removed the extra/);
    assert.match(await say('fix it'), /Which one is wrong/);
  },

  async 'edits and deletes by chat'() {
    assert.match(await say('40 momos from cash'), /Saved 1/);
    const cash = await balance('Cash');
    assert.match(await say('change momos to 60'), /₹60/);
    assert.equal(await balance('Cash'), cash - 20);
    assert.match(await say('delete momos'), /Deleted Momos/);
    assert.equal(await balance('Cash'), cash + 40);
    assert.match(await say('moved 500 from kotak to bob yesterday'), /Not counted/);
  },

  async 'reads a pasted bank sms once'() {
    const sms =
      'Sent Rs.212.00 from Kotak Bank AC X0000 to Sample Store on 12-12-26.UPI Ref 000011112222. Not you?';
    await newChat();
    assert.match(await say(sms), /Sample Store/);
    assert.match(await say(sms), /already have all of it/);
  },

  async 'shows html in a shop name as plain text'() {
    await page.evaluate(() => {
      k.addEntry({ at: new Date(), amt: 10, merchant: '<img src=x>', cat: 'Other', acc: 'Cash' });
    });
    for (const view of ['dash', 'spends', 'cats', 'insights', 'goals', 'accounts']) {
      await page.click(`.nav [data-view="${view}"]`);
      await pause(500);
      assert.equal(await page.locator('.main img[src="x"]').count(), 0, view);
    }
    await page.evaluate(() => k.state.entries.pop());
  },

  async 'sidebar closes to icons that still work'() {
    const iconX = () => page.evaluate(() => document.querySelector('.nav svg').getBoundingClientRect().x);
    const before = await iconX();
    await page.click('.brand .sqr');
    await pause(400);
    assert.equal(await iconX(), before);
    assert.equal(await page.evaluate(() => document.querySelector('.side').offsetWidth), 70);
    await page.click('.nav [data-view="accounts"]');
    assert(await page.locator('#accPage').isVisible());
    await page.click('.brand .sqr');
  },

  async 'keeps everything after a reload'() {
    const before = await entryCount();
    await pause(500);
    await open({ ai: true });
    assert.equal(await entryCount(), before);
    assert.equal(await page.evaluate(() => k.state.profile.salary), 40000);
  },

  async 'model commands are checked against the message'() {
    script.push({ commands: ['80 auto from cash #transport', '9999 gold from kotak #shopping'] });
    const before = await entryCount();
    assert.match(await say('took an auto, cost me like 80 in cash i think'), /Saved 1/);
    assert.equal(await entryCount(), before + 1, 'the invented spend is dropped');
  },

  async 'agent looks things up, fixes a wrong figure and asks before changing anything'() {
    const act = (tool, args) => ({ thought: 'next', action: { tool, args } });
    const limitBefore = await page.evaluate(() => k.LIMITS.Shopping);
    script.push(
      act('spending', { about: 'shopping', period: 'last 30 days' }),
      act('propose_limit', { category: 'Shopping', amount: 77777 }),
      act('what_if', { about: 'shopping', cut_percent: 50 }),
    );
    // the next two answers depend on the real tool result
    const half = await page.evaluate(() => {
      const spent = k.state.entries.filter((t) => t.cat === 'Shopping' && t.dir === 'out');
      return Math.round(spent.reduce((sum, t) => sum + t.amt, 0) / 2);
    });
    const after =
      (await page.evaluate(() => {
        const spent = k.state.entries.filter((t) => t.cat === 'Shopping' && t.dir === 'out');
        return Math.round(spent.reduce((sum, t) => sum + t.amt, 0));
      })) - half;
    script.push(
      act('propose_limit', { category: 'Shopping', amount: after }),
      act('answer', { text: 'You blew ₹55,555 on shopping. Want a limit?' }),
      act('answer', { text: `Shopping is your weak spot. Try ₹${after.toLocaleString('en-IN')} a month?` }),
    );
    const reply = await say('why am i spending too much on shopping?');
    assert.doesNotMatch(reply, /55,555|77,777/);
    assert.match(reply, /weak spot/);
    assert.match(reply, /Looked at shopping/);
    assert.equal(
      await page.evaluate(() => k.LIMITS.Shopping),
      limitBefore,
      'nothing changes before approval',
    );
    await last().locator('[data-act="approve"]').click();
    assert.equal(await page.evaluate(() => k.LIMITS.Shopping), after);
    assert(modelCalls.at(-1).some((m) => /aren't in your results/.test(m.content)));
  },

  async 'learns habits and refusals'() {
    await page.evaluate(() => {
      for (let d = 1; d <= 8; d++)
        k.addEntry({
          at: new Date(Date.now() - d * 864e5 - 6e4),
          amt: 35,
          merchant: 'Lassi',
          cat: 'Food',
          acc: 'Cash',
        });
    });
    await newChat();
    await page.click('.nav [data-view="chat"]');
    await page.locator('.pill', { hasText: 'Lassi ₹35?' }).click();
    assert.equal(await page.inputValue('#input'), '35 Lassi from Cash');
    assert.match(await say('35 lassi from cash'), /Saved 1/);

    await page.click('.nav [data-view="insights"]');
    await pause(600);
    const idea = page.locator('.fix', { hasText: 'Lassi adds up' });
    await idea.locator('[data-act="notforme"]').click();
    assert.equal(await idea.count(), 0);
    await pause(500);
    await open({ ai: true });
    assert.deepEqual(await page.evaluate(() => k.state.choices['less Lassi']), { yes: 0, no: 2 });
    assert.match(
      await page.locator('#statusList').innerHTML(),
      /Lassi: 9 times[\s\S]*not hear about less Lassi[\s\S]*Guessing the category/,
    );
  },
};

let failed = 0;
try {
  await open({ ai: false });
  for (const [name, run] of Object.entries(tests)) {
    try {
      await run();
      assert.deepEqual(errors.splice(0), []);
      console.log(`ok    ${name}`);
    } catch (e) {
      failed++;
      console.log(
        `FAIL  ${name}\n      ${e.message}\n      ${e.stack.split('\n').find((l) => l.includes('e2e.js')) || ''}`,
      );
    }
  }
} finally {
  await browser.close();
  server.kill();
  fakeOllama.close();
  await rm(data, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : `all ${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);
