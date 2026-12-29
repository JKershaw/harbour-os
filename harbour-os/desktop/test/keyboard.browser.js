// Phones' keyboards, played, and the browser's own composing. `node --test desktop/test/keyboard.browser.js`
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');

let server, browser;
before(async () => { server = await serve(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); server?.stop(); });

const PHONE = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true };
const FAMILY = '👨‍👩‍👧';

/** In the page: keyboards that write into the field, and what a program would have of it all. */
function play() {
  const field = () => document.activeElement;
  const tell = (Kind, name, more) => field().dispatchEvent(new Kind(name, { bubbles: true, cancelable: true, composed: true, ...more }));
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const key = (name = 'Unidentified', keyCode = 229) => tell(KeyboardEvent, 'keydown', { key: name, keyCode, which: keyCode });
  const up = (name = 'Unidentified', keyCode = 229) => tell(KeyboardEvent, 'keyup', { key: name, keyCode, which: keyCode });
  const put = (value, inputType, data = null) => { field().value = value; tell(InputEvent, 'input', { inputType, data }); };
  window.keys = {
    key,
    /** Letter by letter, each with a key, and with the change `late` ms after it. */
    async type(text, late = 0) {
      const from = field().value;
      const all = [...text];
      for (let i = 1; i <= all.length; i++) await keys.change(from + all.slice(0, i).join(''), late, all[i - 1]);
    },
    async change(to, late = 0, data = null) { key(); if (late) await wait(late); put(to, 'insertText', data); up(); await wait(3); },
    async alone(to) { put(to, 'insertReplacementText'); await wait(3); },
    async compose(before, steps) {
      tell(CompositionEvent, 'compositionstart', { data: '' });
      for (const one of steps) { key(); tell(CompositionEvent, 'compositionupdate', { data: one }); put(before + one, 'insertCompositionText', one); up(); await wait(3); }
      tell(CompositionEvent, 'compositionend', { data: steps.at(-1) });
      await wait(3);
    },
    async press(name, keyCode) { key(name, keyCode); up(name, keyCode); await wait(3); },
    value: () => field().value,
  };
}
/** What a program has that takes one letter back for each DEL. */
function program(typed) {
  const cutter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let line = '';
  for (const text of typed) for (const { segment } of cutter.segment(text)) line = segment === '\x7f' ? [...cutter.segment(line)].slice(0, -1).map((one) => one.segment).join('') : line + segment;
  return line;
}
async function terminal(options) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'], ...options });
  const p = await context.newPage();
  const wrong = [];
  p.on('pageerror', (error) => wrong.push(error.stack));
  await p.goto(server.address);
  await p.waitForFunction('window.os');
  await p.evaluate(play);
  const { program: id } = await p.evaluate(() => act('open', { app: 'terminal' }));
  await p.waitForTimeout(200);
  if (options?.hasTouch) await p.locator('.xterm-screen').tap(); else await p.locator('.xterm-screen').click();
  await p.waitForFunction(() => document.activeElement.className === 'xterm-helper-textarea');
  await p.evaluate(() => os.programs.typed.splice(0));
  p.id = id;
  p.typed = () => p.evaluate(() => os.programs.typed.splice(0).map((one) => one[1]));
  p.all = async () => (await p.typed()).join('');
  p.play = (name, ...rest) => p.evaluate(([a, b]) => keys[a](...b), [name, rest]);
  p.done = async () => { assert.deepEqual(wrong, []); await context.close(); };
  return p;
}

test('a keyboard that changes what it has typed already', async () => {
  const p = await terminal(PHONE);
  for (const late of [0, 25]) {
    await p.play('type', 'Hi Claude, youre', late);
    await p.play('change', 'Hi Claude, you’re', late);
    assert.equal(await p.all(), 'Hi Claude, youre\x7f\x7f’re');
    await p.play('type', ' running', late);
    assert.equal(await p.all(), ' running', 'nothing comes twice');
    await p.play('alone', 'Ho Claude');
    assert.equal(await p.all(), `${'\x7f'.repeat(24)}o Claude`, 'with no key at all');
    await p.play('change', 'Ho Claud', late);
    assert.equal(await p.all(), '\x7f');
    await p.play('press', 'Enter', 13);
    await p.play('type', 'ls', late);
    await p.play('press', 'Enter', 13);
    await p.play('type', 'ls', late);
    assert.equal(await p.all(), '\rls\rls', 'nothing is lost after an Enter');
    await p.play('press', 'Enter', 13); await p.typed();
  }
  await p.done();
});

test('a keyboard that composes, and takes a word up again', async () => {
  const p = await terminal(PHONE);
  await p.play('compose', '', ['H', 'Hi']);
  await p.play('type', ' ');
  await p.play('compose', 'Hi ', ['y', 'yo', 'you', 'youre']);
  assert.equal(await p.all(), 'Hi youre');
  await p.play('compose', 'Hi ', ['youre', 'you’re', 'you’re a']);
  assert.equal(await p.all(), '\x7f\x7f’re a');
  assert.equal(await p.play('value'), 'Hi you’re a');
  assert.equal(await p.locator('.composition-view').isVisible(), false, 'the program shows it already');
  // An Enter in the middle of a word.
  await p.evaluate(async () => { document.activeElement.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' })); document.activeElement.value += ' b'; document.activeElement.dispatchEvent(new InputEvent('input', { bubbles: true, data: ' b', inputType: 'insertCompositionText' })); await keys.press('Enter', 13); document.activeElement.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: ' b' })); });
  await p.waitForTimeout(150);
  assert.equal(await p.all(), ' b\r');
  await p.done();
});

test('one DEL is one letter for the person', async () => {
  const p = await terminal(PHONE);
  const steps = ['Grüße 👍🏽', `Grüße ${FAMILY}`, 'Grüße 🇩🇪🇫🇷', 'Grüße 🇩🇪é', 'Grüße 🇩🇪e', 'Größe 日本', '👋🏽 Größe'];
  const got = [];
  for (const one of steps) { await p.play('change', one); got.push(...await p.typed()); assert.equal(program(got), one); }
  await p.play('press', 'Enter', 13); await p.typed();
  await p.play('change', `a${FAMILY}`); await p.play('change', 'a');
  assert.equal(await p.all(), `a${FAMILY}\x7f`);
  await p.done();
});

test('what begins anew, and deleting when nothing is left', async () => {
  const p = await terminal(PHONE);
  const row = (name) => p.locator('.desktop-keys:visible').getByRole('button', { name: new RegExp(`^${name}: `) }).tap();
  for (const [name, code] of [['Left', '\x1b[D'], ['Tab', '\t'], ['Esc', '\x1b']]) {
    await p.play('type', 'one'); await row(name);
    assert.equal(await p.play('value'), '');
    await p.play('type', 'two'); await p.play('change', 'x');
    assert.equal(await p.all(), `one${code}two\x7f\x7f\x7fx`, name);
    await p.play('press', 'Enter', 13); await p.typed();
  }
  await p.play('type', 'one'); await p.evaluate((id) => os.programs.type(id, 'AI'), p.id);
  await p.play('type', 'two'); await p.play('change', '');
  assert.equal(await p.all(), 'oneAItwo\x7f\x7f\x7f', 'never more than was typed since');
  await p.play('type', 'one'); await row('Ctrl'); await p.play('type', 'c'); await p.play('type', 'd');
  assert.equal(await p.all(), 'one\x03d');
  await p.evaluate(() => navigator.clipboard.writeText('from there')); await row('Paste'); await p.waitForTimeout(80);
  await p.play('type', 'e'); await p.play('change', '');
  assert.equal(await p.all(), 'from theree\x7f');
  // Three ways of saying that something is to be deleted while the field is empty.
  await p.play('press', 'Backspace', 8);
  await p.play('press', 'Backspace', 229);
  await p.waitForTimeout(80);
  await p.evaluate(() => { keys.key(); document.activeElement.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' })); });
  await p.waitForTimeout(150);
  assert.equal(await p.all(), '\x7f\x7f\x7f');
  // The real key: three letters in the field, and two presses more.
  await p.play('type', 'abc');
  for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace');
  assert.equal(await p.all(), 'abc\x7f\x7f\x7f\x7f\x7f');
  // An Enter that comes as a letter, and several lines from the keyboard's own clipboard.
  await p.play('type', 'ls\n'); await p.play('type', 'b'); await p.play('change', 'b\nc\nd');
  assert.equal(await p.all(), 'ls\rb\rc\rd');
  await p.done();
});

test('the browser’s own composing, on a phone and on a computer', async () => {
  for (const phone of [true, false]) {
    const p = await terminal(phone ? PHONE : {});
    const client = await p.context().newCDPSession(p);
    const compose = (text, more = {}) => client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, ...more });
    const finish = (text) => client.send('Input.insertText', { text });
    await compose('に'); await compose('にほん');
    if (!phone) {
      assert.equal(await p.all(), '', 'nothing goes before the word is finished');
      assert.equal(await p.locator('.composition-view').innerText(), 'にほん');
    }
    await compose('日本'); await finish('日本'); await p.waitForTimeout(120);
    const got = await p.typed();
    if (!phone) assert.deepEqual(got, ['日本']);
    assert.equal(program(got), '日本');
    await compose('語'); await finish('語'); await p.waitForTimeout(120);
    assert.equal(program([...got, ...await p.typed()]), '日本語');
    if (phone) {
      await compose('誤', { replacementStart: 2, replacementEnd: 3 }); await finish('誤'); await p.waitForTimeout(120);
      assert.equal(await p.all(), '\x7f誤', 'a word is taken up again');
    }
    await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
    assert.equal(await p.all(), '\x7f\x7f');
    await finish('👍🏽'); await p.keyboard.press('Enter'); await finish('x');
    assert.equal(await p.all(), '👍🏽\rx');
    await p.done();
  }
});

test('selecting text on a phone types nothing, and nothing is lost after it', async () => {
  const p = await terminal(PHONE);
  await p.evaluate((id) => os.programs.print(id, '\x1b[2J\x1b[Hxylophone'), p.id); await p.waitForTimeout(80);
  await p.play('type', 'ab'); await p.typed();
  const box = await p.locator('.xterm-screen').boundingBox();
  await p.mouse.dblclick(box.x + 20, box.y + 8); await p.waitForTimeout(80);
  await p.evaluate(() => { keys.key(); }); await p.waitForTimeout(150);
  assert.equal(await p.all(), '');
  await p.play('change', 'x'); await p.play('change', '');
  assert.equal(await p.all(), 'x\x7f');
  await p.done();
});

test('real keys stay as they were', async () => {
  const p = await terminal();
  await p.keyboard.type('Ab 1é"Z'); await p.keyboard.press('Shift+A'); await p.waitForTimeout(150);
  assert.equal(await p.all(), 'Ab 1é"ZA');
  for (const [key, code] of [['ArrowUp', '\x1b[A'], ['Control+a', '\x01'], ['Alt+b', '\x1bb'], ['Backspace', '\x7f'], ['Delete', '\x1b[3~'], ['Tab', '\t'], ['Enter', '\r']]) { await p.keyboard.press(key); assert.equal(await p.all(), code, key); }
  assert.equal(await p.play('value'), '');
  // The browser's own menu gets the selected text through the field. That was never typed.
  await p.evaluate((id) => os.programs.print(id, '\x1b[2J\x1b[Hxylophone'), p.id); await p.waitForTimeout(80);
  const box = await p.locator('.xterm-screen').boundingBox();
  await p.mouse.dblclick(box.x + 20, box.y + 8); await p.mouse.click(box.x + 20, box.y + 8, { button: 'right' }); await p.waitForTimeout(80);
  assert.equal(await p.play('value'), 'xylophone');
  await p.context().newCDPSession(p).then((client) => client.send('Input.insertText', { text: 'x' })); await p.keyboard.press('Backspace');
  assert.equal(await p.all(), 'x\x7f');
  await p.done();
});
