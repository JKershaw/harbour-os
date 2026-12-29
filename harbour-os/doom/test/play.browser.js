// Built from canon/harbour-os/apps/doom.md: plays the game in Chromium, and reads what the engine was told.
// Needs Playwright, and `npm install` done. The addresses read here are those of tizendoom 0.1.6.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const data = await mkdtemp(join(tmpdir(), 'doom-'));
const port = 4199;
const server = spawn('node', [fileURLToPath(new URL('../server.js', import.meta.url))], { env: { ...process.env, PORT: port, DATA_DIR: data }, stdio: 'inherit' });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
await sleep(500);
// The full Chromium: the small headless one may not give a page the mouse.
const browser = await chromium.launch({ channel: 'chromium', args: ['--autoplay-policy=user-gesture-required'] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  const away = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => request.url().startsWith(`http://localhost:${port}/`) || away.push(request.url()));
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.doom?.engine.running, null, { timeout: 30_000 });
  await sleep(1000);
  const sound = () => page.evaluate(() => window.doom.loudness()[0]?.state);
  assert.equal(await page.evaluate(() => window.doom.engine.where), 'title');
  console.log('sound before a press:', await sound());

  await page.keyboard.press('Space');
  await sleep(3000);
  assert.equal(await page.evaluate(() => window.doom.engine.where), 'level');
  console.log('sound after a press:', await sound());

  // The engine's own note of what is asked of the player, while a key is down.
  const asked = () => page.evaluate(() => {
    const byte = new Int8Array(window.HEAP32.buffer);
    return { forward: byte[944424], side: byte[944425], turn: new Int16Array(window.HEAP32.buffer)[944426 >> 1], buttons: byte[944429] & 255 };
  });
  async function holding(...codes) {
    for (const code of codes) await page.keyboard.down(code);
    await sleep(250);
    const seen = await asked();
    for (const code of [...codes].reverse()) await page.keyboard.up(code);
    await sleep(250);
    console.log(codes.join('+').padEnd(20), JSON.stringify(seen));
    return seen;
  }
  const walk = (await holding('KeyW')).forward;
  assert.ok(walk > 0);
  assert.equal((await holding('ArrowUp')).forward, walk);
  assert.ok((await holding('KeyS')).forward < 0);
  assert.ok((await holding('ArrowDown')).forward < 0);
  assert.ok((await holding('KeyA')).side < 0);
  assert.ok((await holding('KeyD')).side > 0);
  assert.ok((await holding('ArrowLeft')).turn > 0);
  assert.ok((await holding('ArrowRight')).turn < 0);
  assert.ok((await holding('ShiftLeft', 'KeyW')).forward > walk);
  assert.equal((await holding('Space')).buttons & 1, 1);
  assert.equal((await holding('KeyE')).buttons & 2, 2);
  assert.equal((await holding('Enter')).buttons & 2, 2);
  assert.equal((await holding('Digit1')).buttons & 4, 4);
  for (const code of ['ControlLeft', 'AltLeft']) assert.deepEqual(await holding(code), { forward: 0, side: 0, turn: 0, buttons: 0 });
  assert.equal((await holding('ControlLeft', 'KeyW')).forward, 0);

  // The mouse, once it has clicked into the picture.
  await page.mouse.click(400, 300);
  await sleep(400);
  assert.ok(await page.evaluate(() => Boolean(document.pointerLockElement)), 'the mouse was taken');
  const angle = () => page.evaluate(() => window.HEAP32[(window.HEAP32[944416 >> 2] + 32) >> 2] >>> 0);
  const before = await angle();
  await page.evaluate(() => {
    for (let n = 0; n < 5; n++) dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', movementX: 30 }));
  });
  await sleep(300);
  assert.notEqual(await angle(), before, 'the mouse turns');
  await page.mouse.down();
  await sleep(250);
  assert.equal((await asked()).buttons & 1, 1, 'the mouse fires');
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await sleep(400);
  assert.equal(await page.evaluate(() => Boolean(document.pointerLockElement)), false, 'Esc gives the mouse back');
  assert.equal(await page.evaluate(() => window.doom.engine.menu), false, 'and opens nothing');
  await page.keyboard.press('Escape');
  await sleep(400);
  assert.equal(await page.evaluate(() => window.doom.engine.menu), true);

  // With thumbs, the menu button says no to the game's questions. Fire says yes.
  await page.close();
  await sleep(500);
  await rm(data, { recursive: true, force: true });
  const phone = await browser.newPage({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });
  phone.on('pageerror', (error) => errors.push(error.message));
  await phone.goto(`http://localhost:${port}/`);
  await phone.waitForFunction(() => window.doom?.engine.running, null, { timeout: 30_000 });
  await sleep(1000);
  const tap = async (selector) => {
    await phone.tap(selector);
    await sleep(500);
  };
  const state = () => phone.evaluate(() => [window.doom.engine.where, window.doom.engine.menu, window.doom.engine.asking]);
  // A game, then Options and "End Game": a question that is asked from a menu inside the menu.
  await tap('#fire');
  await sleep(2000);
  await tap('#menu');
  await phone.keyboard.press('ArrowDown', { delay: 100 });
  await sleep(300);
  await tap('#fire');
  await tap('#fire');
  assert.equal((await state())[2], true, 'a question is up');
  await tap('#menu');
  assert.deepEqual(await state(), ['level', false, false], 'the menu button says no, and the game goes on');

  assert.deepEqual(away, []);
  assert.deepEqual(errors, []);
  console.log('All passed.');
} finally {
  await browser.close();
  server.kill();
  await rm(data, { recursive: true, force: true });
}
