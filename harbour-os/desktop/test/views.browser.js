// Phone and Tablet: the home screen, one app at a time, two beside each other, Open and Back. Page: desktop/views.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const phone = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };
const tablet = { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true };
let server, browser;
test.before(async () => { server = await serve(); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); server.stop(); });

async function page(options) {
  const context = await browser.newContext(options);
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (error) => errors.push(error.stack));
  await p.goto(server.address);
  await p.waitForFunction('window.os');
  p.act = async (name, input) => { const answer = await p.evaluate(([a, b]) => window.act(a, b), [name, input]); await p.waitForTimeout(60); return answer; };
  p.layout = () => p.evaluate(() => os.desktop.layout());
  /** The labels of the windows on the screen, from the left. */
  p.seen = async () => { await p.waitForTimeout(320); return p.evaluate(() => [...document.querySelectorAll('.desktop-window')].filter((one) => one.offsetParent !== null || one.style.display !== 'none').filter((one) => one.style.display !== 'none').sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((one) => one.getAttribute('aria-label'))); };
  p.app = (name) => p.locator('.desktop-app', { hasText: name });
  p.more = async (label) => { await p.locator('.desktop-window:visible [title="What can be done with this window"]').first().click(); await p.locator('.desktop-menu').getByText(label, { exact: true }).click(); };
  p.done = async () => { assert.deepEqual(errors, []); await context.close(); };
  return p;
}
const columns = (p) => p.evaluate(() => getComputedStyle(document.querySelector('.desktop-grid')).gridTemplateColumns.split(' ').length);

test('which view a device gets, what is chosen, and nothing is loaded again', async () => {
  for (const [options, now] of [[phone, 'phone'], [tablet, 'tablet'], [{ viewport: { width: 1280, height: 800 } }, 'desktop'], [{ viewport: { width: 590, height: 800 } }, 'phone'], [{ viewport: { width: 900, height: 440 } }, 'phone']]) {
    const p = await page(options);
    assert.deepEqual(await p.layout(), { chosen: 'automatic', now });
    assert.equal(await p.getAttribute('.desktop', 'data-layout'), now);
    await p.done();
  }
  const p = await page({ viewport: { width: 1280, height: 800 } });
  const { window: id } = await p.act('open', { app: 'hello' });
  await p.waitForFunction((one) => os.records.get('windows', one).side === 'page', id);
  const before = await p.evaluate((one) => { window.frame1 = os.desktop.frame(one); frame1.addEventListener('load', () => { window.again = true; }); return os.records.get('windows', one); }, id);
  await p.waitForTimeout(400);
  for (const to of ['phone', 'tablet', 'desktop']) {
    assert.deepEqual(await p.evaluate((value) => os.desktop.layout(value), to), { chosen: to, now: to });
    assert.deepEqual(await p.seen(), ['Hello']);
  }
  assert.equal(await p.evaluate(() => localStorage.getItem('harbour-os-3-layout')), 'desktop');
  const after = await p.evaluate((one) => os.records.get('windows', one), id);
  for (const name of ['x', 'y', 'width', 'height']) assert.equal(after[name], before[name]);
  assert.equal(await p.evaluate(() => Boolean(window.again)), false);
  await p.done();
});

test('a phone: the home screen, one app at a time, Open, Back', async () => {
  const p = await page(phone);
  assert.equal(await columns(p), 4);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.desktop-app-name')].map((one) => one.textContent)), ['Terminal', 'Hello', 'Sheep', 'Node-RED', 'Weather', 'Files', 'Store', 'Settings', 'Activity', 'Assistant', 'Welcome']);
  assert.equal(await p.locator('.desktop-app-icon').first().evaluate((one) => one.offsetWidth), 60);
  const start = await p.evaluate(() => history.length);
  await p.app('Hello').tap();
  await p.waitForFunction(() => os.records.all('windows')[0]?.side === 'page');
  const [hello] = await p.evaluate(() => os.records.all('windows'));
  assert.deepEqual(await p.seen(), ['Hello']);
  assert.deepEqual(await p.locator(`[data-window="${hello.id}"]`).evaluate((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return [x, y, width, height]; }), [0, 0, 390, 732]);
  assert.equal(await p.locator('.desktop-window:visible .desktop-title').evaluate((one) => one.offsetHeight), 44);
  assert.equal(await p.locator('.desktop-window:visible .desktop-title button:visible').count(), 1);
  assert.equal(await p.evaluate(() => history.length), start + 1);
  assert.equal(await p.locator('.desktop-dock').evaluate((one) => one.offsetHeight), 48);
  // A menu is one more step, and Back goes one step.
  await p.locator('.desktop-window:visible [title="What can be done with this window"]').tap();
  assert.deepEqual(await p.locator('.desktop-menu button').allInnerTexts(), ['Load the page again', 'Show the terminal', 'Start again', 'Close', 'Smaller', '100%', 'Larger', 'As on a computer']);
  await p.waitForTimeout(100);
  await p.goBack(); await p.waitForTimeout(150);
  assert.equal(await p.locator('.desktop-menu').count(), 0);
  assert.deepEqual(await p.seen(), ['Hello']);
  // Loading the page again is no step.
  const length = await p.evaluate(() => history.length);
  await p.more('Load the page again'); await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => history.length), length);
  await p.goBack(); await p.waitForTimeout(300);
  assert.deepEqual(await p.seen(), []);
  assert.equal(await p.evaluate(() => location.search.includes('pages=')), true, 'still here');
  assert.equal(await p.app('Hello').getAttribute('aria-label'), 'Hello, running');
  // A page of something else stays behind, and so does one that comes while somebody is at home.
  const term = await p.act('open', { app: 'terminal' });
  await p.locator('.desktop-home-button').tap();
  await p.evaluate((one) => os.programs.serve(one, 3000), term.program);
  await p.waitForFunction(() => os.records.all('windows').length === 3);
  assert.deepEqual(await p.seen(), []);
  // Terminal shows what there is as soon as there is one.
  await p.app('Terminal').tap();
  assert.equal(await p.locator('.desktop-menu button').count(), 2);
  await p.locator('.desktop-menu').getByText('New').tap(); await p.waitForTimeout(200);
  assert.equal(await p.locator('.desktop-open-count').innerText(), '4');
  assert.equal(await p.locator('.desktop-keys:visible button').count(), 9);
  await p.locator('.desktop-home-button').tap();
  assert.equal(await p.app('Terminal').getAttribute('aria-label'), 'Terminal, running, 2 programs');
  // Open: the one used last first, a cross, and pushing up.
  await p.locator('.desktop-open-button').tap();
  assert.equal(await p.locator('.desktop-card').count(), 4);
  // Swiped away from, it starts at the front again the next time.
  const row = () => p.locator('.desktop-cards').evaluate((one) => one.scrollLeft);
  await p.locator('.desktop-cards').evaluate((one) => { one.scrollLeft = 400; });
  assert.ok(await row() > 100);
  await p.locator('.desktop-open-button').tap(); await p.locator('.desktop-open-button').tap();
  assert.equal(await row(), 0);
  await p.locator('.desktop-card').first().locator('.desktop-card-shut').tap(); await p.waitForTimeout(200);
  assert.equal(await p.locator('.desktop-card').count(), 3);
  const box = await p.locator('.desktop-card').first().boundingBox();
  const client = await p.context().newCDPSession(p);
  const x = box.x + box.width / 2, y = box.y + box.height - 40;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 25 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(300);
  assert.equal(await p.locator('.desktop-card').count(), 1); // the shell went, and the page that it served with it
  await p.goBack(); await p.waitForTimeout(300);
  assert.equal(await p.locator('.desktop-cards').isVisible(), false);
  // The field is the command list, and the keyboard waits for a finger.
  assert.notEqual(await p.evaluate(() => document.activeElement.tagName), 'INPUT');
  await p.locator('.desktop-find').tap();
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'INPUT');
  await p.locator('.desktop-entry', { hasText: 'Files' }).tap();
  assert.deepEqual(await p.seen(), ['Files']);
  // Closing it goes home.
  await p.more('Close');
  assert.deepEqual(await p.seen(), []);
  // So does closing the last card in Open, because there is nothing left to choose from.
  await p.app('Files').tap(); await p.locator('.desktop-open-button').tap();
  for (let left = await p.locator('.desktop-card').count(); left > 0; left--) { await p.locator('.desktop-card-shut').first().tap(); await p.waitForTimeout(300); }
  assert.equal(await p.locator('.desktop-cards').isVisible(), false);
  assert.equal(await p.app('Files').isVisible(), true);
  await p.done();
});

test('holding a finger on an app opens its menu, and lifting it presses nothing', async () => {
  const p = await page(phone);
  const client = await p.context().newCDPSession(p);
  const box = await p.app('Sheep').boundingBox();
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 30, y: box.y + 30 }] });
  await p.waitForTimeout(700);
  await p.evaluate(() => { const until = performance.now() + 500; while (performance.now() < until); }); // a busy computer
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(200);
  assert.match(await p.locator('.desktop-menu').innerText(), /Open another\s+Open with…\s+Settings\s+Uninstall…/);
  assert.equal(await p.evaluate(() => os.records.all('windows').length), 0);
  await p.done();
});

test('what can’t be done there is refused, and a question leads to its program', async () => {
  const p = await page(phone);
  const term = await p.act('open', { app: 'terminal' });
  for (const input of [{ x: 5 }, { half: 'left' }, { size: 'minimised' }, { size: 'maximised' }]) assert.match((await p.act('arrange', { window: term.window, ...input })).message, /^On a phone/);
  assert.equal((await p.act('view', { zoom: 2 })).ok, false);
  await p.act('open', { screen: 'files' });
  await p.evaluate((one) => os.records.add('questions', { app: 'terminal', text: 'Let it?', for: one }), term.program);
  await p.waitForTimeout(100);
  assert.match(await p.locator('.desktop-questions .desktop-question-where').innerText(), /About Terminal/);
  // Beside a long name, too, the button keeps its words in one row.
  await p.evaluate(() => { document.querySelector('.desktop-questions .desktop-question-where span').textContent = 'About git clone https://github.com/somebody/a-project-with-a-long-name'; });
  const go = await p.locator('.desktop-questions').getByText('Go there').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
  assert.equal(go, 1);
  await p.locator('.desktop-questions').getByText('Go there').tap();
  assert.deepEqual(await p.seen(), ['~']);
  assert.equal(await p.locator('.desktop-window:visible .desktop-question').count(), 1);
  // Who is using the desktop stands in the bar, and covers nothing. Pressing it says the rest.
  await p.evaluate(() => os.desktop.using({ by: 'script' }));
  const label = p.locator('.desktop-dock .desktop-label');
  assert.equal(await label.innerText(), 'A script');
  const [a, b, bar] = [await label.boundingBox(), await p.locator('.desktop-open-button').boundingBox(), await p.locator('.desktop-dock').boundingBox()];
  assert.ok(a.x >= b.x + b.width && a.y >= bar.y && a.x + a.width <= bar.x + bar.width, JSON.stringify([a, b, bar]));
  await label.tap();
  await p.getByText('A script is using your desktop.').waitFor();
  await p.done();
});

test('what stands above the bar covers nothing: the home screen, Open and the window end above a question', async () => {
  for (const options of [phone, tablet]) {
    const p = await page(options);
    await p.evaluate(() => { for (let n = 0; n < 40; n++) os.records.add('apps', { id: `more-${n}`, name: `More ${n}`, settings: {}, allowed: [], extraArgs: [] }); });
    await p.evaluate(() => os.records.add('questions', { id: 'q1', app: 'terminal', text: 'May it read one more project?' }));
    await p.waitForTimeout(150);
    const top = () => p.locator('.desktop-questions .desktop-question').evaluate((one) => one.getBoundingClientRect().top);
    const last = await p.evaluate(() => { const grid = document.querySelector('.desktop-grid'); grid.scrollTop = grid.scrollHeight; return grid.lastElementChild.getBoundingClientRect().bottom; });
    assert.ok(last <= await top(), `${last} ${await top()}`);
    const { window: id } = await p.act('open', { screen: 'files' });
    await p.waitForTimeout(400);
    const bottom = () => p.locator(`.desktop-window[data-window="${id}"]`).evaluate((one) => one.getBoundingClientRect().bottom);
    assert.ok(await bottom() <= await top(), `${await bottom()} ${await top()}`);
    await p.locator('.desktop-open-button').tap();
    await p.waitForTimeout(150);
    assert.ok(await p.locator('.desktop-card').evaluate((one) => one.getBoundingClientRect().bottom) <= await top());
    await p.locator('.desktop-card-open').tap();
    await p.evaluate(() => os.records.remove('questions', 'q1'));
    await p.waitForTimeout(400);
    assert.equal(await bottom(), await p.locator('.desktop-dock').evaluate((one) => one.getBoundingClientRect().top));
    await p.done();
  }
});

test('a window that another program opened stands under Also open, not under Terminal', async () => {
  const p = await page(phone);
  await p.evaluate(() => { const { program } = os.programs.start('terminal'); os.records.change('programs', program, { opened: 'terminal' }); });
  await p.waitForTimeout(500);
  await p.locator('.desktop-home-button').tap();
  await p.getByText('Also open').waitFor();
  // Terminal has none of its own, so pressing it opens one and doesn't ask which.
  await p.getByRole('button', { name: /^Terminal/ }).filter({ visible: true }).first().tap();
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate(() => os.records.all('programs').filter((one) => one.app === 'terminal' && !one.opened).length), 1);
  await p.done();
});

test('after a reload what was in front is in front, and the home screen if that was', async () => {
  const p = await page(tablet);
  await p.act('open', { screen: 'files' });
  await p.more('Put another beside it');
  await p.app('Store').tap();
  const again = async () => {
    await p.evaluate(() => sessionStorage.setItem('snapshot', JSON.stringify(os.records.snapshot())));
    await p.reload(); await p.waitForFunction('window.os'); await p.waitForTimeout(200);
  };
  await again();
  assert.deepEqual(await p.seen(), ['Files', 'Store']);
  await p.locator('.desktop-home-button').tap(); await p.waitForTimeout(100);
  await again();
  assert.deepEqual(await p.seen(), []);
  await p.done();
});

test('a page in a window of its own comes up again after a reload if it was in front, but not over what somebody has opened meanwhile', async () => {
  const p = await page(phone);
  const front = () => p.evaluate(() => os.records.all('windows').sort((a, b) => b.layer - a.layer)[0].shows);
  const line = await p.act('run', { command: 'node server.js' });
  await p.waitForTimeout(100);
  await p.evaluate((one) => os.programs.serve(one, 3000), line.program);
  await p.waitForFunction(() => os.records.all('windows').some((one) => one.shows.port));
  const again = async (meanwhile) => {
    await p.evaluate(() => sessionStorage.setItem('snapshot', JSON.stringify(os.records.snapshot())));
    await p.reload(); await p.waitForFunction('window.os'); await meanwhile?.();
    await p.waitForFunction(() => os.records.all('windows').some((one) => one.shows.port)); await p.waitForTimeout(200);
  };
  for (let i = 0; i < 2; i++) { await again(); assert.equal((await front()).port, 3000); }
  await again(() => p.evaluate(() => { os.desktop.open({ screen: 'files' }); }));
  assert.equal((await front()).screen, 'files');
  await again();
  assert.equal((await front()).screen, 'files');
  await p.done();
});

test('what closes by itself when something else opens, as Welcome does, leaves the new one in front', async () => {
  const p = await page(phone);
  const { window: welcome } = await p.act('open', { screen: 'welcome' });
  assert.deepEqual(await p.seen(), ['Welcome']);
  await p.evaluate((id) => { os.desktop.open({ screen: 'files' }); os.records.remove('windows', id); }, welcome);
  assert.deepEqual(await p.seen(), ['Files']);
  await p.done();
});

test('on the first visit what Starting opens before things are ready is in front', async () => {
  const p = await page(phone);
  await p.evaluate(() => { os.starting.set({ ready: false }); os.desktop.open({ screen: 'welcome' }); os.starting.set({ ready: true }); });
  assert.deepEqual(await p.seen(), ['Welcome']);
  await p.done();
});

test('what was minimised or maximised on the desktop keeps that there', async () => {
  const p = await page({ viewport: { width: 1280, height: 800 } });
  const { window: id } = await p.act('open', { screen: 'files' });
  await p.act('arrange', { window: id, size: 'maximised' });
  await p.act('arrange', { window: id, size: 'minimised' });
  await p.evaluate(() => os.desktop.layout('phone'));
  assert.deepEqual(await p.seen(), []);
  await p.app('Files').click();
  assert.deepEqual(await p.seen(), ['Files']);
  await p.evaluate(() => os.desktop.layout('desktop'));
  assert.equal(await p.evaluate((one) => os.records.get('windows', one).size, id), 'maximised');
  await p.done();
});

test('a tablet: two beside each other', async () => {
  const p = await page(tablet);
  assert.equal(await columns(p), 8);
  const { window: files } = await p.act('open', { screen: 'files' });
  await p.more('Put another beside it');
  assert.deepEqual(await p.seen(), []);
  await p.app('Store').tap();
  assert.deepEqual(await p.seen(), ['Files', 'Store']);
  const width = () => p.locator(`[data-window="${files}"]`).evaluate((one) => Math.round(one.getBoundingClientRect().width));
  assert.equal(await width(), 586);
  const line = await p.locator('.desktop-divider').boundingBox();
  await p.mouse.move(line.x + 4, 300); await p.mouse.down(); await p.mouse.move(420, 300, { steps: 5 }); await p.mouse.up();
  await p.waitForTimeout(100);
  assert.equal(await width(), 391);
  // Another in place of the right one.
  await p.locator('.desktop-window[aria-label="Files"] [title="What can be done with this window"]').tap();
  await p.locator('.desktop-menu').getByText('Put another beside it').tap();
  await p.app('Settings').tap();
  assert.deepEqual(await p.seen(), ['Files', 'Settings']);
  await p.locator('.desktop-home-button').tap();
  assert.deepEqual(await p.seen(), []);
  await p.app('Files').tap();
  assert.deepEqual(await p.seen(), ['Files', 'Settings']);
  // Turned, there is no room for two. Turned back, both are there.
  await p.setViewportSize({ width: 820, height: 1180 });
  assert.deepEqual(await p.seen(), ['Files']);
  assert.equal(await columns(p), 6);
  await p.setViewportSize({ width: 1180, height: 820 });
  assert.deepEqual(await p.seen(), ['Files', 'Settings']);
  await p.locator('.desktop-window[aria-label="Settings"] [title="What can be done with this window"]').tap();
  await p.locator('.desktop-menu').getByText('Close', { exact: true }).tap();
  assert.deepEqual(await p.seen(), ['Files']);
  assert.equal(await width(), 1180);
  // A program beside it, and a second terminal beside the first.
  await p.more('Put another beside it');
  await p.app('Hello').tap();
  assert.deepEqual(await p.seen(), ['Files', 'Hello']);
  await p.locator('.desktop-home-button').tap();
  await p.app('Terminal').tap();
  await p.waitForTimeout(200);
  await p.more('Put another beside it');
  await p.app('Terminal').tap();
  await p.waitForTimeout(200); // there is no other terminal to choose, so it is a new one
  assert.deepEqual(await p.seen(), ['~', '~']);
  await p.done();
});

test('a view that Automatic has changed by itself is said once, with a button that goes back and stays', async () => {
  const p = await page({ viewport: { width: 1280, height: 800 } });
  const said = () => p.locator('.desktop-notice p').allTextContents();
  const size = async (width) => { await p.setViewportSize({ width, height: 800 }); await p.waitForTimeout(400); };
  assert.deepEqual(await said(), []);
  await size(500);
  assert.deepEqual(await said(), ['This is the phone view now. Home has all your apps and the Store.']);
  await p.locator('.desktop-notice').getByText('Back to desktop view').click();
  assert.deepEqual(await p.layout(), { chosen: 'desktop', now: 'desktop' });
  assert.deepEqual(await said(), []);
  await p.evaluate(() => os.desktop.layout('automatic')); // chosen by a person, so nothing is said
  assert.deepEqual(await said(), []);
  await size(1280);
  assert.deepEqual(await said(), ['This is the desktop view now. The + in the dock has all your apps and the Store.']);
  await size(500); // said already, and what was said of the desktop view goes
  assert.deepEqual(await said(), []);
  await p.done();
});
