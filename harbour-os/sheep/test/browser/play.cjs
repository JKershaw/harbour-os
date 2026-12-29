// Plays the game in a real browser: whistles by key, mouse and finger, a whole round, the best days, leading, and hiding.
// `npm run test:browser`. With a folder as the first word it leaves pictures there.
// The parts run at the same time, each with a server and a copy of the game of its own.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');

const pictures = process.argv[2];
const shot = (page, name) => pictures && page.screenshot({ path: join(pictures, `${name}.png`) });
const held = (page) => page.$$eval('.held', (all) => all.map((one) => one.dataset.whistle));

/** Plays by reading the page's own words, as an AI would. */
async function bringHome(page, seconds = 60) {
  const keys = { 'Come-bye': 'q', 'Away to me': 'w', 'Walk up': '3' };
  let held = null;
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const { words, over } = await page.evaluate(() => ({ words: document.querySelector('#in-words').textContent, over: document.querySelector('#end').open }));
    if (over) break;
    const right = keys[/so (.+) helps/.exec(words)?.[1]] || null;
    if (right !== held) {
      if (held) await page.keyboard.up(held);
      if (right) await page.keyboard.down(right);
      held = right;
    }
    await page.waitForTimeout(100);
  }
  if (held) await page.keyboard.up(held);
}

async function round({ open, kept }) {
  const page = await open({ viewport: { width: 720, height: 628 } });
  assert.equal(await page.textContent('#field-name'), 'First field');
  await page.waitForTimeout(700);
  await shot(page, 'first');
  assert.equal(await page.textContent('#clock'), '0:00', 'the clock waits for the first whistle');

  // The newest key counts, and the one before it goes on when that is let go.
  await page.keyboard.down('q');
  assert.deepEqual(await held(page), ['come-bye']);
  await page.keyboard.down('2');
  assert.deepEqual(await held(page), ['away-to-me']);
  await page.keyboard.up('2');
  assert.deepEqual(await held(page), ['come-bye']);
  await page.keyboard.up('q');
  assert.deepEqual(await held(page), []);
  const box = await page.locator('[data-whistle=walk-up]').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  assert.deepEqual(await held(page), ['walk-up']);
  await page.mouse.move(box.x + 20, 100);
  assert.deepEqual(await held(page), ['walk-up'], 'sliding off keeps the whistle');
  await page.waitForTimeout(500);
  await shot(page, 'held');
  await page.mouse.up();
  assert.deepEqual(await held(page), []);
  await page.evaluate(() => document.querySelector('[data-whistle=walk-up]').click());
  assert.deepEqual(await held(page), ['walk-up'], 'a press by a script is a short whistle');
  await page.waitForTimeout(1100);
  assert.deepEqual(await held(page), []);

  await page.keyboard.press('r');
  await page.waitForTimeout(100);
  assert.equal(await page.textContent('#clock'), '0:00');
  await bringHome(page);
  assert.equal(await page.textContent('#end-title'), 'Everyone is home');
  await page.waitForTimeout(300);
  await page.keyboard.type('q1we');
  await shot(page, 'won');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#end tr.new');
  await shot(page, 'kept');
  assert.equal(kept('best-days.json').whistle['first-field'][0].letters, 'QWE');
  assert.equal(kept('remembered.json').reached, 2);
  await page.click('text=Next field');
  assert.equal(await page.textContent('#field-name'), 'Long meadow');
}

async function choices({ open, stop, serve, folder, wrong }) {
  writeFileSync(join(folder, 'remembered.json'), '{"reached": 2, "field": "long-meadow"}');
  writeFileSync(join(folder, 'best-days.json'), '{"whistle": {"first-field": [{"letters": "QWE", "dog": "collie", "seconds": 19.3}]}}');
  const page = await open({ viewport: { width: 720, height: 628 } });
  await page.keyboard.down('e');
  await page.waitForTimeout(400);
  await page.click('#dog-button');
  await page.click('#sound-button');
  await page.keyboard.up('e');
  await page.keyboard.press('Escape');
  const time = await page.textContent('#clock');
  await page.waitForTimeout(300);
  await shot(page, 'menu');
  await page.waitForTimeout(1200);
  assert.equal(await page.textContent('#clock'), time, 'the menu stops the clock');
  await page.click('text=Best days');
  await shot(page, 'best');
  await page.click('.tabs >> text=Play');

  // Leading the dog has days of its own.
  await page.click('#menu >> text=Lead the dog');
  assert.equal(await page.isVisible('#whistles'), false);
  await page.click('.top >> text=Close');
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowLeft');
  await page.mouse.click(300, 300);
  await page.waitForTimeout(500);
  await shot(page, 'lead');
  assert.notEqual(await page.textContent('#clock'), '');

  // Everything chosen is still there afterwards, also with a new server.
  await stop();
  await page.click('#dog-button');
  await page.waitForSelector('#notice:popover-open');
  await shot(page, 'trouble');
  wrong.length = 0; // The browser logs a refused connection.
  await serve();
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#field-name').textContent === 'Long meadow');
  assert.match(await page.getAttribute('#dog-button', 'aria-label'), /^Dog: Corgi/);
  assert.equal(await page.getAttribute('#sound-button', 'aria-pressed'), 'false');
  assert.equal(await page.isVisible('#whistles'), false);
}

async function hidden({ browser, address }) {
  // In a frame that is hidden, as a minimised window is, nothing moves.
  const outer = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
  await outer.setContent(`<iframe src="${address}" style="width:400px;height:400px"></iframe>`);
  const inner = outer.frames()[1];
  await inner.waitForSelector('[data-whistle=walk-up]');
  await inner.locator('[data-whistle=walk-up]').dispatchEvent('click');
  await outer.waitForTimeout(1300);
  await outer.evaluate(() => { document.querySelector('iframe').style.display = 'none'; });
  await outer.waitForTimeout(300);
  const before = await inner.evaluate(() => document.querySelector('#clock').textContent + document.querySelector('#sun').style.cssText);
  await outer.waitForTimeout(1200);
  assert.equal(await inner.evaluate(() => document.querySelector('#clock').textContent + document.querySelector('#sun').style.cssText), before, 'a hidden game stands still');
}

async function byFinger({ open, folder }) {
  // A phone, with fingers.
  writeFileSync(join(folder, 'remembered.json'), '{"reached": 8, "field": "the-stream"}');
  const phone = await open({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'dark' });
  await phone.waitForTimeout(400);
  const touch = await phone.context().newCDPSession(phone);
  const spot = await phone.locator('[data-whistle=come-bye]').boundingBox();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: spot.x + 30, y: spot.y + 30 }] });
  await phone.waitForTimeout(900);
  assert.deepEqual(await held(phone), ['come-bye'], 'a finger holds the whistle');
  await shot(phone, 'phone');
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.deepEqual(await held(phone), []);
  await phone.click('#menu-button');
  await phone.waitForTimeout(300);
  await shot(phone, 'phone-menu');
}

async function smallest({ open, folder }) {
  // Nothing sticks out at the smallest size, and everything pressed is large enough.
  writeFileSync(join(folder, 'remembered.json'), '{"reached": 1}');
  const small = await open({ viewport: { width: 320, height: 320 } });
  await small.waitForTimeout(300);
  await shot(small, 'small');
  const fits = async () => small.evaluate(() => {
    const shown = [...document.querySelectorAll('button, input')].filter((one) => one.checkVisibility());
    return {
      wide: document.documentElement.scrollWidth <= 320 && [...document.querySelectorAll('dialog[open]')].every((one) => one.scrollWidth <= one.clientWidth),
      little: shown.map((one) => [one.textContent, one.getBoundingClientRect()]).filter(([, at]) => at.width < 44 || at.height < 44 || at.right > 320).map(([text]) => text),
      cut: shown.filter((one) => one.scrollWidth > one.clientWidth + 1).map((one) => one.textContent),
    };
  });
  assert.deepEqual(await fits(), { wide: true, little: [], cut: [] });
  await small.click('#menu-button');
  await small.waitForTimeout(300); // It grows as it opens.
  await shot(small, 'small-menu');
  assert.deepEqual(await fits(), { wide: true, little: [], cut: [] });
}

/** Runs one part with everything of its own, and clears it away. */
async function run(browser, part, port) {
  // A copy, so that a test never touches somebody's best days.
  const folder = mkdtempSync(join(tmpdir(), 'sheep-'));
  for (const one of ['package.json', 'server.js', 'keeper.js', 'icon.svg', 'public']) cpSync(join(__dirname, '../..', one), join(folder, one), { recursive: true });
  const address = `http://localhost:${port}/`;
  const wrong = [];
  let server;
  const serve = async () => {
    server = spawn(process.execPath, ['server.js'], { cwd: folder, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((done) => server.stdout.once('data', done));
  };
  const stop = async () => {
    if (server.exitCode !== null) return;
    server.kill();
    await new Promise((done) => server.once('exit', done));
  };
  const open = async (options) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true, ...options });
    const page = await context.newPage();
    page.on('pageerror', (error) => wrong.push(error.message));
    page.on('console', (message) => message.type() === 'error' && wrong.push(message.text()));
    await page.goto(address);
    await page.waitForFunction(() => document.querySelector('#field-name').textContent);
    return page;
  };
  try {
    await serve();
    await part({ browser, address, folder, wrong, serve, stop, open, kept: (file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) });
    assert.deepEqual(wrong, []);
    console.log(`${part.name}: good`);
  } catch (error) {
    console.error(`${part.name}: failed\n`, error);
    process.exitCode = 1;
  } finally {
    await stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

(async () => {
  const browser = await chromium.launch();
  await Promise.all([round, choices, hidden, byFinger, smallest].map((part, i) => run(browser, part, 4591 + i)));
  await browser.close();
})();
