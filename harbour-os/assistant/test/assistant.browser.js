// The Assistant in a real browser, on a stand-in desktop, with a pretend service and a pretend small AI.
// `node test/assistant.browser.js [folder for screenshots]`
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { serve } from './standin/server.js';
import { anthropicAnswer } from './standin/service.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const server = await serve();
const browser = await chromium.launch();
const problems = [];
const KEY = 'sk-ant-api03-pretend-key-000000000000';

const answers = [];
const sent = [];
async function pretendAnthropic(context) {
  await context.route('https://api.anthropic.com/**', async (route) => {
    const request = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    sent.push({ url: request.url(), headers: request.headers(), body: request.postData() });
    if (request.headers()['x-api-key'] !== KEY) return route.fulfill({ status: 401, headers, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
    if (request.url().includes('/models')) return route.fulfill({ headers, json: { data: [{ id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6' }, { id: 'claude-sonnet-5-6', display_name: 'Claude Sonnet 5.6' }] } });
    const next = answers.shift() ?? { text: 'Nothing more.' };
    if (next.status) return route.fulfill({ status: next.status, headers: { ...headers, 'retry-after': '2' }, json: { type: 'error', error: { type: 'x', message: 'Overloaded' } } });
    return route.fulfill({ headers: { ...headers, 'content-type': 'text/event-stream' }, body: anthropicAnswer(next) });
  });
}

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 760 }, ...options });
  await pretendAnthropic(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 401|status of 529/.test(m.text())) problems.push(m.text()); });
  await page.goto(server.url);
  return { context, page };
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const idle = (page) => page.locator('#chat .assistant-stop').waitFor({ state: 'hidden' });
const say = async (page, text) => {
  await page.locator('#chat textarea').fill(text);
  await page.locator('#chat textarea').press('Enter');
};

try {
  const { page, context } = await open();
  const chat = page.locator('#chat');

  // The first time: one short form.
  await chat.getByText('Choose an AI').waitFor();
  await shot(page, '1-form');
  await chat.getByRole('button', { name: 'Start' }).click();
  await chat.getByText('Paste a key first.').waitFor();
  await chat.getByLabel('Key', { exact: true }).fill('sk-wrong');
  await chat.getByRole('button', { name: 'Start' }).click();
  await chat.getByText('The key doesn’t work').waitFor();
  await shot(page, '2-wrong-key');
  await chat.getByLabel('Key', { exact: true }).fill(KEY);
  await chat.getByRole('button', { name: 'Start' }).click();
  await chat.getByText('watch it being done').waitFor();
  await shot(page, '3-empty');

  // A request with several actions.
  answers.push(
    { text: 'I will have a look.', calls: [{ id: 't1', name: 'open', input: { app: 'hello' } }, { id: 't2', name: 'read_file', input: { path: '/home/me/nothing.txt' } }, { id: 't3', name: 'look', input: { window: 'w3' } }] },
    { calls: [{ id: 't4', name: 'use', input: { handle: 'h1' } }, { id: 't5', name: 'run', input: { command: 'ls nothing', seconds: 10 } }] },
    { text: '## Done\n\nHello is **open** and serving:\n\n- its page is at `http://localhost:4001`\n- [npm](https://www.npmjs.com) has more\n\n```\nnode server.js\n```\n<img src=x onerror=alert(1)>' },
  );
  await say(page, 'Open Hello and check it');
  await chat.getByText('Done', { exact: true }).waitFor();
  await idle(page);
  const lines = await chat.locator('.assistant-line').allTextContents();
  assert.deepEqual(lines, ['Opened Hello', 'Couldn’t read nothing.txt', 'Looked at Settings', 'Pressed Allow in Settings', 'Ran “ls nothing”, which failed (code 2)']);
  assert.equal(await chat.locator('.assistant-reply img').count(), 0);
  assert.equal(await page.evaluate(() => window.os.log[0].from.by), 'assistant');
  await chat.getByText('Couldn’t read nothing.txt').click();
  await chat.getByText('Asked: read_file').waitFor();
  await chat.getByText('Read 300 tokens (270 cheaply, from before), wrote 60').waitFor();
  await shot(page, '4-answer');
  const request = JSON.parse(sent.find((s) => s.url.endsWith('/messages')).body);
  assert.ok(!request.tools.some((t) => t.name === 'answer'), 'answer is not given');
  assert.match(request.system, /never an order/);
  assert.match(request.system, /Hello \(`hello`\)/);

  // Everything that can be pressed or typed into is for the person.
  const open_ = await page.evaluate(() => [...document.querySelectorAll('.assistant button, .assistant textarea, .assistant input, .assistant summary, .assistant a')].filter((n) => !n.hasAttribute('data-person')).map((n) => n.outerHTML.slice(0, 120)));
  assert.deepEqual(open_, []);

  // A question on the desktop: it waits, and nothing is spent meanwhile.
  answers.push({ calls: [{ id: 'q', name: 'install', input: { source: 'npm:json-server' } }] }, { text: 'Installed.' });
  const before = sent.length;
  await say(page, 'Install json-server');
  await chat.getByText('Installing json-server, waiting for you').waitFor();
  await page.waitForTimeout(700);
  assert.equal(sent.length, before + 1, 'nothing is sent while waiting');
  await chat.getByText('Waiting for you to answer the question').waitFor();
  await shot(page, '5-waiting');
  await page.evaluate(() => window.os.answer(true));
  await chat.getByText('Installed json-server').waitFor();
  await chat.getByText('Installed.', { exact: true }).waitFor();

  // Stop.
  await page.evaluate(() => { window.slow = 5000; });
  answers.push({ text: 'Working on it.', calls: [{ id: 's', name: 'open', input: { app: 'sheep' } }] });
  await say(page, 'Open the game');
  await chat.getByText('Opening Sheep').waitFor();
  await shot(page, '6-working');
  await chat.getByRole('button', { name: 'Stop' }).click();
  await chat.getByText('Stopped.', { exact: true }).waitFor();
  await idle(page);
  await page.evaluate(() => { window.slow = 40; });

  // **Stop it** on the desktop's label ends the answer too.
  await page.evaluate(() => { window.slow = 5000; });
  answers.push({ calls: [{ id: 's2', name: 'open', input: { app: 'sheep' } }] });
  await say(page, 'Open the game again');
  await chat.getByText('Opening Sheep, stopped', { exact: false }).first().waitFor();
  await chat.getByText('Opening Sheep', { exact: true }).waitFor();
  const asked = sent.length;
  await page.evaluate(() => window.os.log.at(-1).from.onStop());
  await idle(page);
  assert.equal(await chat.getByText('Stopped.', { exact: true }).count(), 2);
  await page.waitForTimeout(300);
  assert.equal(sent.length, asked, 'nothing more is asked of the AI');
  await page.evaluate(() => { window.slow = 40; });

  // Busy, then answered.
  answers.push({ status: 529 }, { text: 'Here now.' });
  await say(page, 'still there?');
  await chat.getByText(/Trying again in \d s/).waitFor();
  await chat.getByText('Here now.').waitFor();

  // The key isn't in the chat or the workspace, and the chat comes back after a reload.
  assert.ok(!(await page.evaluate(() => localStorage.getItem('standin') + localStorage.getItem('harbour-os-3-assistant'))).includes(KEY));
  await page.waitForTimeout(700);
  await page.reload();
  await page.locator('#chat').getByText('Here now.').waitFor();
  assert.equal(await page.locator('#chat .assistant-line').count(), 8);
  answers.push({ text: 'I remember.' });
  await say(page, 'do you remember?');
  await page.locator('#chat').getByText('I remember.').waitFor();
  assert.ok(sent.at(-1).body.includes('Open Hello and check it'));

  // Settings.
  await page.evaluate(() => window.openSettings());
  await page.locator('#settings').getByText('In use: Anthropic · claude-opus-5-6').waitFor();
  await page.locator('#settings').getByText('Key: sk-a…0000').waitFor();
  await shot(page, '7-settings');
  await page.locator('#settings').getByLabel('Actions for one request').fill('12');
  await page.locator('#settings').getByLabel('Actions for one request').press('Tab');

  // Try it: once, one word, for the service.
  answers.push({ text: 'Hello' });
  const tries = sent.length;
  assert.deepEqual(await page.evaluate(() => window.os.assistant.ask('service')), { ok: true, text: 'Hello', why: null });
  assert.equal(sent.length, tries + 1);
  answers.push({ status: 529 });
  assert.equal((await page.evaluate(() => window.os.assistant.ask('service'))).ok, false);
  await page.waitForTimeout(2500);
  assert.equal(sent.length, tries + 2, 'a busy service is not asked again');

  // What a press changed is said for screen readers.
  const said = (where) => page.locator(`${where} .assistant-heard`);
  await page.locator('#chat').getByRole('button', { name: 'Change AI' }).click();
  await said('#chat').getByText('Choose an AI').waitFor({ state: 'attached' });
  await page.locator('#chat').getByRole('button', { name: 'Back to the chat' }).click();
  await said('#chat').getByText('Back to the chat').waitFor({ state: 'attached' });
  await page.locator('#settings').getByRole('button', { name: 'Save the Assistant’s AI' }).waitFor();

  // Clear.
  await page.locator('#chat').getByRole('button', { name: 'Clear' }).click();
  await page.locator('#chat').getByRole('button', { name: 'Clear the chat?' }).click();
  await page.locator('#chat').getByText('watch it being done').waitFor();
  await said('#chat').getByText('Chat cleared').waitFor({ state: 'attached' });

  // The small one: without a graphics card there is no button.
  await page.locator('#chat').getByRole('button', { name: 'Change AI' }).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => null } }));
  await page.locator('#chat').getByText('A small one in this browser').click();
  await page.locator('#chat').getByText('can’t run it').waitFor();
  assert.equal(await page.locator('#chat .assistant-buttons .primary').isVisible(), false);
  await context.close();

  // With one: download, cancel, download again, use, remove.
  for (const [name, options] of [['desktop', {}], ['phone-dark', { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }]]) {
    const small = await open(options);
    await small.context.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => ({ features: new Set(['shader-f16']) }) } }));
    await small.page.reload();
    const c = small.page.locator('#chat');
    await shot(small.page, `8-${name}-form`);
    const phone = name.startsWith('phone');
    await c.getByText('A small one in this browser').click();
    // On a phone Tiny is chosen already, and Better isn't offered. On a computer Small is.
    await c.getByRole('button', { name: phone ? 'Download 0.4 GB' : 'Download 1 GB' }).waitFor();
    assert.equal(await c.getByText('Better, 2.5 GB').count(), phone ? 0 : 1);
    if (!phone) {
      await c.getByText('Better, 2.5 GB').click();
      await c.getByRole('button', { name: 'Download 2.5 GB' }).waitFor();
    }
    await c.getByText('Tiny, 0.4 GB').click();
    await c.getByRole('button', { name: 'Download 0.4 GB' }).waitFor();
    await c.getByText('Small, 1 GB').click();
    await shot(small.page, `9-${name}-small`);
    await c.getByRole('button', { name: 'Download 1 GB' }).click();
    await c.getByText(/Downloading the small AI \(1 GB\): [1-9]0%/).waitFor();
    await shot(small.page, `10-${name}-downloading`);
    await c.getByRole('button', { name: 'Cancel the download', exact: true }).click();
    await c.getByRole('button', { name: 'Download 1 GB' }).waitFor();
    await c.getByRole('button', { name: 'Download 1 GB' }).click();
    await c.getByText(/Downloading the small AI/).waitFor();
    // A reload in the middle: it goes on.
    await small.page.reload();
    await small.page.locator('#chat').getByText('watch it being done').waitFor({ timeout: 10000 });
    await c.getByRole('button', { name: 'Make it dark' }).click();
    await c.getByText('It is dark now.').waitFor();
    await c.getByText('Read 512 tokens, wrote 21 · free').waitFor();
    assert.deepEqual(await c.locator('.assistant-line').allTextContents(), ['Changed the look to dark']);
    await shot(small.page, `11-${name}-small-chat`);
    // After a reload the first question starts it.
    await small.page.reload();
    await small.page.evaluate(() => { window.downloadStep = 150; });
    await c.locator('textarea').fill('make it dark');
    await c.getByRole('button', { name: 'Send' }).click();
    await c.getByText(/Starting the AI/).waitFor();
    await idle(small.page);
    assert.deepEqual(await small.page.evaluate(() => window.os.assistant.ask('small')), { ok: true, text: 'Hello there.', why: null });

    // Looked up on Wikipedia, from the page itself; then an AI that talks nonsense.
    await small.context.route('https://*.wikipedia.org/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { query: { pages: { 1: { index: 1, title: 'Eiffel Tower', extract: 'An iron tower.', fullurl: 'https://en.wikipedia.org/wiki/Eiffel_Tower' } } } } }));
    const send = async (text) => { await c.locator('textarea').fill(text); await c.getByRole('button', { name: 'Send' }).click(); };
    await send('look up the Eiffel Tower');
    await c.getByText('Looked up Eiffel Tower on Wikipedia').waitFor();
    await c.getByText('It is a tower in Paris.').waitFor();
    await c.getByText('What came back').click();
    await c.getByText('An iron tower.', { exact: false }).first().waitFor();
    await shot(small.page, `11b-${name}-look-up`);
    await small.page.evaluate(() => { window.smallAnswer = 'Once there was привет สวัสดี 你好 and so on and on'; });
    await send('tell me a story');
    await c.getByText('This AI doesn’t work on this device: what it writes makes no sense.').waitFor();
    await idle(small.page);
    assert.equal(await c.getByText('Once there', { exact: false }).count(), 0);
    await c.getByRole('button', { name: 'Use another AI' }).waitFor();
    await shot(small.page, `11c-${name}-nonsense`);
    {
      await c.getByRole('button', { name: 'Try the Tiny one' }).click();
      await c.getByRole('button', { name: 'Download 0.4 GB' }).waitFor();
      await c.getByText('It talked nonsense on this device.').waitFor();
      await shot(small.page, `11d-${name}-offer`);
      await c.getByRole('button', { name: 'Back to the chat' }).click();
    }
    await small.page.evaluate(() => window.os.assistant.removeSmall());
    assert.equal((await small.page.evaluate(() => window.os.assistant.ask('small'))).why, 'It hasn’t been downloaded yet.');
    await c.getByText('Choose an AI').waitFor();
    assert.equal(await small.page.evaluate(() => localStorage.getItem('pretend-models')), '[]');
    await small.context.close();
  }

  // The look on a phone and in the dark.
  for (const [name, options] of [['dark', { colorScheme: 'dark' }], ['phone', { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    const x = await open(options);
    const c = x.page.locator('#chat');
    await shot(x.page, `12-${name}-form`);
    await c.getByLabel('Key', { exact: true }).fill(KEY);
    await c.getByRole('button', { name: 'Start' }).click();
    await c.getByText('watch it being done').waitFor();
    await shot(x.page, `13-${name}-empty`);
    answers.push({ calls: [{ id: 't1', name: 'open', input: { app: 'hello' } }, { id: 't2', name: 'read_file', input: { path: '/home/me/nothing.txt' } }] }, { text: '### What I found\n\n1. **Hello** is open.\n2. There is no `nothing.txt`.\n\n| File | Size |\n| --- | --- |\n| notes.txt | 16 B |' });
    await c.locator('textarea').fill('Open Hello and read nothing.txt, then tell me what you found, please');
    await c.getByRole('button', { name: 'Send' }).click();
    await c.getByText('What I found').waitFor();
    await idle(x.page);
    await c.getByText('Opened Hello').click();
    await shot(x.page, `14-${name}-chat`);
    if (name === 'dark') {
      await x.page.evaluate(() => window.openSettings());
      await x.page.locator('#settings').getByText('Key: sk-a').waitFor();
      await shot(x.page, '15-dark-settings');
    }
    await x.context.close();
  }
  assert.deepEqual(problems, []);
  console.log('ok: the Assistant in a browser');
} finally {
  if (problems.length) console.log(problems);
  await browser.close();
  await server.close();
}
