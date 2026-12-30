// Tries Files in a real browser, with a stand-in runtime in memory: `node test/files.browser.js`.
// The real runtime is another part's, and isn't tried here.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os_ from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from './stand-in/serve.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const { address, close } = await serve();
const browser = await chromium.launch();
const only = process.argv[2];
let bad = 0;

const read = (page, path) => page.evaluate(async (p) => { try { return new TextDecoder().decode(await os.runtime.files.read(p)); } catch (e) { return e.code; } }, path);
const write = (page, path, text) => page.evaluate(([p, t]) => os.runtime.files.write(p, t), [path, text]);
const act = (page, name, input, from) => page.evaluate(([n, i, f]) => os.controls.do(n, i, f), [name, input, from]);
const booted = async (page) => { await page.waitForFunction('window.booted || window.failed', null, { timeout: 15000 }); assert.equal(await page.evaluate('window.failed'), undefined); };
const go = async (page, where = '') => { await page.goto(`${address}/${where}`); await booted(page); };
const files = (page, about) => page.evaluate((a) => os.desktop.open({ screen: 'files', about: a }), about);
const list = (page) => page.evaluate(() => os.files.workspaces.list());
const card = (page) => page.locator('.files-card');

const waiting = [];
const test = (...one) => { if (!only || one[0].includes(only)) waiting.push(one); };
async function run(name, fn, options = {}) {
  const { disk, ...more } = options;
  const about = { acceptDownloads: true, viewport: { width: 960, height: 660 }, ...more };
  // Only on a real disk does Chrome count at once what was deleted.
  const profile = disk ? fs.mkdtempSync(path.join(os_.tmpdir(), 'files-disk-')) : null;
  const context = profile ? await chromium.launchPersistentContext(profile, about) : await browser.newContext(about);
  const tab = async () => { const page = await context.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => { console.log('  page:', e.message); bad++; }); page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('  console:', m.text()); }); return page; };
  const start = Date.now();
  try { await fn(await tab(), tab, context); console.log(`ok  ${name} (${Date.now() - start} ms)`); } catch (error) { bad++; console.log(`BAD ${name}\n`, error); } finally { await context.close(); if (profile) fs.rmSync(profile, { recursive: true, force: true }); }
}

test('comes back after a reload', async (page) => {
  await go(page);
  assert.deepEqual(await page.evaluate('window.came'), { welcome: true, strange: false });
  assert.match(page.url(), /\?workspace=\w+/);
  await write(page, '/home/me/.hidden/build/node_modules/a.js', 'one');
  await page.evaluate(() => { os.runtime.nodes().set('/home/me/link', { link: '.hidden' }); os.records.setValue('chat', { hello: 'there' }); });
  await page.waitForFunction(() => os.files.state().saved === 'saving');
  await page.waitForFunction(() => os.files.state().saved === 'saved', null, { timeout: 4000 });
  await write(page, '/home/me/quick.txt', 'hidden'); // not saved yet, so save() has to
  await page.evaluate(() => os.files.save());
  await page.reload(); await booted(page);
  assert.equal(await read(page, '/home/me/link/build/node_modules/a.js'), 'one');
  assert.equal(await read(page, '/home/me/quick.txt'), 'hidden');
  assert.deepEqual(await page.evaluate(() => [window.came, os.records.value('chat'), os.records.get('apps', 'hello').name]), [{ welcome: false, strange: false }, { hello: 'there' }, 'Hello']);
  // a restart: the records stay as they are, the files come from the last save
  await page.evaluate(async () => { await os.files.save(); await os.runtime.stop(); await os.runtime.start({}); await os.files.loadFiles(); await os.files.startSaving(); });
  assert.equal(await read(page, '/home/me/quick.txt'), 'hidden');
});

test('nothing is saved before startSaving, and half a save changes nothing', async (page) => {
  await go(page);
  await write(page, '/home/me/a.txt', 'good'); await page.evaluate(() => os.files.save());
  await page.evaluate(async () => { await os.runtime.stop(); await os.runtime.start({}); await os.files.loadFiles(); await os.runtime.files.remove('/home/me/a.txt'); await os.files.save(); });
  await page.reload(); await booted(page);
  assert.equal(await read(page, '/home/me/a.txt'), 'good');
  await write(page, '/home/me/a.txt', 'worse');
  await page.evaluate(() => { os.runtime.broken = 'Array buffer allocation failed'; });
  const why = await page.evaluate(() => os.files.save().catch((e) => [e.code, e.message]));
  assert.deepEqual(why, ['failed', 'It couldn\'t be saved. Array buffer allocation failed']);
  const state = await page.evaluate(() => [os.files.state().saved, os.files.state().why, os.desktop.notices.length]);
  assert.deepEqual(state, ['not saved', 'Array buffer allocation failed', 0]); // the notice is Desktop's, from state()
  await page.reload(); await booted(page);
  assert.equal(await read(page, '/home/me/a.txt'), 'good');
});

test('only what is new is written', async (page) => {
  await go(page);
  const count = () => page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('harbour-os-3-files'); q.onsuccess = () => r(q.result); }); const keys = await new Promise((r) => { const q = db.transaction('pieces').objectStore('pieces').getAllKeys(); q.onsuccess = () => r(q.result); }); db.close(); return keys.map((k) => k[1]); });
  await page.evaluate(async () => { const b = new Uint8Array(20e6); for (let i = 0; i < b.length; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(i + 65536, b.length))); await os.runtime.files.write('/home/me/node_modules/big', b); await os.runtime.files.write('/home/me/a.txt', '1'); await os.files.save(); });
  const before = await count();
  const ms = await page.evaluate(async () => { await os.runtime.files.write('/home/me/a.txt', '22'); const t = performance.now(); await os.files.save(); return performance.now() - t; });
  const after = await count();
  assert.ok(before.length > 4 && after.length === before.length, `${before.length} ${after.length}`);
  assert.equal(after.filter((k) => !before.includes(k)).length, 2); // the list at the front, and the piece with a.txt
  assert.ok(ms < 150, `took ${ms}`);
});

test('read, write and delete', async (page) => {
  await go(page);
  const ai = { by: 'assistant', name: 'Assistant' };
  const bin = async () => (await act(page, 'read_file', { path: '/home/me/.harbour-bin' })).items?.length ?? 0;
  assert.deepEqual(await act(page, 'write_file', { path: 'notes/a.txt', text: 'one\r\n' }, ai), { ok: true });
  assert.deepEqual(await act(page, 'read_file', { path: '/home/me/notes/a.txt' }), { ok: true, text: 'one\r\n' });
  assert.deepEqual(await act(page, 'read_file', { path: '~/notes' }), { ok: true, items: [{ name: 'a.txt', folder: false }] });
  await act(page, 'write_file', { path: 'notes/a.txt', text: 'two' }, ai); assert.equal(await bin(), 0);
  await act(page, 'write_file', { path: 'notes/a.txt', text: 'three' }, { by: 'outside', name: 'Claude' }); assert.equal(await bin(), 2);
  await write(page, '/home/me/notes/a.txt', 'by a program');
  await act(page, 'write_file', { path: 'notes/a.txt', text: 'four' }, { by: 'outside', name: 'Claude' }); assert.equal(await bin(), 4);
  assert.deepEqual(await act(page, 'delete_file', { path: 'notes' }, ai), { ok: true });
  assert.equal(await read(page, '/home/me/notes/a.txt'), 'ENOENT');
  const gone = await act(page, 'read_file', { path: 'notse/a.txt' });
  assert.equal(gone.code, 'not_found'); assert.match(gone.message, /In `\/home\/me` there are: \.harbour-bin/);
  for (const [name, path, code] of [['read_file', '/etc/passwd', 'bad_input'], ['delete_file', '/home/me', 'not_allowed'], ['delete_file', '.harbour-os', 'not_allowed'], ['write_file', '.harbour-bin', 'bad_input'], ['delete_file', 'nope', 'not_found']]) assert.equal((await act(page, name, { path, text: '' })).code, code, `${name} ${path}`);
  await page.evaluate(() => os.runtime.files.write('/home/me/x.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1])));
  assert.match((await act(page, 'read_file', { path: 'x.png' })).message, /A PNG picture, 6 bytes/);
});

test('the screen: edit, save, change by a program, conflict', async (page) => {
  await go(page);
  await write(page, '/home/me/src/main.js', 'let a = 1;\r\nlet b = 2;\r\n'); await write(page, '/home/me/b.txt', 'b');
  await files(page);
  await page.getByRole('button', { name: 'src' , exact: true }).click();
  await page.getByRole('button', { name: 'main.js', exact: true }).click();
  const text = page.locator('.files-text');
  assert.equal(await text.inputValue(), 'let a = 1;\nlet b = 2;\n');
  // Not by a key: which one goes to the end differs from system to system.
  const toEnd = () => text.evaluate((t) => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
  assert.ok(await page.locator('.files-save').isDisabled());
  await write(page, '/home/me/src/main.js', 'let a = 3;\r\n');
  await page.waitForFunction(() => document.querySelector('.files-text').value === 'let a = 3;\n');
  await write(page, '/home/me/src/new.js', ''); await page.getByRole('button', { name: 'new.js', exact: true }).waitFor();
  await page.evaluate(() => os.files.save()); // and what is typed next isn't in any save
  await toEnd(); await page.keyboard.type('more');
  assert.equal(await page.locator('.files-row.files-typed').count(), 1);
  await page.waitForTimeout(100);
  await page.reload(); await booted(page); await files(page);
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === 'let a = 3;\nmore');
  await text.press('Control+s'); await page.waitForFunction(() => document.querySelector('.files-save').disabled);
  assert.equal(await read(page, '/home/me/src/main.js'), 'let a = 3;\r\nmore');
  assert.deepEqual(await page.evaluate(() => os.controls.log.at(-1)[2]), { by: 'person' });
  // a program changes it
  await toEnd(); await page.keyboard.type('!');
  await write(page, '/home/me/src/main.js', 'theirs');
  await page.getByRole('button', { name: 'Keep what I typed' }).click();
  await page.waitForFunction(() => document.querySelector('.files-save').disabled);
  assert.equal(await read(page, '/home/me/src/main.js'), 'let a = 3;\r\nmore!');
  await toEnd(); await page.keyboard.type('?');
  await write(page, '/home/me/src/main.js', 'theirs again');
  await page.getByRole('button', { name: 'Keep the program\'s' }).click();
  await page.waitForFunction(() => document.querySelector('.files-text').value === 'theirs again');
  await page.waitForFunction(() => document.querySelector('.files-count').textContent === '2');
  // changed at the very moment of saving
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await toEnd(); await page.keyboard.type('x');
  await page.evaluate(() => { os.runtime.files.write('/home/me/src/main.js', 'just now'); document.querySelector('.files-save').click(); });
  await page.getByRole('button', { name: 'Keep what I typed' }).waitFor();
  assert.equal(await read(page, '/home/me/src/main.js'), 'just now');
  // closed meanwhile, and the other file
  await page.evaluate(() => os.desktop.close()); await files(page, '/home/me/b.txt');
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === 'b');
});

test('the screen: new, rename, delete, bin, upload, download, keys', async (page) => {
  await go(page); await files(page);
  await page.getByRole('button', { name: 'New folder' }).click(); await page.keyboard.type('docs'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'docs', exact: true }).waitFor();
  await page.getByRole('button', { name: 'New file' }).click(); await page.keyboard.type('a/b'); await page.keyboard.press('Enter');
  await page.getByText('A name can\'t have a / in it.').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('todo.md'); await page.keyboard.press('Enter');
  await page.locator('.files-text').waitFor(); await page.waitForFunction(() => document.activeElement.classList.contains('files-text'));
  await page.keyboard.type('- a'); await page.keyboard.press('Tab'); await page.keyboard.press('Control+s');
  await page.waitForFunction(() => document.querySelector('.files-save').disabled);
  assert.equal(await read(page, '/home/me/docs/todo.md'), '- a  ');
  await page.locator('.files-main').getByRole('button', { name: 'Rename' }).click(); await page.keyboard.type('done'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'done.md', exact: true }).waitFor();
  const down = page.waitForEvent('download'); await page.locator('.files-main').getByRole('button', { name: 'Download' }).click();
  assert.equal((await down).suggestedFilename(), 'done.md');
  await page.locator('.files-main').getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Put it back' }).click(); await page.getByText('docs/done.md is back.').waitFor();
  assert.equal(await read(page, '/home/me/docs/done.md'), '- a  ');
  await page.locator('.files-name[tabindex="0"]').focus(); await page.keyboard.press('Home'); await page.keyboard.press('Delete');
  await page.getByText('docs is in the bin.').waitFor();
  await page.locator('.files-bin').click(); await page.getByText('Deleted on').waitFor();
  await page.getByRole('button', { name: 'Put docs back' }).click(); await page.getByRole('button', { name: 'docs', exact: true }).waitFor();
  await page.locator('input[type=file]').setInputFiles([{ name: 'docs', mimeType: '', buffer: Buffer.from('x') }, { name: 'p.bin', mimeType: '', buffer: Buffer.from([0, 255, 1]) }]);
  await page.getByRole('button', { name: 'Keep both' }).click(); await page.getByText('2 files are in').waitFor();
  assert.deepEqual((await act(page, 'read_file', { path: '' })).items.map((i) => i.name), ['.harbour-bin', 'docs', 'docs 2', 'p.bin']);
  // a folder as a .zip, and files dropped onto a folder
  await page.locator('.files-row[data-path="/home/me/docs"]').click({ button: 'right' });
  const zip = page.waitForEvent('download'); await page.getByRole('menuitem', { name: 'Download as .zip' }).click(); assert.equal((await zip).suggestedFilename(), 'docs.zip');
  await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['dropped'], 'drop.txt')); for (const type of ['dragover', 'drop']) document.querySelector('.files-row[data-path="/home/me/docs"]').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: d })); });
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === 'dropped');
  assert.equal(await read(page, '/home/me/docs/drop.txt'), 'dropped');
  // 31 days later
  await page.evaluate(async () => { await os.runtime.files.write('/home/me/.harbour-bin/1.json', JSON.stringify({ path: '/home/me/old', at: Date.now() - 31 * 864e5 })); await os.runtime.files.write('/home/me/.harbour-bin/1/old', 'x'); await os.files.save(); });
  await page.reload(); await booted(page); await page.waitForTimeout(200);
  assert.equal(await read(page, '/home/me/.harbour-bin/1/old'), 'ENOENT');
});

test('one tab at a time', async (one, tab) => {
  await go(one); await write(one, '/home/me/a.txt', 'from one');
  const two = await tab(); await two.goto(one.url());
  await card(two).getByText('My workspace is open in another tab').waitFor({ timeout: 1000 });
  await one.evaluate(() => { os.programs.wait = 1500; });
  await two.getByRole('button', { name: 'Take over' }).click();
  await two.getByText('It is stopping its programs').waitFor({ timeout: 1400 });
  await booted(two);
  assert.equal(await read(two, '/home/me/a.txt'), 'from one');
  await one.getByText('My workspace is now open in another tab').waitFor();
  assert.deepEqual(await one.evaluate(() => os.programs.calls.at(-1)), 'stopAll');
  assert.equal(await one.evaluate(() => os.files.save().catch((e) => e.code)), 'ended');
  assert.equal((await list(two))[0].open, 'here');
  // back again, and then the other tab is closed while the card is there
  await one.getByRole('button', { name: 'Open it here again' }).click(); await card(one).getByText('is open in another').waitFor();
  await two.reload(); await booted(two); // reloading doesn't lose it to the one that waits
  await two.close(); await one.getByRole('button', { name: 'Open it here' }).click(); await booted(one);
});

test('take over anyway', async (one, tab) => {
  await go(one); await write(one, '/home/me/a.txt', 'good'); await one.evaluate(() => os.files.save());
  await one.evaluate(() => { os.programs.stopAll = () => new Promise(() => {}); });
  // asleep: it hears nothing, and later wakes up and saves
  const cdp = await one.context().newCDPSession(one); await cdp.send('Debugger.enable'); await cdp.send('Debugger.pause'); one.evaluate(() => 1).catch(() => {});
  const two = await tab(); await two.goto(one.url());
  await two.getByRole('button', { name: 'Take over' }).click({ timeout: 4000 });
  const start = Date.now(); await two.getByRole('button', { name: 'Take over anyway' }).click(); assert.ok(Date.now() - start > 4000 && Date.now() - start < 7000, String(Date.now() - start));
  await booted(two); assert.equal(await read(two, '/home/me/a.txt'), 'good');
  await cdp.send('Debugger.disable'); await cdp.detach();
  await one.evaluate(async () => { await os.runtime.files.write('/home/me/a.txt', 'bad').catch(() => {}); await os.files.save().catch(() => {}); });
  await one.getByText('didn\'t answer').waitFor();
  await two.reload(); await booted(two); assert.equal(await read(two, '/home/me/a.txt'), 'good');
});

// The tab has begun to let go, then it freezes, and the other one takes the workspace away.
test('a tab that freezes while it lets go says what isn\'t saved, and hands it out', async (one, tab) => {
  await go(one); await one.evaluate(() => os.files.save());
  await one.evaluate(() => { os.programs.wait = 2500; });
  await write(one, '/home/me/open.txt', 'as saved'); await one.evaluate(() => os.files.save());
  await files(one, '/home/me/open.txt'); await one.locator('.files-text').waitFor();
  await write(one, '/home/me/before.txt', 'written before it froze');
  await one.evaluate(() => { os.runtime.realSave = os.runtime.save; os.runtime.save = () => new Promise(() => {}); });
  const two = await tab(); await two.goto(one.url());
  await two.getByRole('button', { name: 'Take over' }).click();
  await one.getByText('Another tab is taking over').waitFor();
  await one.evaluate(() => { os.runtime.save = os.runtime.realSave; });
  const cdp = await one.context().newCDPSession(one); await cdp.send('Debugger.enable'); await cdp.send('Debugger.pause'); one.evaluate(() => 1).catch(() => {});
  await two.getByRole('button', { name: 'Take over anyway' }).click(); await booted(two);
  await cdp.send('Debugger.disable'); await cdp.detach();
  await one.getByText('These changes aren\'t saved: before.txt.').waitFor();
  await one.waitForTimeout(3000); // the letting go ends by now, and must not say otherwise
  assert.doesNotMatch(await card(one).innerText(), /saved everything/);
  const down = one.waitForEvent('download'); await one.getByRole('button', { name: 'Download what isn\'t saved' }).click();
  assert.deepEqual(execFileSync('unzip', ['-Z1', await (await down).path()]).toString().trim().split('\n'), ['before.txt']);
  assert.equal(await one.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
  assert.equal(await read(two, '/home/me/before.txt'), 'ENOENT');
  // Nothing that is typed here afterwards is kept either.
  await one.evaluate(() => { const t = document.querySelector('.files-text'); t.value = 'typed after it was taken'; t.dispatchEvent(new Event('input', { bubbles: true })); });
  await one.waitForTimeout(500);
  assert.equal(await two.evaluate(() => new Promise((done) => { indexedDB.open('harbour-os-3-files').onsuccess = (e) => { e.target.result.transaction('drafts').objectStore('drafts').count().onsuccess = (q) => { e.target.result.close(); done(q.target.result); }; }; })), 0);
  assert.deepEqual(await one.evaluate(() => os.files.state().typed), ['/home/me/open.txt']); // it was typed, and isn't kept
});

// Listing the files takes a program. It may not run when there is no room.
for (const how of ['fails', 'never answers']) test(`what isn't saved is named and handed out though the listing ${how}`, async (page) => {
  await go(page); await write(page, '/home/me/old.txt', 'old'); await page.evaluate(() => os.files.save());
  await page.evaluate((how) => {
    const run = os.runtime.run;
    os.runtime.run = (about) => (about.command !== 'node' ? run(about) : how === 'fails' ? Promise.reject(new Error('no room')) : new Promise(() => {}));
    os.runtime.broken = new DOMException('full', 'QuotaExceededError');
  }, how);
  await write(page, '/home/me/pictures/new.bin', 'new');
  await page.waitForFunction(() => os.files.state().saved === 'not saved', null, { timeout: 30000 });
  assert.deepEqual((await page.evaluate(() => os.files.state().unsaved.files)).sort(), ['/home/me/old.txt', '/home/me/pictures/new.bin']);
  const down = page.waitForEvent('download', { timeout: 30000 }); await page.evaluate(() => os.files.downloadUnsaved());
  assert.deepEqual(execFileSync('unzip', ['-Z1', await (await down).path()]).toString().trim().split('\n').sort(), ['old.txt', 'pictures/new.bin']);
  assert.match((await page.evaluate(() => os.desktop.notices.map((n) => n.text))).join(), /couldn't be found out/);
  // And if not even that works, it says so.
  await page.evaluate(() => { os.runtime.files.list = () => Promise.reject(new Error('gone')); });
  assert.equal(await page.evaluate(() => os.files.downloadUnsaved().catch((e) => e.code)), 'failed');
  assert.match((await page.evaluate(() => os.desktop.notices.at(-1).text)), /couldn't be downloaded/);
});

test('a tab that can\'t save keeps the workspace', async (one, tab) => {
  await go(one); await one.evaluate(() => { os.runtime.broken = new DOMException('full', 'QuotaExceededError'); });
  const two = await tab(); await two.goto(one.url());
  await two.getByRole('button', { name: 'Take over' }).click(); await two.getByText('couldn\'t save').waitFor(); await two.getByText('There is no room').waitFor();
  assert.equal(await card(one).count(), 0); assert.deepEqual(await one.evaluate(() => os.programs.calls.at(-1)), ['bringBack', { start: true }]);
  await one.evaluate(() => { os.runtime.broken = null; });
  await two.getByRole('button', { name: 'Try again' }).click(); await booted(two);
});

test('workspaces', async (page, tab) => {
  await go(page); await write(page, '/home/me/a.txt', 'first');
  const first = (await list(page))[0].id;
  assert.equal(await page.evaluate(() => os.files.workspaces.make(' my  Workspace').catch((e) => e.message)), 'There is already a workspace called "my Workspace".');
  await Promise.all([page.waitForURL((u) => !u.href.includes(first)), page.evaluate(() => { window.booted = false; os.files.workspaces.make('Garden'); })]); await booted(page);
  assert.deepEqual(await page.evaluate(() => [window.came, os.files.workspace.name]), [{ welcome: false, strange: false }, 'Garden']);
  assert.equal(await read(page, '/home/me/a.txt'), 'ENOENT');
  const all = await list(page);
  assert.deepEqual(all.map((w) => [w.name, w.files, w.apps, w.open, w.bytes > 0]), [['My workspace', 1, ['Hello'], null, true], ['Garden', 0, all[1].apps, 'here', all[1].bytes > 0]]);
  const two = await tab(); await go(two, `?workspace=${first}`); assert.equal(await read(two, '/home/me/a.txt'), 'first');
  assert.equal((await list(page))[0].open, 'elsewhere');
  await page.evaluate((id) => os.files.workspaces.rename(id, 'Kitchen'), first);
  await two.waitForFunction(() => os.files.workspace.name === 'Kitchen');
  assert.equal(await page.evaluate((id) => os.files.workspaces.remove(id).catch((e) => e.code), first), 'not_allowed');
  await two.evaluate(() => os.files.save()); assert.equal((await list(page))[0].name, 'Kitchen');
  await two.close(); await page.evaluate((id) => os.files.workspaces.remove(id), first);
  assert.equal((await list(page)).length, 1); assert.deepEqual(await page.evaluate(() => os.permissions.dropped), [first]);
  await page.goto(`${address}/?workspace=${first}`);
  await card(page).getByText('isn\'t in this browser').waitFor(); assert.deepEqual(await page.evaluate(() => [os.files.workspace.missing, !!window.booted]), [first, false]);
  await card(page).getByRole('button', { name: 'Open Garden' }).click(); await booted(page); assert.equal(await page.evaluate(() => os.files.workspace.name), 'Garden');
});

test('erase', async (page, tab) => {
  await go(page); await write(page, '/home/me/a.txt', 'x');
  await Promise.all([page.waitForNavigation(), page.evaluate(() => { os.files.workspaces.make('Garden'); })]); await booted(page);
  const two = await tab(); await go(two, `?workspace=${(await list(page))[0].id}`);
  await Promise.all([page.waitForURL(/workspace=/, { waitUntil: 'load' }), page.waitForNavigation(), page.evaluate(() => { window.booted = false; os.files.workspaces.erase(); })]); await booted(page);
  await two.getByText('Everything was erased').waitFor();
  assert.deepEqual((await list(page)).map((w) => w.name), ['My workspace']); assert.equal(await page.evaluate(() => window.came.welcome), true);
});

test('the screen: what is hidden, what is not saved, and what a download is called', async (page) => {
  await go(page);
  for (const path of ['.env', 'list', 'other.txt', 'docs/.git/config']) await write(page, `/home/me/${path}`, 'x');
  await files(page);
  const rows = () => page.locator('.files-row').evaluateAll((all) => all.map((one) => one.dataset.path.slice(9)));
  const line = page.locator('.files-dots');
  await line.waitFor();
  assert.deepEqual(await rows(), ['docs', 'list', 'other.txt']);
  assert.match(await line.textContent(), /^Show \d hidden things?, there for programs$/);
  assert.equal(await page.locator('.files-tree > :last-child').getAttribute('class'), 'files-dots muted');
  await line.click();
  assert.ok((await rows()).includes('.env'));
  assert.match(await line.textContent(), /^Hide /);
  await line.click();
  assert.ok(!(await rows()).includes('.env'));
  // What was typed is counted until it is saved.
  const typed = () => page.evaluate(() => os.files.state().typed);
  await page.getByRole('button', { name: 'list', exact: true }).click();
  await page.locator('.files-text').fill('milk');
  assert.deepEqual(await typed(), ['/home/me/list']);
  await page.getByRole('button', { name: 'other.txt', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === 'x');
  await page.evaluate(() => os.files.show('/home/me/list'));
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === 'milk');
  await page.locator('.files-text').press('Control+s');
  await page.waitForFunction(() => !os.files.state().typed.length);
  const down = page.waitForEvent('download'); await page.locator('.files-main').getByRole('button', { name: 'Download' }).click();
  assert.equal((await down).suggestedFilename(), 'list.txt');
  assert.equal(await page.evaluate(() => os.desktop.notices.at(-1).text), 'Handed `list.txt` to this device');
});

test('the screen on a phone: Save alone, and the rest in words', async (page) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await go(page); await write(page, '/home/me/a.txt', 'x'); await files(page);
  await page.getByRole('button', { name: 'a.txt', exact: true }).click();
  const head = page.locator('.files-main > .files-head');
  await head.waitFor();
  assert.deepEqual(await head.locator('button:visible').evaluateAll((all) => all.map((one) => one.ariaLabel ?? one.textContent)), ['Back to the files', 'Save', 'More']);
  await head.getByRole('button', { name: 'More' }).click();
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Download', 'Rename', 'Don\'t wrap long lines', 'Move to the bin']);
  await page.getByRole('menuitem', { name: 'Move to the bin' }).click();
  await page.getByText('a.txt is in the bin.').waitFor();
});

test('download and bring back', async (page) => {
  await go(page);
  await page.evaluate(async () => {
    for (let i = 0; i < 300; i++) await os.runtime.files.write(`/home/me/many/f${i}`, `file ${i} `.repeat(20));
    await os.runtime.files.write('/home/me/run.sh', '#!/bin/sh'); os.runtime.nodes().get('/home/me/run.sh').run = true; await os.runtime.files.makeFolder('/home/me/deep'); os.runtime.nodes().set('/home/me/deep/link', { link: '../run.sh' });
    await os.runtime.files.makeFolder('/home/me/empty'); await os.runtime.files.write('/home/me/.harbour-os/bin/x', 'no');
    os.records.add('apps', { id: 'x', name: 'X', allowed: [{ id: 'github' }], settings: { KEY: { secret: true }, A: 'b' } }); os.records.setValue('chat', ['hi']);
  });
  const down = page.waitForEvent('download');
  const stages = await page.evaluate(async () => { const s = []; const r = await os.files.workspaces.download((t) => s.push(t)); return [s, r]; });
  assert.ok(stages[0].includes('Packed 301 of 301 files'), stages[0].join());
  const saved = await down; assert.match(saved.suggestedFilename(), /^My workspace \d{4}-\d\d-\d\d\.zip$/);
  const bytes = fs.readFileSync(await saved.path());
  const bring = (b, instead) => page.evaluate(async ([text, i]) => os.files.workspaces.bringBack(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]), { instead: i }).catch((e) => e.message), [b.toString('base64'), instead]);
  const harm = Buffer.from(bytes); harm[100] ^= 1;
  assert.match(await bring(harm), /damaged|can't be read/); assert.match(await bring(Buffer.from('nothing at all, really nothing')), /isn't a \.zip/);
  const first = (await list(page))[0].id;
  await write(page, '/home/me/many/f1', 'changed since');
  for (const instead of [false, true]) {
    await Promise.all([page.waitForNavigation(), bring(bytes, instead).catch(() => {})]); await booted(page);
    assert.deepEqual(await page.evaluate(() => [window.came, os.records.get('apps', 'x'), os.records.value('chat')]), [{ welcome: false, strange: true }, { id: 'x', name: 'X', allowed: [], settings: { A: 'b' } }, ['hi']]);
    await page.waitForFunction(() => os.files.state().saved === 'saved' && os.files.state().at);
    assert.equal(await read(page, '/home/me/deep/link'), '#!/bin/sh'); assert.equal(await read(page, '/home/me/.harbour-os/bin/x'), 'ENOENT'); assert.equal(await read(page, '/home/me/many/f1'), 'file 1 '.repeat(20));
    assert.ok(await page.evaluate(() => os.runtime.nodes().get('/home/me/run.sh').run && os.runtime.nodes().get('/home/me/empty').folder));
    await page.waitForFunction(async () => (await os.files.workspaces.list()).length === 2);
    assert.deepEqual((await list(page)).map((w) => [w.name, w.open]), [['My workspace', null], ['My workspace 2', 'here']]);
    assert.equal((await list(page))[0].id, first);
    await page.reload(); await booted(page); assert.deepEqual(await page.evaluate('window.came'), { welcome: false, strange: false });
  }
});

test('a copy of only one\'s own work, duplicate, and what was half brought back', async (page) => {
  await go(page);
  await page.evaluate(async () => {
    const put = (path, text) => os.runtime.files.write(`/home/me/${path}`, text);
    await put('p/package.json', '{}'); await put('p/node_modules/x.js', 'x');
    for (const [path, text] of [['index.js', 'code'], ['data.json', 'mine'], ['.harbour-app/code.txt', 'index.js\n.harbour-app/app.json']]) await put(`apps/g/${path}`, text);
    os.records.add('apps', { id: 'g', name: 'G', source: 'github:o/p', version: 'abc1234', settings: { KEY: { secret: true } }, allowed: [{ id: 'github' }] });
  });
  const [own, all] = await page.evaluate(async () => [await os.files.workspaces.whatIsIn({ kind: 'own' }), await os.files.workspaces.whatIsIn({ kind: 'all' })]);
  assert.deepEqual([all.files - own.files, [...own.left].sort(), own.apps, own.connect], [2, ['G', 'p'], ['Hello', 'G'], ['KEY of G']]);
  for (const what of [own, all]) assert.deepEqual([typeof what.files, typeof what.bytes, typeof what.leftBytes, [...what.apps, ...what.left, ...what.connect, ...what.keysIn].every((one) => typeof one === 'string')], ['number', 'number', 'number', true]);
  const down = page.waitForEvent('download');
  await page.evaluate(() => os.files.workspaces.download({ kind: 'own' }));
  const zipped = fs.readFileSync(await (await down).path()).toString('base64');
  const inside = await page.evaluate((text) => os.files.workspaces.read(new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))])), zipped);
  assert.deepEqual([inside.kind, inside.name, typeof inside.made, Math.abs(Date.now() - inside.made) < 60000, inside.files, [...inside.left].sort(), inside.apps], ['own', 'My workspace', 'number', true, own.files, ['G', 'p'], ['Hello', 'G']]);
  const copy = await page.evaluate(async () => (await os.files.workspaces.duplicate(os.files.workspace.id)).id);
  assert.match((await list(page)).find((w) => w.id === copy).name, / copy$/);
  const here = await page.evaluate(() => os.files.workspace.id);
  await page.evaluate((back) => new Promise((done) => { indexedDB.open('harbour-os-3-files').onsuccess = (e) => { e.target.result.transaction('workspaces', 'readwrite').objectStore('workspaces').put({ id: 'half', name: 'Half', made: 1, apps: [], zip: new Blob(['x']), tried: true, back, pieces: null }).onsuccess = () => { e.target.result.close(); done(); }; }; }), here);
  await go(page, '?workspace=half');
  assert.equal(await page.evaluate(() => os.files.workspace.id), here);
  assert.ok(!(await list(page)).some((w) => w.id === 'half'));
});

// How little room there is can be set in a real browser, so these are real `QuotaExceededError`s.
async function room(page, more) {
  const cdp = await page.context().newCDPSession(page);
  const { usage, origin } = await page.evaluate(async () => ({ usage: (await navigator.storage.estimate()).usage, origin: location.origin }));
  await cdp.send('Storage.overrideQuotaForOrigin', more === undefined ? { origin } : { origin, quotaSize: Math.round(usage + more) });
  // Chrome goes by what it last heard for half a minute, so less room counts only after that.
  if (more !== undefined) await page.waitForTimeout(31000);
}
const random = (page, path, mb) => page.evaluate(async ([p, n]) => { const b = new Uint8Array(n * 1e6); for (let i = 0; i < b.length; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(i + 65536, b.length))); await os.runtime.files.write(p, b); }, [path, mb]);
const state = (page) => page.evaluate(() => os.files.state());
const until = (page, saved) => page.waitForFunction((s) => os.files.state().saved === s, saved, { timeout: 30000 });
const notices = (page) => page.evaluate(() => os.desktop.notices.map((n) => n.text));
const length = (page, path) => page.evaluate(async (p) => { try { return (await os.runtime.files.read(p)).length; } catch (e) { return e.code; } }, path);
const H = '/home/me';
async function projects(page, mb) {
  await page.evaluate(() => { os.records.add('apps', { id: 'x', name: 'X', allowed: [], settings: { A: 'b' } }); });
  for (const folder of ['apps/x', 'own']) { await write(page, `${H}/${folder}/package.json`, '{}'); await write(page, `${H}/${folder}/package-lock.json`, '{"v":1}'); }
  await write(page, `${H}/apps/x/data.json`, 'mine');
  await random(page, `${H}/apps/x/node_modules/big.js`, mb);
  await random(page, `${H}/own/node_modules/dep.js`, 2);
  await random(page, `${H}/.npm/_cacache/c`, 1);
  await write(page, `${H}/loose/node_modules/kept.js`, 'no package.json beside it');
}

test('no room for packages: saved without them, and fetched afterwards', async (page) => {
  await go(page); await page.evaluate(() => os.files.save());
  await room(page, 20e6);
  await projects(page, 100);
  await write(page, `${H}/note.txt`, 'new note');
  await until(page, 'without packages');
  let now = await state(page);
  // the bytes are those of the runtime's Blobs, which say a little about each file besides
  assert.deepEqual(now.waits.map((w) => [w.folder.slice(9), w.app, Math.round(w.bytes / 1e6)]), [['.npm/_cacache', null, 1], ['apps/x/node_modules', 'x', 100], ['own/node_modules', null, 2]]);
  assert.ok(now.savedBytes < 1e5 && now.bytes > 103e6 && now.unsaved === null && now.why === null, JSON.stringify(now));
  assert.deepEqual(await notices(page), []); // Desktop says it, from state()
  await write(page, `${H}/note.txt`, 'changed');
  const ms = await page.evaluate(async () => { const t = performance.now(); await os.files.save(); return performance.now() - t; });
  assert.ok(ms < 300, `${ms}`);
  assert.deepEqual(await notices(page), []);
  await page.reload(); await booted(page);
  assert.equal(await read(page, `${H}/note.txt`), 'changed'); assert.equal(await read(page, `${H}/apps/x/data.json`), 'mine');
  assert.equal(await read(page, `${H}/loose/node_modules/kept.js`), 'no package.json beside it');
  assert.equal(await length(page, `${H}/apps/x/node_modules/big.js`), 'ENOENT');
  assert.deepEqual(await page.evaluate(() => os.records.get('apps', 'x').settings), { A: 'b' });
  await page.evaluate(() => os.files.save());
  now = await state(page);
  assert.deepEqual([now.saved, now.waits.map((w) => w.app)], ['without packages', ['x', null]]);
  assert.deepEqual(await notices(page), []);
  assert.equal(await page.evaluate(() => os.runtime.ran), undefined); // nothing is fetched by itself
  await room(page);
  await files(page);
  await page.getByText('Its packages weren\'t saved.').waitFor();
  assert.equal(await page.locator('.files-unfetched').count(), 1);
  await page.evaluate(() => { os.runtime.npm = async (folder, args, fs) => { await fs.write(`${folder}/node_modules/half.js`, 'x'); return { code: 1, said: 'npm error network is down' }; }; });
  await page.getByRole('button', { name: 'Fetch them' }).click();
  await page.getByText('network is down').waitFor();
  assert.equal(await length(page, `${H}/own/node_modules/half.js`), 'ENOENT');
  assert.equal((await state(page)).waits.length, 2);
  await page.evaluate(() => { os.runtime.npm = async (folder, args, fs) => { await fs.write(`${folder}/node_modules/dep.js`, 'again'); return { code: 0 }; }; });
  await page.getByRole('button', { name: 'Fetch them' }).click();
  await page.waitForFunction(() => !document.querySelector('.files-unfetched'));
  const stages = await page.evaluate(async () => { const s = []; await os.files.fetchAgain('/home/me/apps/x/node_modules', (t) => s.push(t)); return s; });
  assert.deepEqual(stages, ['Fetching its packages again', 'Fetching its packages again']);
  assert.deepEqual(await page.evaluate(() => os.runtime.ran), [[`${H}/own`, 'ci'], [`${H}/own`, 'ci'], [`${H}/apps/x`, 'ci']]);
  await until(page, 'saved');
  assert.equal(await read(page, `${H}/apps/x/data.json`), 'mine');
  await page.reload(); await booted(page);
  assert.equal(await read(page, `${H}/own/node_modules/dep.js`), 'again');
});

test('one save of everything is tried again', async (page) => {
  await go(page); await page.evaluate(() => os.files.save());
  await room(page, 8e6); await projects(page, 20); await until(page, 'without packages');
  await room(page);
  await write(page, `${H}/n`, '1'); await page.evaluate(() => os.files.save());
  assert.equal((await state(page)).saved, 'without packages'); // saves stay as they are
  await page.evaluate(() => os.files.tryAgain());
  assert.deepEqual([(await state(page)).saved, (await state(page)).waits], ['saved', []]);
  await room(page, 8e6); await random(page, `${H}/apps/x/node_modules/more.js`, 20); await until(page, 'without packages');
  await room(page);
  await page.evaluate(() => os.runtime.files.remove('/home/me/own/node_modules/dep.js').then(() => os.runtime.files.remove('/home/me/own/node_modules')));
  await until(page, 'saved');
});

test('the packages of the earlier save are given up first', async (page) => {
  await go(page); await projects(page, 30); await write(page, `${H}/old.txt`, 'old'); await page.evaluate(() => os.files.save());
  await room(page, 3e6);
  await random(page, `${H}/mine.bin`, 12);
  await page.waitForFunction(() => os.files.state().saved === 'without packages', null, { timeout: 30000 });
  await room(page); await page.reload(); await booted(page);
  assert.deepEqual([await length(page, `${H}/mine.bin`), await read(page, `${H}/old.txt`), await read(page, `${H}/apps/x/data.json`), await length(page, `${H}/apps/x/node_modules/big.js`)], [12e6, 'old', 'mine', 'ENOENT']);
}, { disk: true });

test('even somebody\'s own finds no room', async (page) => {
  await go(page); await projects(page, 10); await write(page, `${H}/kept.txt`, 'kept'); await page.evaluate(() => os.files.save());
  await room(page); await page.reload(); await booted(page); await page.evaluate(() => os.files.save());
  const good = (await state(page)).at;
  await room(page, 1e6);
  await random(page, `${H}/pictures/a.bin`, 40);
  await write(page, `${H}/new.txt`, 'new');
  await until(page, 'not saved');
  const now = await state(page);
  assert.match(now.why, /^There is no room/);
  assert.deepEqual([now.unsaved.files.sort(), now.unsaved.more], [[`${H}/new.txt`, `${H}/pictures/a.bin`], 0]);
  assert.ok(now.at >= good && now.savedBytes !== null && now.bytes > 40e6, JSON.stringify(now));
  for (let i = 0; i < 9; i++) await write(page, `${H}/many/f${i}`, 'x');
  await page.evaluate(() => os.files.tryAgain().catch(() => {}));
  const more = (await state(page)).unsaved;
  assert.deepEqual([more.files.length, more.more], [5, 6]);
  const down = page.waitForEvent('download'); await page.evaluate(() => os.files.downloadUnsaved());
  const zip = await down; assert.equal(zip.suggestedFilename(), 'My workspace not saved.zip');
  const names = execFileSync('unzip', ['-Z1', await zip.path()]).toString().trim().split('\n').sort();
  assert.deepEqual(names, [...Array.from({ length: 9 }, (_, i) => `many/f${i}`), 'new.txt', 'pictures/a.bin']);
  assert.equal(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true);
  await page.evaluate(() => { os.runtime.broken = new Error('The disk quota of the moon'); return os.files.save().catch(() => {}); });
  assert.equal((await state(page)).why, 'The disk quota of the moon');
  await page.evaluate(() => { os.runtime.broken = null; });
  await room(page);
  await page.evaluate(() => os.files.tryAgain());
  const after = await state(page);
  assert.deepEqual([after.saved, after.unsaved, after.why], ['saved', null, null]);
  assert.equal(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), false);
});

test('a fetch that is aborted stops, and leaves nothing half there', async (page) => {
  await go(page);
  // A project whose packages were left out, and an app from GitHub whose code was.
  await page.evaluate(async () => {
    const put = (path, text) => os.runtime.files.write(`/home/me/${path}`, text);
    await put('apps/x/package.json', '{}'); await put('apps/x/package-lock.json', '{}'); await put('apps/x/data.json', 'mine'); await put('apps/x/node_modules/a.js', 'a');
    await put('apps/g/data.json', 'mine'); await put('apps/g/.harbour-app/code.txt', 'index.js\nlib/deep/one.js\n.harbour-app/app.json\n');
    os.records.add('apps', { id: 'x', name: 'X', allowed: [], settings: {} });
    os.records.add('apps', { id: 'g', name: 'G', source: 'github:o/p', version: 'abc1234', settings: {}, allowed: [] });
    await os.files.save();
    const db = await new Promise((done) => { indexedDB.open('harbour-os-3-files').onsuccess = (e) => done(e.target.result); });
    const change = db.transaction('workspaces', 'readwrite');
    const table = change.objectStore('workspaces');
    table.get(os.files.workspace.id).onsuccess = (e) => table.put({ ...e.target.result, apart: [], waits: [{ folder: '/home/me/apps/g/node_modules', app: 'g', bytes: 1, code: 'abc1234' }, { folder: '/home/me/apps/x/node_modules', app: 'x', bytes: 1 }] });
    await new Promise((done) => { change.oncomplete = done; });
  });
  await page.reload(); await booted(page);
  assert.deepEqual(await page.evaluate(() => os.files.state().waits.map((one) => one.app)), ['g', 'x']);
  const out = await page.evaluate(async () => {
    const forever = new Promise(() => {});
    const tried = async (folder) => { try { await os.runtime.files.read(folder); return 'there'; } catch (e) { return e.code; } };
    const until = async (fn) => { while (!await fn()) await new Promise((done) => setTimeout(done, 20)); };
    const said = (promise) => promise.then(() => 'done', (e) => e.code);
    const fetch = (app, signal) => os.files.fetchAgain(`/home/me/apps/${app}/node_modules`, () => {}, { signal });
    os.runtime.npm = async (folder, args, fs) => { await fs.write(`${folder}/node_modules/half.js`, 'x'); return forever; };
    const result = {};

    const already = new AbortController(); already.abort();
    result.already = [await said(fetch('x', already.signal)), os.runtime.ran?.length ?? 0];

    // Two ask. The one who leaves stops waiting, and the fetch goes on for the other until that one leaves too.
    const one = new AbortController(), two = new AbortController();
    const first = said(fetch('x', one.signal)), second = said(fetch('x', two.signal));
    await until(async () => await tried('/home/me/apps/x/node_modules/half.js') === 'there');
    one.abort();
    result.first = [await first, [...os.runtime.forced ?? []], await tried('/home/me/apps/x/node_modules/half.js')];
    two.abort();
    result.second = [await second, [...os.runtime.forced], await tried('/home/me/apps/x/node_modules/half.js'), await tried('/home/me/apps/x/data.json')];

    // The code of an app: stopped in the middle of being put in.
    os.runtime.other = (command, args, folder, fs) => {
      if (command === 'git') return args[0] === 'clone' ? (fs.write(`${args.at(-1)}/index.js`, 'code'), { code: 0 }) : { code: 0 };
      if (command !== 'node' || args[0] !== '-e') return undefined;
      fs.write('/home/me/apps/g/index.js', 'code'); fs.write('/home/me/apps/g/lib/deep/one.js', 'ha');
      return forever;
    };
    const three = new AbortController();
    const third = said(fetch('g', three.signal));
    await until(async () => await tried('/home/me/apps/g/lib/deep/one.js') === 'there');
    three.abort();
    result.code = [await third, await tried('/home/me/apps/g/index.js'), await tried('/home/me/apps/g/lib'), await tried('/home/me/apps/g/data.json'), await tried('/home/me/apps/g/.harbour-app/code.txt'), await tried('/tmp/harbour-refetch-g/index.js')];
    result.waits = os.files.state().waits.map((one) => one.app);

    // And afterwards it can be fetched after all.
    os.runtime.npm = async (folder, args, fs) => { await fs.write(`${folder}/node_modules/a.js`, 'again'); return { code: 0 }; };
    result.again = [await said(fetch('x')), await tried('/home/me/apps/x/node_modules/a.js'), os.files.state().waits.map((one) => one.app)];
    return result;
  });
  assert.deepEqual(out, {
    already: ['ended', 0],
    first: ['ended', [], 'there'],
    second: ['ended', ['npm'], 'ENOENT', 'there'],
    code: ['ended', 'ENOENT', 'ENOENT', 'there', 'there', 'ENOENT'],
    waits: ['g', 'x'],
    again: ['done', 'there', ['g']],
  });
});

const mark = (page) => page.evaluate(() => [os.files.state().saved, os.files.state().typed.length]);
const wholes = async (page) => Object.fromEntries((await list(page)).map((one) => [one.open ?? one.name, one.whole]));
const closing = (page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

test('the list of workspaces says what the mark says, here and in another tab', async (page, tab) => {
  await go(page); await write(page, '/home/me/a.txt', 'a'); await page.evaluate(() => os.files.save());
  assert.deepEqual(await wholes(page), { here: true });
  await page.evaluate(() => { os.runtime.slow = 1500; });
  await write(page, '/home/me/a.txt', 'b');
  await page.waitForFunction(() => os.files.state().saved === 'saving');
  assert.deepEqual(await wholes(page), { here: false });
  await page.waitForFunction(() => os.files.state().saved === 'saved');
  assert.deepEqual(await wholes(page), { here: true });
  // the other tab has one of its own
  const { id } = await page.evaluate(() => os.files.workspaces.duplicate(os.files.workspace.id));
  const two = await tab(); await go(two, `?workspace=${id}`);
  await two.waitForFunction(() => os.files.state().saved === 'saved');
  assert.deepEqual(await wholes(page), { here: true, elsewhere: true });
  await two.evaluate(() => { os.runtime.broken = 'it broke'; return os.files.save().catch(() => {}); });
  assert.equal((await mark(two))[0], 'not saved');
  await page.waitForFunction(async () => (await os.files.workspaces.list()).find((one) => one.open === 'elsewhere').whole === false);
  await two.evaluate(() => { os.runtime.broken = null; return os.files.save(); });
  await page.waitForFunction(async () => (await os.files.workspaces.list()).find((one) => one.open === 'elsewhere').whole === true);
  // something typed and not saved, also after its tab is gone
  await write(two, '/home/me/t.txt', 't'); await files(two, '/home/me/t.txt'); await two.locator('.files-text').fill('typed'); await two.evaluate(() => os.files.save());
  await two.close();
  await page.waitForFunction(async () => (await os.files.workspaces.list()).every((one) => !one.open || one.open === 'here'));
  assert.equal((await list(page)).find((one) => one.open !== 'here').whole, false);
});

test('closing asks while something typed can\'t be kept', async (page) => {
  await go(page); await write(page, '/home/me/t.txt', 't'); await page.evaluate(() => os.files.save());
  await files(page, '/home/me/t.txt'); await page.locator('.files-text').fill('kept'); await page.waitForTimeout(200);
  assert.equal(await closing(page), false);
  await page.evaluate(() => { const put = IDBObjectStore.prototype.put; window.mend = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'drafts') throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); }; });
  await page.locator('.files-text').fill('not kept'); await page.waitForTimeout(200);
  assert.equal(await closing(page), true);
  await page.evaluate(() => window.mend());
  await page.locator('.files-text').fill('kept again'); await page.waitForTimeout(200);
  assert.equal(await closing(page), false);
});

/** Keeps each row that is written, and can make the pieces that are written ahead of it wait or fail. */
const spy = (page) => page.evaluate(() => {
  window.rows = [];
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, key) {
    if (this.name === 'workspaces' && value.pieces) window.rows.push({ apart: (value.apart ?? []).map((one) => [one.folder.slice(9), one.behind ? 'behind' : 'in']), waits: (value.waits ?? []).map((one) => one.folder.slice(9)) });
    if (this.name === 'pieces' && [...this.transaction.objectStoreNames].length === 2) window.ahead?.();
    return put.call(this, value, key);
  };
});

test('somebody\'s own work is saved before the packages, also what is changed while they are written', async (page) => {
  await go(page); await write(page, '/home/me/shop/package.json', '{}'); await page.evaluate(() => os.files.save());
  await spy(page);
  await page.evaluate(() => { let once = true; window.ahead = () => { if (once) { once = false; os.runtime.files.write('/home/me/during.txt', 'during'); window.from = window.rows.length; } }; });
  await write(page, '/home/me/note.txt', 'note'); await random(page, '/home/me/shop/node_modules/a.js', 40);
  await page.evaluate(() => os.files.save());
  const [rows, from] = await page.evaluate(() => [window.rows, window.from]);
  assert.deepEqual(rows[0], { apart: [], waits: ['shop/node_modules'] });
  assert.ok(rows.length - 1 > from && rows[from].apart.length === 0, `a save between two parts of the packages: ${JSON.stringify([from, rows])}`);
  assert.deepEqual(rows.at(-1), { apart: [['shop/node_modules', 'in']], waits: [] });
  await page.reload(); await booted(page);
  assert.deepEqual([await read(page, '/home/me/during.txt'), await length(page, '/home/me/shop/node_modules/a.js')], ['during', 40e6]);
});

test('a tab that closes while the packages are written has somebody\'s own work, and fetches them', async (page) => {
  await go(page); await write(page, '/home/me/shop/package.json', '{}'); await write(page, '/home/me/shop/package-lock.json', '{"v":1}');
  await random(page, '/home/me/shop/node_modules/a.js', 3); await page.evaluate(() => os.files.save());
  await spy(page);
  await page.evaluate(() => { window.ahead = () => { throw new Error('the tab closed'); }; });
  await write(page, '/home/me/shop/package-lock.json', '{"v":2}'); await random(page, '/home/me/shop/node_modules/a.js', 4);
  await page.evaluate(() => os.files.save().catch(() => {}));
  assert.deepEqual(await page.evaluate(() => window.rows.at(-1)), { apart: [['shop/node_modules', 'behind']], waits: ['shop/node_modules'] });
  await page.reload(); await booted(page);
  assert.equal(await read(page, '/home/me/shop/package-lock.json'), '{"v":2}');
  assert.equal(await length(page, '/home/me/shop/node_modules/a.js'), 'ENOENT'); // those of before are of another lock
  assert.deepEqual(await page.evaluate(() => os.files.state().waits.map((one) => one.folder)), ['/home/me/shop/node_modules']);
});

test('a long save says how far it is', async (page) => {
  await go(page);
  await page.evaluate(() => { const digest = crypto.subtle.digest.bind(crypto.subtle); crypto.subtle.digest = async (...a) => { await new Promise((r) => setTimeout(r, 700)); return digest(...a); };
    window.far = []; os.files.on((s) => { if (s.progress) window.far.push([s.saved, s.progress.done, s.progress.total, document.querySelector('.mark').textContent]); }); });
  await random(page, '/home/me/big.bin', 80);
  await page.evaluate(() => os.files.save());
  const far = await page.evaluate(() => window.far);
  assert.ok(far.length > 1 && far.every(([saved, done, total]) => saved === 'saving' && done <= total && total >= 80e6) && far.at(-1)[1] > far[0][1], JSON.stringify(far));
  assert.match(far.at(-1)[3], /^saving, \d+ of 8\d MB$/);
  assert.equal(await page.evaluate(() => os.files.state().progress), null);
});

test('a browser too full to start gives up packages, or opens without saving', async (page) => {
  await go(page); await projects(page, 10); await write(page, `${H}/kept.txt`, 'kept'); await page.evaluate(() => os.files.save());
  // A browser with no room takes nothing new: whatever adds to it fails, and what only takes away is done.
  const full = (hard) => page.addInitScript((all) => {
    const put = IDBObjectStore.prototype.put;
    window.mend = () => { IDBObjectStore.prototype.put = put; sessionStorage.full = ''; };
    let gave = false;
    const remove = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (...a) { if (this.name === 'pieces') gave = true; return remove.apply(this, a); };
    if (sessionStorage.full !== '') IDBObjectStore.prototype.put = function (...a) { if (all || !gave) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); };
  }, hard);
  await full(true);
  await page.reload(); await booted(page);
  assert.deepEqual([await read(page, `${H}/kept.txt`), await read(page, `${H}/apps/x/data.json`)], ['kept', 'mine']);
  await page.waitForFunction(() => os.desktop.notices.length === 1);
  const said = await page.evaluate(() => [os.files.state().saved, os.files.state().why, os.desktop.notices[0].text, os.desktop.notices[0].button]);
  assert.deepEqual([said[0], said[3]], ['not saved', 'Take a copy']);
  assert.match(said[2], /no room left.*Nothing new is saved.*Try again/);
  assert.equal((await list(page))[0].whole, false);
  const [copy] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => os.desktop.notices[0].press())]);
  assert.match(copy.suggestedFilename(), /\.zip$/);
  await page.evaluate(() => window.mend()); // room was made
  await page.evaluate(() => os.files.tryAgain());
  assert.deepEqual(await page.evaluate(() => [os.files.state().saved, os.desktop.notices.length]), ['saved', 0]);
});

/** No room for any piece above `most` bytes, without filling a disk. */
const tight = (page, most = 1e6) => page.evaluate((m) => {
  const put = window.put ??= IDBObjectStore.prototype.put;
  window.most = m;
  IDBObjectStore.prototype.put = function (value, ...more) { if (this.name === 'pieces' && value.size > window.most) throw new DOMException('full', 'QuotaExceededError'); return put.call(this, value, ...more); };
}, most);
/** How often the runtime is asked for a save in so long. */
const tries = async (page, ms = 3000) => { const from = await page.evaluate(() => os.runtime.saves); await page.waitForTimeout(ms); return page.evaluate((n) => os.runtime.saves - n, from); };
const rename = (page, from, to) => page.evaluate(([a, b]) => os.runtime.files.rename(a, b), [from, to]);
const remove = (page, path) => page.evaluate((p) => os.runtime.files.remove(p), path);
/** Without packages, because of an app that is being installed, and one's own folder of packages. */
async function installing(page) {
  await go(page); await page.evaluate(() => os.files.save());
  await tight(page);
  for (const folder of ['apps/.installing-x', 'own']) { await write(page, `${H}/${folder}/package.json`, `{"name":"${folder.length}"}`); await random(page, `${H}/${folder}/node_modules/big.js`, 3); }
  await until(page, 'without packages');
  await page.waitForTimeout(1000);
}

for (const [how, place] of [['as it was', () => {}], ['with a lock file that npm wrote last', (page) => write(page, `${H}/apps/.installing-x/package-lock.json`, '{"new":1}')]]) test(`an app put in place ${how} is no reason to try everything`, async (page) => {
  await installing(page);
  await place(page);
  await rename(page, `${H}/apps/.installing-x`, `${H}/apps/x`);
  await until(page, 'without packages');
  const n = await tries(page);
  assert.ok(n === 0, `${n} more saves`);
  assert.deepEqual(await page.evaluate(() => os.files.state().waits.map((one) => one.folder.slice(9))), ['apps/x/node_modules', 'own/node_modules']);
  // and a folder of somebody's own that only gets another name isn't deleted either
  await rename(page, `${H}/own`, `${H}/mine`);
  await page.waitForTimeout(500); await until(page, 'without packages');
  const from = await page.evaluate(() => os.runtime.saves);
  await write(page, `${H}/n`, '1'); await page.evaluate(() => os.files.save());
  assert.equal(await page.evaluate((f) => os.runtime.saves - f, from), 1);
});

test('a deleted folder of packages: one try, and no more while there is no room', async (page) => {
  await installing(page);
  const from = await page.evaluate(() => os.runtime.saves);
  await remove(page, `${H}/own/node_modules`);
  await page.waitForTimeout(1500); await until(page, 'without packages');
  const n = await page.evaluate((f) => os.runtime.saves - f, from);
  assert.ok(n >= 2 && n <= 3, `${n} saves`); // the try, and the one that goes on without
  assert.equal(await tries(page), 0);
  await write(page, `${H}/n`, '1'); const before = await page.evaluate(() => os.runtime.saves); await page.evaluate(() => os.files.save());
  assert.equal(await page.evaluate((f) => os.runtime.saves - f, before), 1);
});

test('one\'s own, changed during the try with everything, is saved, and the try isn\'t repeated', async (page) => {
  await installing(page);
  // the try reaches the packages, and then somebody writes
  await page.evaluate(() => { const restore = IDBObjectStore.prototype.put; let once = true; IDBObjectStore.prototype.put = function (value, ...more) {
    if (once && this.name === 'pieces' && value.size > window.most) { once = false; setTimeout(() => os.runtime.files.write('/home/me/during.txt', 'during')); }
    return restore.call(this, value, ...more); }; });
  await remove(page, `${H}/own/node_modules`);
  await page.waitForTimeout(2000); await until(page, 'without packages');
  assert.equal(await tries(page), 0);
  await page.reload(); await booted(page);
  assert.equal(await read(page, `${H}/during.txt`), 'during');
});

test('with enough room the try saves everything', async (page) => {
  await installing(page);
  await tight(page, 1e9);
  await rename(page, `${H}/apps/.installing-x`, `${H}/apps/x`);
  await page.waitForTimeout(1500);
  assert.equal((await state(page)).saved, 'without packages'); // being put in place is no reason
  await remove(page, `${H}/own/node_modules`);
  await until(page, 'saved');
  assert.deepEqual((await state(page)).waits, []);
});

test('with no room even for one\'s own, it says so and doesn\'t spin', async (page) => {
  await installing(page);
  await tight(page, 0);
  await write(page, `${H}/n`, '1');
  await until(page, 'not saved');
  await rename(page, `${H}/apps/.installing-x`, `${H}/apps/x`);
  await remove(page, `${H}/own/node_modules`);
  assert.ok(await tries(page, 5000) <= 1);
  assert.equal((await state(page)).words.mark, 'not saved');
});

/** Makes the runtime's save, or each hash, take its time, and notes what Files says meanwhile. */
const said = (page) => page.evaluate(() => { window.said = []; os.files.on((s) => window.said.push({ saved: s.saved, safe: s.own.safe, progress: s.progress, ...s.words, shown: document.querySelector('.mark').textContent })); });

test('what the mark and pressing it say, during a long save', async (page) => {
  await go(page); await page.evaluate(() => os.files.save());
  assert.equal((await state(page)).words.mark, 'saved');
  assert.match((await state(page)).words.sentence, /^Saved in this browser, on this computer\. To go on somewhere else, take a copy with you\. You can close this tab\. The last save was today at \d\d:\d\d\.$/);
  await said(page);
  await page.evaluate(() => { const save = os.runtime.save.bind(os.runtime); os.runtime.save = async (how) => { await new Promise((r) => setTimeout(r, 5000)); return save(how); }; });
  await write(page, `${H}/a.txt`, 'a');
  await page.locator('.mark').click();
  assert.match(await page.locator('.mark').innerText(), /^saving\. Saving\. Not everything of your own is saved yet: what changed since today at .* isn't\..*The last save was/);
  await page.waitForFunction(() => os.files.state().progress, null, { timeout: 8000 });
  assert.deepEqual((await state(page)).progress, { doing: 'reading your files', done: null, total: null });
  assert.match(await page.locator('.mark').innerText(), /^saving, reading your files\. Saving, reading your files\. Not everything of your own/);
  assert.equal((await list(page))[0].whole, false);
  await until(page, 'saved');
  assert.match(await page.locator('.mark').innerText(), /^saved\. Saved in this browser/); // an open one is drawn again
  assert.ok((await page.evaluate(() => window.said)).every((one) => one.saved === 'saved' || !/Saved in this browser/.test(one.sentence)));
});

test('while only packages are on their way, one\'s own is said to be safe', async (page) => {
  await go(page); await write(page, `${H}/shop/package.json`, '{}'); await page.evaluate(() => os.files.save());
  await said(page);
  await page.evaluate(() => { const digest = crypto.subtle.digest.bind(crypto.subtle); crypto.subtle.digest = async (how, bytes) => { if (bytes.byteLength > 5e5) await new Promise((r) => setTimeout(r, 1000)); return digest(how, bytes); }; });
  await write(page, `${H}/note.txt`, 'mine'); await random(page, `${H}/shop/node_modules/a.js`, 40);
  await page.waitForFunction(() => os.files.state().progress?.doing === 'saving packages' && os.files.state().own.safe, null, { timeout: 30000 });
  const now = await state(page);
  assert.match(now.words.mark, /^saving, \d+ of 40 MB$/);
  assert.match(now.words.sentence, /Everything of your own is saved already, and only packages are still on their way\. Closing the tab now loses nothing of yours\./);
  assert.doesNotMatch(now.words.sentence, /Saved in this browser/);
  await until(page, 'saved');
  assert.equal((await state(page)).progress, null);
});

test('the words for what is typed, left out and not saved', async (page) => {
  await installing(page);
  let now = await state(page);
  assert.equal(now.words.mark, 'saved without packages');
  assert.match(now.words.sentence, /Not saved are the packages of \.installing-x|Not saved are the packages of apps\/\.installing-x/);
  assert.match(now.words.sentence, /own, 6 MB\. They are fetched again when they are needed\. You can close this tab\. The last save was today/);
  await write(page, `${H}/t.txt`, 't'); await files(page, `${H}/t.txt`); await page.locator('.files-text').fill('typed');
  await page.waitForFunction(() => os.files.state().words.mark === '1 file to save');
  assert.match((await state(page)).words.sentence, /^What you typed into t\.txt isn't saved to the file yet\. It is kept in this browser, so closing the tab doesn't lose it\./);
  await tight(page, 0); await write(page, `${H}/u`, 'u');
  await until(page, 'not saved');
  now = await state(page);
  assert.match(now.words.sentence, /^Not saved\. There is no room for it\..*The last good save was today at .*, and it is still whole\. Closing the tab now would lose what changed since\./);
  assert.equal(now.own.safe, false);
});

test('the screen: move by dragging and in words, and nothing is replaced by itself', async (page) => {
  await go(page);
  for (const [path, text] of [['a.txt', 'one'], ['docs/a.txt', 'other'], ['docs/in/keep.txt', 'k'], ['box/x.txt', 'x']]) await write(page, `${H}/${path}`, text);
  await files(page);
  const row = (path) => page.locator(`.files-row[data-path="${H}/${path}"]`);
  const menu = async (path) => { await row(path).click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Move to…' }).click(); };
  await row('a.txt').click();
  await page.locator('.files-text').fill('typed');
  // Onto a folder in the tree, where there is something of that name.
  const drag = (from, to) => page.evaluate(([from, to]) => {
    const data = new DataTransfer();
    const at = (path) => (path ? document.querySelector(`.files-row[data-path="/home/me/${path}"]`) : document.querySelector('.files-tree'));
    const send = (on, type) => on.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    const source = at(from);
    send(source, 'dragstart');
    const taken = !send(at(to), 'dragover');
    if (taken) send(at(to), 'drop');
    send(source, 'dragend');
    return taken;
  }, [from, to]);
  assert.equal(await drag('a.txt', 'docs'), true);
  await page.getByText('a.txt is there already').waitFor();
  assert.equal(await read(page, `${H}/docs/a.txt`), 'other'); // it asks first
  await page.getByRole('button', { name: 'Keep both' }).click();
  await page.getByText('a.txt is now in docs, as a 2.txt.').waitFor();
  assert.deepEqual([await read(page, `${H}/docs/a.txt`), await read(page, `${H}/docs/a 2.txt`), await read(page, `${H}/a.txt`)], ['other', 'one', 'ENOENT']);
  // What is open stays open, with what was typed.
  assert.equal(await page.locator('.files-path').getAttribute('title'), `${H}/docs/a 2.txt`);
  assert.equal(await page.locator('.files-text').inputValue(), 'typed');
  await page.locator('.files-text').press('Control+s');
  await page.waitForFunction(() => !os.files.state().typed.length);
  assert.equal(await read(page, `${H}/docs/a 2.txt`), 'typed');
  // In words, with the folders to choose from: not itself, what is in it, or where it is.
  await menu('docs');
  assert.deepEqual(await page.locator('.files-folders button').evaluateAll((all) => all.map((one) => one.ariaLabel)), ['Move into box']);
  await page.getByRole('button', { name: 'Move into box' }).click();
  await page.getByText('docs is now in box.').waitFor();
  assert.equal(await read(page, `${H}/box/docs/in/keep.txt`), 'k');
  assert.equal(await page.locator('.files-path').getAttribute('title'), `${H}/box/docs/a 2.txt`);
  // Folders don't go into themselves, and a file is no place to drop on.
  assert.deepEqual([await drag('box', 'box/docs'), await drag('box/x.txt', 'box'), await drag('box/docs', 'box/x.txt')], [false, false, false]);
  // Back to Home, and Replace puts the old one into the bin.
  await write(page, `${H}/x.txt`, 'old');
  await row('x.txt').waitFor();
  assert.equal(await drag('box/x.txt', null), true);
  await page.getByRole('button', { name: 'Replace' }).click();
  await page.getByText('x.txt is now in Home.').waitFor();
  assert.equal(await read(page, `${H}/x.txt`), 'x');
  assert.equal(await page.evaluate(() => os.runtime.nodes().size && [...os.runtime.nodes().keys()].some((one) => /harbour-bin\/[^/]+\/x\.txt$/.test(one))), true);
  // What holds the thing can't be replaced by it.
  await write(page, `${H}/box/box/y`, 'y');
  await page.locator('.files-name').getByText('box').first().click(); await page.locator('.files-name').getByText('box').first().click();
  await row('box/box').waitFor();
  await drag('box/box', null);
  await page.getByText('box is there already').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Replace' }).count(), 0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await read(page, `${H}/box/box/y`), 'y');
});

test('line ends stay as they were, line by line', async (page) => {
  await go(page);
  await write(page, `${H}/m.txt`, 'a\r\nbb\ncc\r\nd\n');
  await files(page, `${H}/m.txt`);
  const text = page.locator('.files-text');
  await text.waitFor();
  const save = async () => { await text.press('Control+s'); await page.waitForFunction(() => !os.files.state().typed.length); return read(page, `${H}/m.txt`); };
  const caret = (at, to = at) => text.evaluate((t, [a, b]) => { t.focus(); t.setSelectionRange(a, b); }, [at, to]);
  await caret(1); await page.keyboard.type('!'); // in the first line
  await caret(5); await page.keyboard.press('Enter'); // at the end of the second
  await page.keyboard.type('new');
  assert.equal(await save(), 'a!\r\nbb\nnew\ncc\r\nd\n');
  await caret(3); await page.keyboard.press('Enter'); // before the second: the line above has Windows ends
  assert.equal(await save(), 'a!\r\n\r\nbb\nnew\ncc\r\nd\n');
  await caret(12); await page.keyboard.press('Enter'); // in the middle of `cc`
  assert.equal(await save(), 'a!\r\n\r\nbb\nnew\nc\r\nc\r\nd\n');
  // Taking lines away and bringing them back brings their ends back.
  await caret(3, 8); await page.keyboard.press('Delete');
  await caret(3); await page.evaluate(() => document.execCommand('undo'));
  assert.equal(await save(), 'a!\r\n\r\nbb\nnew\nc\r\nc\r\nd\n');
});

/** An app from GitHub with 3 MB of code, as installing leaves it. */
async function fromGitHub(page) {
  await page.evaluate(async () => {
    const big = () => { const b = new Uint8Array(1e6); for (let i = 0; i < b.length; i += 65536) crypto.getRandomValues(b.subarray(i, i + 65536)); return b; };
    const put = (path, data) => os.runtime.files.write(`/home/me/apps/g/${path}`, data);
    await put('package.json', '{}'); await put('index.js', 'main'); await put('src/a.bin', big()); await put('src/deep/b.bin', big()); await put('assets/c.bin', big());
    await put('data/mine.json', 'mine');
    await put('.harbour-app/code.txt', 'package.json\nindex.js\nsrc/a.bin\nsrc/deep/b.bin\nassets/c.bin\n.harbour-app/code.txt\n');
    os.records.add('apps', { id: 'g', name: 'G', source: 'github:o/p', version: 'abc1234', settings: {}, allowed: [] });
  });
}
const apartNow = (page) => page.evaluate(async () => {
  const db = await new Promise((done) => { indexedDB.open('harbour-os-3-files').onsuccess = (e) => done(e.target.result); });
  const row = await new Promise((done) => { db.transaction('workspaces').objectStore('workspaces').get(os.files.workspace.id).onsuccess = (e) => done(e.target.result); });
  db.close();
  return (row.apart ?? []).filter((one) => one.code).map((one) => one.folder.slice('/home/me/apps/g/'.length)).sort();
});
const size = (page, path) => page.evaluate(async (p) => { try { return (await os.runtime.files.read(p)).length; } catch (e) { return e.code; } }, path);

test('the code of an app is apart as far as nothing in it was changed', async (page) => {
  await go(page); await page.evaluate(() => os.files.save());
  await fromGitHub(page);
  assert.deepEqual(await page.evaluate(() => os.files.keeps('g')), { kept: true, bytes: 0 });
  assert.deepEqual(await apartNow(page), ['assets', 'src']);
  await write(page, `${H}/apps/g/src/notes.txt`, 'added'); await page.evaluate(() => os.files.save());
  assert.deepEqual(await apartNow(page), ['assets', 'src/deep']);
  await write(page, `${H}/apps/g/assets/c.bin`, 'changed'); await page.evaluate(() => os.files.save());
  assert.deepEqual(await apartNow(page), ['src/deep']);
  await page.reload(); await booted(page);
  assert.deepEqual([await read(page, `${H}/apps/g/assets/c.bin`), await read(page, `${H}/apps/g/src/notes.txt`), await size(page, `${H}/apps/g/src/deep/b.bin`)], ['changed', 'added', 1e6]);
  await page.evaluate(() => os.files.save());
  assert.deepEqual(await apartNow(page), ['src/deep']);
});

test('no room for the code of an app: one\'s own is saved, and it is fetched again', async (page) => {
  await go(page); await page.evaluate(() => os.files.save());
  await room(page, 2e6);
  await fromGitHub(page);
  await write(page, `${H}/note.txt`, 'new note');
  const kept = await page.evaluate(() => os.files.keeps('g'));
  assert.ok(!kept.kept && kept.bytes > 2.9e6, JSON.stringify(kept));
  await until(page, 'without packages');
  assert.ok((await tries(page)) <= 1); // it comes to rest
  let now = await state(page);
  assert.deepEqual(now.waits.map((w) => [w.folder, w.app]), [[`${H}/apps/g`, 'g']]);
  assert.match(now.words.sentence, /code and packages of G, 3 MB/);
  await page.reload(); await booted(page);
  assert.deepEqual([await read(page, `${H}/note.txt`), await read(page, `${H}/apps/g/data/mine.json`), await read(page, `${H}/apps/g/index.js`), await size(page, `${H}/apps/g/src/a.bin`)], ['new note', 'mine', 'main', 'ENOENT']);
  await page.evaluate(() => os.files.save());
  assert.deepEqual((await state(page)).waits.map((w) => w.app), ['g']);
  await room(page);
  const stages = await page.evaluate(async () => {
    const same = new Uint8Array(1e6);
    os.runtime.other = (command, args, folder, fs) => {
      if (command === 'git') { if (args[0] === 'clone') fs.write(`${args.at(-1)}/index.js`, 'main'); return { code: 0 }; }
      if (command !== 'node' || args[0] !== '-e') return undefined;
      for (const path of ['src/a.bin', 'src/deep/b.bin', 'assets/c.bin']) fs.write(`/home/me/apps/g/${path}`, same);
      return { code: 0 };
    };
    const said = [];
    await os.files.fetchAgain('/home/me/apps/g', (text) => said.push(text));
    return said;
  });
  assert.equal(stages[0], 'Fetching it again');
  await until(page, 'saved');
  assert.deepEqual((await state(page)).waits, []);
});

test('a tab that only says the workspace is open elsewhere loses nothing by closing', async (one, tab) => {
  await go(one);
  const two = await tab(); await two.goto(`${address}/`);
  await card(two).getByText('open in another tab').waitFor();
  const told = await two.evaluate(() => { const s = os.files.state(); return [s.saved, s.own.safe, s.words.sentence, !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))]; });
  assert.deepEqual(told, ['saved', true, 'No workspace is open here, so closing this tab loses nothing.', false]);
});

// Each has a browser of its own as far as storage goes, so four can go at the same time.
await Promise.all([1, 2, 3, 4].map(async () => { while (waiting.length) await run(...waiting.shift()); }));
await browser.close();
close();
console.log(bad ? `${bad} went wrong` : 'all good');
process.exit(bad ? 1 : 0);
