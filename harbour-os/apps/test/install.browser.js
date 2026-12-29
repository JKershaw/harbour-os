// Installing, updating and uninstalling, in a real browser with a real WebContainers. Needs the internet.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import opener from './stand-in/open.cjs';

let it;
const read = (path) => it.page.evaluate(async (at) => { try { return new TextDecoder().decode(await os.runtime.files.read(at)); } catch { return null; } }, path);
const write = (path, text) => it.page.evaluate(([at, to]) => os.runtime.files.write(at, new TextEncoder().encode(to)), [path, text]);
const names = (path) => it.page.evaluate(async (at) => { try { return (await os.runtime.files.list(at)).map((one) => one.name).sort(); } catch { return null; } }, path);
const record = (id) => it.page.evaluate((one) => os.records.get('apps', one), id);
const click = (name) => it.page.locator('.question').getByRole('button', { name }).click();
const mine = { by: 'outside', name: 'Tester' };

before(async () => { it = await opener.open(); });
after(async () => { assert.deepEqual(it.errors, []); await it.close(); });

test('the built-in apps are there, with their folders', async () => {
  assert.deepEqual(await names('/home/me/apps'), ['hello', 'notes', 'sheep', 'terminal']);
  assert.deepEqual((await record('terminal')).start, { command: 'shell', args: [], folder: '/home/me' });
  assert.equal((await it.act('uninstall', { app: 'terminal' })).code, 'not_allowed');
});

test('a no is told once to whoever had stopped waiting, and then it asks again', async () => {
  const first = await it.act('install', { source: 'npm:cowsay@1.5.0', seconds: 1 }, mine);
  assert.equal(first.code, 'waiting');
  assert.match(first.question.text, /^Install cowsay from npm\?/);
  await click('Not now');
  assert.equal((await it.act('install', { source: 'npm:cowsay@1.5.0' }, mine)).code, 'not_allowed');
  assert.equal((await it.act('install', { source: 'npm:cowsay@1.5.0', seconds: 1 }, mine)).code, 'waiting');
  await click('Allow');
  assert.deepEqual(await it.act('install', { source: 'npm:cowsay@1.5.0' }, mine), { ok: true, app: 'cowsay' });
  assert.equal((await record('cowsay')).version, '1.5.0');
  assert.deepEqual(await names('/home/me/apps'), ['cowsay', 'hello', 'notes', 'sheep', 'terminal']);
});

test('updating keeps the data and what the person chose, and asks nothing', async () => {
  await write('/home/me/apps/cowsay/mine.txt', 'mine');
  await it.act('change', { app: 'cowsay', settings: { MOOD: 'calm' }, extraArgs: ['hi there'] });
  assert.deepEqual(await it.act('install', { source: 'npm:cowsay' }, mine), { ok: true, app: 'cowsay' });
  const now = await record('cowsay');
  assert.notEqual(now.version, '1.5.0');
  assert.deepEqual([now.settings, now.extraArgs, now.source], [{ MOOD: 'calm' }, ['hi there'], 'npm:cowsay']);
  assert.equal(await read('/home/me/apps/cowsay/mine.txt'), 'mine');
  const { program } = await it.act('open', { app: 'cowsay' });
  await it.page.waitForFunction((id) => os.programs.text(id).includes('hi there') && os.records.get('programs', id).state === 'stopped', program);
});

test('uninstalling keeps the data, and installing again finds it', async () => {
  assert.deepEqual(await it.act('uninstall', { app: 'cowsay' }), { ok: true });
  assert.deepEqual(await names('/home/me/apps/cowsay'), ['mine.txt']);
  assert.equal(await record('cowsay'), undefined);
  it.act('install', { source: 'npm:cowsay' }, { by: 'person' });
  await click('Allow');
  await it.page.waitForFunction(() => os.records.get('apps', 'cowsay'), null, { timeout: 30_000 });
  assert.deepEqual((await record('cowsay')).extraArgs, ['hi there']);
  // Its data is also what has its name elsewhere in the home folder, and the room counts that too.
  await write('/home/me/.local/share/cowsay/deep/a.txt', 'x'.repeat(3000));
  await write('/home/me/.cowsay.json', '{}');
  await write('/home/me/.config/cowsayer/b.txt', 'of something else');
  const room = await it.page.evaluate(() => os.apps.room('cowsay'));
  assert.deepEqual(room.places, ['/home/me/.cowsay.json', '/home/me/.local/share/cowsay']);
  assert.match(room.data, /^3(\.\d)? KB$/);
  assert.deepEqual(await it.act('uninstall', { app: 'cowsay', keep_data: false }), { ok: true });
  assert.deepEqual([await names('/home/me/.local/share'), await read('/home/me/.cowsay.json'), await names('/home/me/.config')], [[], null, ['cowsayer']]);
  assert.deepEqual(await names('/home/me/apps'), ['hello', 'notes', 'sheep', 'terminal']);
  assert.deepEqual(await it.page.evaluate(() => os.records.value('kept-apps')), {});
});

test('what can’t be installed says why and leaves nothing', async () => {
  const say = async (source) => (await it.act('install', { source })).message;
  assert.match(await say('npm:left-pad'), /is a library/);
  assert.match(await say('npm:@anthropic-ai/claude-code@2.1.357'), /can’t run here/);
  await write('/home/me/broken/package.json', JSON.stringify({ name: 'broken', main: 'x.js', dependencies: { 'no-such-package-zz9': '1' } }));
  assert.match(await say('file:/home/me/broken'), /npm doesn’t have: no-such-package-zz9/);
  assert.match(await say('file:/home/me/nothing'), /no file or folder/);
  assert.deepEqual(await names('/home/me/apps'), ['hello', 'notes', 'sheep', 'terminal']);
});

test('a failed update leaves the old version, with its program running again', async () => {
  await write('/home/me/tool/package.json', JSON.stringify({ name: 'tool', version: '1.0.0', scripts: { start: 'node s.js' }, harbour: { name: 'My tool', settings: [{ name: 'KEY', secret: true, optional: true }] } }));
  await write('/home/me/tool/s.js', "require('http').createServer((q, r) => r.end('one')).listen(process.env.PORT); console.log('up', process.env.KEY)");
  assert.deepEqual(await it.act('install', { source: 'file:/home/me/tool' }), { ok: true, app: 'tool' });
  // A key goes to where secrets are, and the record says only that there is one.
  const restart = await it.page.evaluate(async () => { const { program } = os.programs.start('tool'); await new Promise((done) => setTimeout(done, 1500)); const list = await os.apps.change('tool', { settings: { KEY: 'sesame' } }); return [list, program]; });
  assert.deepEqual(restart[0], [restart[1]]);
  assert.deepEqual((await record('tool')).settings, { KEY: { secret: true } });
  await write('/home/me/tool/package.json', '{ "name": "tool", "version": "2.0.0", "scripts": { "start": "node gone.js" } }');
  assert.match((await it.act('install', { source: 'file:/home/me/tool' })).message, /gone\.js/);
  assert.equal((await record('tool')).version, '1.0.0');
  await write('/home/me/tool/package.json', '{ "name": "tool", "version": "3.0.0", "scripts": { "start": "node s.js" } }');
  assert.ok((await it.act('install', { source: 'file:/home/me/tool' })).ok);
  assert.equal((await record('tool')).version, '3.0.0');
  await it.page.waitForFunction(() => os.records.all('programs').some((one) => one.app === 'tool' && one.state === 'running' && os.programs.text(one.id).includes('up sesame')));
  assert.ok((await it.act('uninstall', { app: 'tool', keep_data: false })).ok);
  assert.deepEqual(await it.page.evaluate(() => os.permissions.secrets.names()), []);
  assert.equal(await it.page.evaluate(() => os.records.all('programs').some((one) => one.app === 'tool' && one.state === 'running')), false);
});

test('starting up makes the records agree with the folders', async () => {
  await write('/home/me/tool/package.json', '{ "name": "tool", "version": "3.0.0", "main": "s.js" }');
  await it.act('install', { source: 'file:/home/me/tool' });
  await write('/home/me/apps/hello/page.html', 'changed by the person');
  await it.page.evaluate(async () => {
    os.records.change('apps', 'tool', { version: '9', name: 'Wrong', extraArgs: ['x'] });
    os.records.add('apps', { ...os.records.get('apps', 'tool'), id: 'ghost', source: 'npm:ghost' });
    os.records.remove('apps', 'sheep');
    await os.runtime.files.write('/home/me/apps/.installing-x/y', new Uint8Array(3));
    await os.apps.setUp();
  });
  const tool = await record('tool');
  assert.deepEqual([tool.version, tool.name, tool.extraArgs], ['3.0.0', 'Tool', ['x']]);
  assert.deepEqual([await record('ghost'), Boolean(await record('sheep'))], [undefined, true]);
  assert.equal(await read('/home/me/apps/hello/page.html'), 'changed by the person');
  assert.deepEqual(await names('/home/me/apps'), ['hello', 'notes', 'sheep', 'terminal', 'tool']);
});

test('Notes arrives in a workspace from before, but not over something of the same name', async () => {
  const again = () => it.page.evaluate(() => os.apps.setUp());
  const without = async () => { await it.page.evaluate(async () => { os.records.remove('apps', 'notes'); await os.runtime.files.remove('/home/me/apps/notes'); }); };
  await without(); await again();
  assert.equal((await record('notes')).name, 'Notes');
  await without();
  await write('/home/me/apps/notes/package.json', '{ "name": "my-own" }');
  await again();
  assert.equal(await record('notes'), undefined);
  assert.equal(await read('/home/me/apps/notes/package.json'), '{ "name": "my-own" }');
  await it.page.evaluate(() => os.runtime.files.remove('/home/me/apps/notes'));
  await again();
  assert.equal((await it.act('uninstall', { app: 'notes', keep_data: false })).ok, true);
  await again();
  assert.equal(await record('notes'), undefined);
  assert.equal((await it.act('install', { source: 'built-in:notes' })).app, 'notes');
});
