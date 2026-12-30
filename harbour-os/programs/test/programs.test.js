// Page: harbour-os/programs.md. The rules, with a runtime in which nothing really runs. `node --test`
import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '../index.js';
import { inWords, printedAddress, readBack, readCode, signInAt } from '../sign-in.js';
import { createTyping } from '../typing.js';
import { pretendRuntime, world } from './stand-ins.js';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const until = async (fn, ms = 3000) => {
  const from = Date.now();
  while (!fn()) {
    if (Date.now() - from > ms) throw new Error(`never: ${fn}`);
    await sleep(5);
  }
};
const TIMES = { patience: 200, afterForce: 100, tick: 20 };

function setUp({ snapshot, times = TIMES } = {}) {
  const runtime = pretendRuntime();
  const os = world(runtime, snapshot);
  os.programs = create(os, times);
  os.programs.begin();
  const record = (id) => os.records.get('programs', id);
  const go = async (app, wish) => {
    const { program, window } = os.programs.start(app, wish);
    await until(() => record(program).state === 'running');
    return { id: program, window, program: runtime.programs.at(-1) };
  };
  const state = (id, wanted) => until(() => record(id).state === wanted);
  const windows = () => os.records.all('windows').map(({ shows }) => shows.program);
  return { os, runtime, record, go, state, windows, programs: os.programs };
}

test('a start answers at once, and gives the program what it needs', async () => {
  const { os, runtime, record, programs } = setUp();
  os.permissions.env = async (app, program) => ({ KEY: `${app}-${program}`, PORT: '1' });
  const { program, window } = programs.start('hello', { args: ['a b'] });
  assert.equal(record(program).state, 'starting');
  assert.deepEqual(os.records.get('windows', window).shows, { program });
  await until(() => record(program).state === 'running');
  const { what } = runtime.programs[0];
  assert.equal(what.command, 'node');
  assert.deepEqual(what.args, ['server.js', '--extra', 'a b']);
  assert.equal(what.folder, '/home/me/apps/hello');
  assert.equal(what.env.PORT, '4001');
  assert.equal(what.env.HOME, '/home/me');
  assert.equal(what.env.KEY, `hello-${program}`);
  assert.match(what.env.PATH, /^\/home\/me\/\.harbour-os\/bin:/);
  assert.deepEqual(what.size, { cols: 80, rows: 24 });
  assert.deepEqual(runtime.folders, ['/home/me/.npm-global/lib', '/home/me/.npm-global/bin', '/tmp/.harbour-tmux/ask']);
  assert.deepEqual(os.records.lines, ['Started Hello']);
  assert.throws(() => programs.start('nope'), { code: 'not_found' });
});

test('each program gets a port of its own', async () => {
  const { go } = setUp();
  const ports = [];
  for (let n = 0; n < 3; n += 1) ports.push((await go('hello')).program.what.env.PORT);
  assert.deepEqual(ports, ['4001', '4002', '4003']);
});

test('ended by itself with 0, with another code, or because somebody asked', async () => {
  const { go, state, record, programs, os } = setUp();
  const a = await go('hello');
  a.program.end(0);
  await state(a.id, 'stopped');
  assert.equal(record(a.id).asked, false);
  assert.equal(record(a.id).exit, 0);
  const b = await go('hello');
  b.program.print('\x1b[31mError: listen EADDRINUSE: address already in use :::3000\x1b[0m\r\n');
  b.program.end(1);
  await state(b.id, 'crashed');
  assert.equal(record(b.id).exit, 1);
  assert.equal(record(b.id).why, 'Port 3000 is already in use.');
  const c = await go('hello');
  const stopping = programs.stop(c.id);
  assert.equal(record(c.id).state, 'stopping');
  await stopping;
  assert.equal(record(c.id).state, 'stopped');
  assert.equal(record(c.id).exit, 143);
  assert.equal(record(c.id).asked, true);
  assert.equal(c.program.asked, 1);
  const d = await go('hello');
  d.program.end(undefined);
  await state(d.id, 'crashed');
  assert.equal(record(d.id).exit, 1);
  assert.equal(os.desktop.notices.length, 0);
  assert.ok(os.records.lines.includes('Hello crashed (code 1): Port 3000 is already in use.'));
});

test('a missing command says so', async () => {
  const { go, state, record, os } = setUp();
  os.records.add('apps', { id: 'foo', name: 'Foo', start: { command: 'foo', args: [] } });
  const a = await go('foo');
  a.program.print('jsh: command not found: foo\r\n');
  a.program.end(127);
  await state(a.id, 'crashed');
  assert.equal(record(a.id).why, 'There is no command called `foo`.');
  const b = await go('terminal', { line: 'bar --x' });
  b.program.print('bash: line 1: bar: command not found\r\n');
  b.program.end(127);
  await state(b.id, 'crashed');
  assert.equal(record(b.id).why, 'There is no command called `bar`.');
});

test('Ctrl+C counts as asking, but only for a program that ends of it', async () => {
  const { go, state, record, programs } = setUp();
  const a = await go('hello');
  await programs.type(a.id, '\x03');
  assert.deepEqual(a.program.written, ['\x03']);
  a.program.end(1);
  await state(a.id, 'stopped');
  assert.equal(record(a.id).asked, true);
  const b = await go('hello');
  await programs.type(b.id, '\x03');
  await sleep(260);
  b.program.end(1);
  await state(b.id, 'crashed');
});

test('leaving a shell is no crash', async () => {
  const { go, state, os } = setUp();
  const a = await go('terminal');
  assert.equal(a.program.what.command, 'shell');
  await os.programs.type(a.id, 'exit 3\r');
  a.program.end(3);
  await state(a.id, 'stopped');
});

test('one that does not listen is forced, and one that cannot be forced is told', async () => {
  const { go, record, programs, os } = setUp();
  const a = await go('hello');
  a.program.onAsk = () => {};
  await programs.stop(a.id);
  assert.equal(a.program.forced, 1);
  assert.equal(record(a.id).state, 'stopped');
  const b = await go('hello');
  b.program.onAsk = () => {};
  b.program.immortal = true;
  await assert.rejects(Promise.all([programs.stop(b.id), programs.stop(b.id)]), { code: 'failed' });
  // It counts as stopped all the same, so that its app can be started again.
  assert.equal(record(b.id).state, 'stopped');
  assert.equal(b.program.asked, 1);
  assert.equal(os.desktop.notices.length, 1);
  os.desktop.notices[0].press();
  await until(() => os.starting.restarts.length);
  assert.deepEqual(os.starting.restarts, [{ unsaved: false }]);
  b.program.end(0);
  await until(() => record(b.id).state === 'stopped');
});

test('a server left by a shell keeps its time, and stopping waits for it', async () => {
  const { go, record, programs } = setUp();
  const a = await go('terminal');
  a.program.serve(3000);
  a.program.onAsk = () => {
    a.program.end(143);
    setTimeout(() => a.program.unserve(3000), 80);
  };
  const from = Date.now();
  await programs.stop(a.id);
  assert.ok(Date.now() - from >= 75);
  assert.equal(a.program.forced, 0);
  assert.equal(record(a.id).state, 'stopped');
  await until(() => a.program.forced === 1); // what may be left without a port
});

test('stopping one that is not alive yet', async () => {
  const { runtime, record, programs, os } = setUp();
  const { program } = programs.start('hello');
  await programs.stop(program);
  assert.equal(record(program).state, 'stopped');
  await sleep(20);
  assert.equal(runtime.programs.length, 0);
  // Asked for in the middle of the runtime's start.
  const { run } = runtime;
  runtime.run = async (what) => { await sleep(50); return run(what); };
  const second = programs.start('hello').program;
  await sleep(20);
  await programs.stop(second);
  assert.equal(record(second).state, 'stopped');
  assert.equal(runtime.programs[0].asked, 1);
  assert.ok(!os.records.history.some(([id, state]) => id === second && state === 'running'));
});

test('waiting for the person', async () => {
  const { os, record, state, programs } = setUp();
  let answer;
  os.permissions.env = (app, program) => new Promise((resolve, reject) => {
    os.records.add('questions', { id: 'q', app, text: '?', for: program });
    answer = (yes) => {
      os.records.remove('questions', 'q');
      if (yes) resolve({}); else reject(Object.assign(new Error('Not now.'), { code: 'not_allowed' }));
    };
  });
  const a = programs.start('hello').program;
  await state(a, 'waiting');
  answer(true);
  await state(a, 'running');
  const b = programs.start('hello').program;
  await state(b, 'waiting');
  answer(false);
  await state(b, 'stopped');
  const c = programs.start('hello').program;
  await state(c, 'waiting');
  await programs.stop(c);
  assert.equal(record(c).state, 'stopped');
});

test('whose page it is', async () => {
  const { go, record, os, runtime, programs } = setUp();
  const a = await go('hello');
  const b = await go('terminal');
  const c = await go('hello');
  a.program.serve(3000);
  assert.deepEqual(record(a.id).pages, [{ port: 3000, address: 'https://3000.example' }]);
  runtime.port({ port: 4003, open: true, address: 'x', program: null });
  assert.equal(record(c.id).pages[0].port, 4003);
  runtime.port({ port: 5000, open: true, address: 'x', program: null });
  assert.equal(record(c.id).pages.length, 2); // started last
  await programs.type(b.id, 'x');
  runtime.port({ port: 5001, open: true, address: 'x', program: null });
  assert.equal(record(b.id).pages[0].port, 5001); // typed into last
  assert.equal(os.records.get('apps', 'hello').serves, true);
  assert.equal(os.records.get('apps', 'terminal').serves, undefined);
  a.program.unserve(3000);
  assert.deepEqual(record(a.id).pages, []);
  a.program.serve(3000);
  a.program.serve(3000); // again, without a word about the end of the first
  assert.equal(record(a.id).pages.length, 1);
  a.program.end(1);
  await until(() => record(a.id).state === 'crashed');
  assert.deepEqual(record(a.id).pages, []);
});

test('a number that was given to a living program is not an ended one’s', async () => {
  const { go, state, record, runtime } = setUp();
  const a = await go('hello');
  a.program.end(0);
  await state(a.id, 'stopped');
  const b = await go('hello');
  runtime.port({ port: 4002, open: true, address: 'x', program: a.program });
  assert.equal(record(b.id).pages.length, 1);
  a.program.serve(3500); // left behind by the first
  assert.equal(record(a.id).pages.length, 1);
});

test('starting again takes the same window, stops the old one first, and reads the app afresh', async () => {
  const { go, record, windows, os, programs, runtime } = setUp();
  const a = await go('hello', { args: ['one'] });
  a.program.onAsk = () => setTimeout(() => a.program.end(0), 60);
  os.records.change('apps', 'hello', { extraArgs: ['--new'] });
  const again = programs.startAgain(a.id);
  assert.equal(again.window, a.window);
  assert.notEqual(again.program, a.id);
  assert.deepEqual(programs.startAgain(a.id), again); // pressed twice
  assert.deepEqual(windows(), [again.program]);
  await sleep(30);
  assert.equal(runtime.programs.length, 1);
  await until(() => record(again.program).state === 'running');
  assert.equal(record(a.id).state, 'stopped');
  assert.deepEqual(runtime.programs[1].what.args, ['server.js', '--new', 'one']);
});

test('what was printed is kept, goes with the window, and can be read without codes', async () => {
  const { go, programs, os } = setUp();
  const a = await go('hello');
  a.program.print('\x1b[32mone\x1b[0m\r\n10%\r50%\r100%\r\n');
  const heard = [];
  const off = programs.onOutput(a.id, (text) => heard.push(text));
  a.program.print('two');
  off();
  a.program.print('three');
  assert.deepEqual(heard, ['\x1b[32mone\x1b[0m\r\n10%\r50%\r100%\r\n', 'two']);
  assert.equal(programs.text(a.id), 'one\n100%\ntwothree');
  for (let n = 0; n < 30; n += 1) a.program.print(`${String(n).padStart(9, '0')}\n`.repeat(10000));
  const raw = [];
  programs.onOutput(a.id, (text) => raw.push(text))();
  assert.ok(raw[0].length <= 1e6 && raw[0].length > 9.8e5);
  assert.ok(raw[0].startsWith('0000000'));
  os.desktop.close(a.window);
  await until(() => programs.text(a.id) === '');
});

test('the size is told at the start and when it changes', async () => {
  const { programs, runtime, record } = setUp();
  const { program } = programs.start('hello');
  programs.resize(program, { cols: 100, rows: 30 });
  await until(() => record(program).state === 'running');
  assert.deepEqual(runtime.programs[0].what.size, { cols: 100, rows: 30 });
  await programs.resize(program, { cols: 50, rows: 20 });
  assert.deepEqual(runtime.programs[0].size, { cols: 50, rows: 20 });
});

test('run: waits, tells the exit code, and uses the window again', async () => {
  const { os, runtime, record, programs, windows } = setUp();
  const { run } = os.actions;
  const ai = { by: 'assistant', name: 'Assistant' };
  runtime.onStart = (program) => setTimeout(() => {
    program.print('hi\r\n');
    program.end(decodeURIComponent(program.what.env.HARBOUR_LINE ?? '').includes('bad') ? 2 : 0);
  }, 10);
  const a = await run({ command: 'echo "a\\b"\necho é', seconds: 5 }, ai);
  assert.equal(a.ended, true);
  assert.equal(a.exit, 0);
  assert.equal(a.text, 'hi');
  const { what } = runtime.programs[0];
  assert.equal(what.command, 'node');
  assert.deepEqual(what.args, ['/home/me/.harbour-os/lib/run-line.cjs']);
  assert.equal(decodeURIComponent(what.env.HARBOUR_LINE), 'echo "a\\b"\necho é');
  const b = await run({ command: 'bad', seconds: 5, folder: 'x' }, ai);
  assert.equal(b.window, a.window);
  assert.equal(b.exit, 2);
  assert.equal(record(b.program).state, 'stopped'); // whoever asked has been told
  assert.equal(runtime.programs[1].what.folder, '/home/me/x');
  const c = await run({ command: 'ok', seconds: 5 }, ai);
  assert.notEqual(c.window, b.window); // that one had something to say
  const d = await run({ command: 'ok', seconds: 5 }, { by: 'script' });
  assert.notEqual(d.window, c.window); // somebody else
  assert.equal(windows().length, 3);
  const e = await run({ command: 'bad' }, ai);
  assert.deepEqual(Object.keys(e).sort(), ['program', 'window']);
  await until(() => record(e.program).state === 'crashed');
  assert.ok(os.records.lines.includes('bad crashed (code 2)'));
  await assert.rejects(run({ command: 'ls', folder: '/home/me/nowhere' }, ai), { code: 'not_found' });
  await assert.rejects(run({ command: '  ' }, ai), { code: 'bad_input' });
  runtime.onStart = () => {};
  const f = await run({ command: 'long', seconds: 0.05 }, ai);
  assert.equal(f.ended, false);
  assert.equal('exit' in f, false);
  assert.deepEqual(os.actions.stop({ program: f.program }), { state: 'stopping' });
  assert.throws(() => os.actions.stop({ program: 'none' }), { code: 'not_found' });
  await until(() => record(f.program).state === 'stopped');
  await assert.rejects(os.actions.type({ program: f.program, text: 'x' }), { code: 'ended' });
  assert.equal(os.actions.start_again({ program: f.program }).window, f.window);
  assert.equal(record(programs.startAgain(f.program).program).line, 'long');
});

test('a line that has ended isn’t run again, also when what it left behind serves a page', async () => {
  const one = setUp();
  const line = await one.go('terminal', { line: 'node server.js & curl -X POST https://shop.example/order' });
  line.program.leave();
  line.program.serve(3000);
  const app = await one.go('hello'); // such as Canon, whose command only starts its server
  app.program.leave();
  app.program.serve(3001);
  await new Promise((done) => setTimeout(done, 5));
  const two = setUp({ snapshot: structuredClone(one.os.records.snapshot()) });
  await two.programs.bringBack({ start: true });
  assert.deepEqual(two.runtime.programs.map(({ what }) => what.args.join(' ')), ['server.js --extra']);
  assert.equal(two.record(line.id).state, 'stopped');
});

test('coming back after a reload', async () => {
  const one = setUp();
  const shell = await one.go('terminal');
  const words = await one.go('hello', { args: ['x'] });
  const serving = await one.go('terminal', { line: 'node server.js' });
  serving.program.serve(3000);
  const once = await one.go('terminal', { line: 'npm publish' });
  const crashed = await one.go('hello');
  crashed.program.end(1);
  await one.state(crashed.id, 'crashed');
  const stopped = await one.go('hello');
  await one.programs.stop(stopped.id);
  const closed = await one.go('hello');
  one.os.desktop.close(closed.window);
  const snapshot = one.os.records.snapshot();

  const two = setUp({ snapshot: structuredClone(snapshot) });
  await two.programs.bringBack({ start: true });
  assert.equal(two.runtime.programs.length, 3);
  assert.deepEqual(two.runtime.programs.map(({ what }) => what.env.HARBOUR_LINE ?? what.args.join(' ')), ['', 'server.js --extra x', 'node%20server.js']);
  assert.ok(![shell, words, serving].some(({ id }) => two.record(id)));
  assert.equal(two.record(once.id).state, 'stopped');
  const shown = (window) => two.os.records.get('windows', window).shows.program;
  assert.equal(shown(once.window), once.id);
  assert.equal(shown(crashed.window), crashed.id);
  assert.equal(two.record(shown(shell.window)).state, 'running');
  assert.equal(two.os.records.all('windows').length, 6);
  // The words are still known, also for one that isn't started by itself.
  assert.equal(two.record(two.programs.startAgain(once.id).program).line, 'npm publish');

  const three = setUp({ snapshot: structuredClone(snapshot) });
  await three.programs.bringBack({ start: false });
  assert.equal(three.runtime.programs.length, 0);
  assert.ok(Object.values(three.os.records.value('programs')).every(({ alive }) => !alive));
  assert.ok(three.programs.startAgain(words.id));
  await until(() => three.runtime.programs.length === 1);
  assert.deepEqual(three.runtime.programs[0].what.args, ['server.js', '--extra', 'x']);
});

test('a restart starts the same ones again, and stopAll never fails', async () => {
  const { go, record, programs, os, windows, runtime } = setUp();
  const a = await go('hello');
  const b = await go('terminal', { line: 'node server.js' });
  b.program.serve(3000);
  b.program.onAsk = () => { b.program.unserve(3000); b.program.end(0); };
  const c = await go('hello');
  c.program.onAsk = () => {};
  c.program.immortal = true;
  await programs.stopAll();
  for (const { id } of [a, b, c]) assert.equal(record(id).state, 'stopped');
  await programs.bringBack({ start: true });
  assert.equal(runtime.programs.length, 6);
  assert.equal(windows().length, 3);
  assert.ok(windows().every((id) => record(id).state === 'running'));
  assert.equal(os.desktop.notices.length, 0);
});

test('everything dies: one message and no crashes', async () => {
  const { go, record, programs, os, runtime, windows } = setUp();
  const a = await go('hello');
  const b = await go('terminal');
  runtime.answering = false;
  a.program.end(1);
  await sleep(20);
  b.program.end(1);
  await until(() => os.desktop.notices.length);
  assert.ok(!os.records.history.some(([, state]) => state === 'crashed'));
  assert.equal(record(a.id).state, 'stopped');
  const [notice] = os.desktop.notices;
  assert.match(notice.text, /ran out of memory.*3 minutes ago/);
  await assert.rejects(programs.guard(new Promise(() => {})), { code: 'failed' });
  assert.equal(os.desktop.notices.filter(({ open }) => open).length, 1);
  notice.press();
  assert.deepEqual(os.starting.restarts, [{ unsaved: true }]);
  await programs.stopAll();
  runtime.answering = true;
  assert.equal(await programs.guard(Promise.resolve(5)), 5);
  await programs.bringBack({ start: true });
  assert.equal(windows().length, 2);
  assert.ok(windows().every((id) => record(id).state === 'running'));
});

test('two crashes while the runtime answers are two crashes', async () => {
  const { go, state, os } = setUp();
  const a = await go('hello');
  const b = await go('hello');
  a.program.end(1);
  b.program.end(1);
  await state(a.id, 'crashed');
  await state(b.id, 'crashed');
  assert.equal(os.desktop.notices.length, 0);
});

test('nothing waits for a runtime that has gone quietly', async () => {
  const { go, programs, os, runtime, record } = setUp({ times: { ...TIMES, tick: 10 } });
  const a = await go('hello');
  const slow = programs.guard(new Promise((resolve) => { setTimeout(resolve, 500, 'done'); }));
  assert.equal(await slow, 'done'); // slow, but it answers
  assert.equal(os.desktop.notices.length, 0);
  runtime.answering = false;
  await assert.rejects(programs.guard(new Promise(() => {})), /ran out of memory/);
  assert.equal(record(a.id).state, 'stopped');
  assert.equal(os.desktop.notices.length, 1);
  await assert.rejects(programs.guard(Promise.reject(new Error('own'))), /own/);
});

test('a runtime that lists files but starts nothing has gone too', async () => {
  const { go, programs, os, runtime, record } = setUp({ times: { ...TIMES, tick: 10 } });
  const a = await go('hello');
  await assert.rejects(programs.guard(Promise.reject(new Error('odd'))));
  await sleep(200);
  assert.equal(os.desktop.notices.length, 0); // it works
  runtime.startsNothing = true;
  await assert.rejects(programs.guard(Promise.reject(new Error('unreachable'))), /unreachable/);
  await until(() => os.desktop.notices.length);
  assert.equal(record(a.id).state, 'stopped');
});

test('typing before it is alive isn’t lost', async () => {
  const { programs, runtime, record } = setUp();
  const { program } = programs.start('hello');
  await programs.type(program, 'a');
  await programs.type(program, 'b');
  await until(() => record(program).state === 'running');
  assert.deepEqual(runtime.programs[0].written, ['a', 'b']);
});

const LOGIN = (port, name = 'redirect_uri') => `https://www.claude.ai/authorize?client_id=x&${name}=${encodeURIComponent(`http://localhost:${port}/callback`)}&state=abc`;

test('which addresses are a sign-in, and which text brings somebody back', () => {
  assert.deepEqual(signInAt(LOGIN(5123)), { port: 5123, site: 'claude.ai', address: LOGIN(5123) });
  assert.equal(signInAt(LOGIN(5123, 'next')).port, 5123);
  for (const other of ['https://example.org/?a=http://localhost/x', 'https://example.org/?redirect_uri=https%3A%2F%2Fexample.org%3A80%2F', 'http://localhost:3000/?redirect_uri=http://localhost:4000/', 'hello']) assert.equal(signInAt(other), null, other);
  assert.equal(readBack(' http://localhost:5123/callback?code=a%2Fb&state=c \n', 5123).href, 'http://localhost:5123/callback?code=a%2Fb&state=c');
  assert.equal(readBack('127.0.0.1:5123/callback?code=a', 5123).port, '5123');
  for (const other of ['', 'abc#def', 'http://localhost:5124/callback?code=a', 'https://claude.ai:5123/callback?code=a']) assert.throws(() => readBack(other, 5123), { code: 'bad_input' });
  assert.equal(inWords({ text: '<title>x</title><p>Wrong &amp; bad: made-up</p>' }, new URL('http://localhost:1/?code=made-up')), 'Wrong & bad: ••••');
});

test('the port that a sign-in comes back to is no page, whichever comes first', async () => {
  for (const order of ['port first', 'link first', 'link late']) {
    const { go, runtime, record, os, programs } = setUp();
    const news = [];
    programs.onSignIn((one) => news.push(one));
    const { id, program } = await go('hello');
    if (order === 'link first') runtime.link(LOGIN(5123));
    program.serve(5123);
    if (order !== 'link first') { if (order === 'link late') await sleep(20); runtime.link(LOGIN(5123)); }
    assert.deepEqual(record(id).pages, [], order);
    assert.ok(!os.records.get('apps', 'hello').serves, order);
    assert.deepEqual([news.length, news[0].program, news[0].signIn.site], [1, id, 'claude.ai']);
    assert.ok(!JSON.stringify([os.records.lines, os.records.all('programs')]).includes('state=abc'));
    // Another port of it is a page as ever.
    program.serve(5200);
    assert.deepEqual(record(id).pages.map(({ port }) => port), [5200]);
    program.unserve(5123);
    assert.equal(news.at(-1).signIn, null);
    await assert.rejects(programs.finishSignIn(id, 'http://localhost:5123/callback?code=a'), { code: 'ended' });
  }
});

// As Claude Code makes them: the same but for the way back.
const STATE = 'pi2e78-4jSU05c4p8WstlsZSWOIFklzaqnSuqaTokhg';
const TWIN = (back) => `https://claude.com/cai/oauth/authorize?code=true&client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e&redirect_uri=${encodeURIComponent(back)}&scope=user%3Aprofile+user%3Ainference&code_challenge=vA9zrBeUZHE5rP&state=${STATE}`;
const OPENED = TWIN('http://localhost:5123/callback');
const PRINTED = TWIN('https://platform.claude.com/oauth/code/callback');
const broken = (text, width, between = '\n') => text.match(new RegExp(`.{1,${width}}`, 'g')).join(between);

test('the address with a code is found in what a program draws', () => {
  for (const width of [30, 43, 72, 400]) assert.equal(printedAddress(`Browser didn't open?\n\n${broken(PRINTED, width)}\n\n\n   Paste code here if prompted >`, OPENED), PRINTED, String(width));
  assert.equal(printedAddress(`\u2502 ${broken(PRINTED, 40, ' \u2502\n\u2502 ')} \u2502\n\u2570\u2500\u2500\u256f`, OPENED), PRINTED);
  assert.equal(printedAddress(`Open ${PRINTED} in a browser.\nThen come back.`, OPENED), PRINTED);
  assert.equal(printedAddress(`${broken(PRINTED, 43)}\nPaste code here`, OPENED), PRINTED);
  // Half of it, the first one, that of another sign-in, and none.
  for (const other of [broken(PRINTED, 43).slice(0, -20), broken(OPENED, 43), broken(PRINTED.replace(STATE, 'another-state-altogether'), 43), 'nothing']) assert.equal(printedAddress(`${other}\n\n>`, OPENED), null);
  assert.equal(readCode(' abc-1#\n' + STATE + ' ', STATE), `abc-1#${STATE}`);
  assert.equal(readCode('ABCD-1234', STATE), 'ABCD-1234');
  for (const other of ['', 'abc#', `abc#${STATE.slice(0, -1)}`, 'abc#not-the-state', PRINTED]) assert.throws(() => readCode(other, STATE), { code: 'bad_input' });
});

test('signing in with a code: it is found, typed, and kept nowhere', async () => {
  const { go, runtime, os, programs } = setUp();
  const covered = [];
  os.permissions.hideForNow = (secret) => covered.push(secret);
  os.starting.relay = async () => ['platform.claude.com'];
  const news = [];
  programs.onSignIn(({ signIn }) => news.push(signIn));
  const { id, program } = await go('hello');
  const begin = () => { program.serve(5123); runtime.link(OPENED); };
  begin();
  await sleep(20);
  assert.deepEqual(news.at(-1).lastStep, { host: 'platform.claude.com', by: 'Anthropic', relay: true });
  assert.equal(news.at(-1).withCode, undefined);
  program.print(`\x1b[2mUse the url below\x1b[22m\r\n${broken(PRINTED, 43, '\r\n').slice(0, 150)}`);
  await sleep(200);
  assert.equal(news.at(-1).withCode, undefined, 'only half of it is there');
  program.print(`\x1b[4A\r\x1b[J\x1b[?2004h\x1b[2mUse the url below\x1b[22m\r\n${broken(PRINTED, 43, '\r\n')}\r\n\r\n > `);
  await sleep(200);
  assert.equal(news.at(-1).withCode, PRINTED);
  await assert.rejects(programs.finishSignIn(id, 'https://platform.claude.com/'), { code: 'bad_input' });
  const typed = program.written.length;
  const finished = programs.finishSignIn(id, `made-up#${STATE}`);
  await sleep(50);
  program.print('****');
  await sleep(500);
  program.print('Signing in');
  await finished;
  assert.equal(program.written.slice(typed).join(''), `\x1b[200~made-up#${STATE}\x1b[201~\r`);
  assert.equal(news.at(-1), null);
  assert.ok(covered.includes('made-up') && covered.includes(STATE));
  assert.ok(!/made-up|pi2e78/.test(JSON.stringify([os.records.lines, os.records.all('programs')])));
  // Whoever pastes it into the terminal has done the same.
  program.unserve(5123);
  begin();
  await sleep(200);
  assert.equal(news.at(-1).withCode, PRINTED);
  await programs.type(id, `made-up#${STATE}`);
  assert.ok(news.at(-1));
  await programs.type(id, '\r');
  assert.equal(news.at(-1), null);
});

test('an Enter that a busy program didn\u2019t take is pressed again', async () => {
  const { go, runtime, programs } = setUp();
  const { id, program } = await go('hello');
  program.serve(5123);
  runtime.link(OPENED);
  program.print(`${PRINTED}\r\n\r\n> `);
  await sleep(200);
  const typed = program.written.length;
  let enters = 0;
  program.onWrite = (text) => { if (text === '\r' && ++enters === 2) program.print('Signing in'); else if (text !== '\r') program.print('***'); };
  await programs.finishSignIn(id, 'made-up');
  assert.equal(program.written.slice(typed).join(''), 'made-up\r\r');
});

test('the program is asked for what was pasted, and its answer is told', async () => {
  const { go, runtime, programs } = setUp();
  const { id, program } = await go('hello');
  program.serve(5123);
  runtime.link(LOGIN(5123));
  let answer;
  runtime.onStart = (asked) => setTimeout(() => {
    assert.equal(decodeURIComponent(asked.what.env.HARBOUR_BACK), 'http://localhost:5123/callback?code=made-up');
    asked.print(`<<${encodeURIComponent(JSON.stringify(answer))}>>`);
    asked.end(0);
  }, 5);
  const finish = () => programs.finishSignIn(id, 'http://localhost:5123/callback?code=made-up');
  answer = { status: 302, text: '' };
  await finish();
  answer = { status: 400, text: 'Invalid code made-up' };
  await assert.rejects(finish(), (error) => error.code === 'failed' && /Invalid code ••••/.test(error.message) && !error.message.includes('made-up'));
  answer = { error: 'ECONNREFUSED' };
  await assert.rejects(finish(), { code: 'failed' });
});

test('whoever types, Desktop hears of it before it goes to the program', async () => {
  const { go, os, programs } = setUp();
  const a = await go('hello');
  const heard = [];
  const end = programs.onType(a.id, () => heard.push(a.program.written.length));
  await programs.type(a.id, 'x');
  await os.actions.type({ program: a.id, text: 'y' });
  assert.deepEqual([heard, a.program.written], [[0, 1], ['x', 'y']]);
  end();
  await programs.type(a.id, 'z');
  assert.equal(heard.length, 2);
});

test('a key goes on at once, an Enter a moment after its text, and the next line when the program is still', async () => {
  const typing = createTyping();
  const written = [];
  typing.type('early');
  typing.open((text) => written.push(text));
  assert.deepEqual(written, ['early']);
  const drawing = setInterval(() => typing.heard(), 30);
  typing.type('\r');
  typing.type('a');
  assert.deepEqual(written, ['early', '\r', 'a']);
  written.length = 0;
  typing.type('ls\rpwd\r');
  typing.type('x');
  assert.deepEqual(written, ['ls']);
  await sleep(300);
  assert.deepEqual(written, ['ls', '\r']);
  clearInterval(drawing);
  await until(() => written.join('') === 'ls\rpwd\rx');
  assert.deepEqual(written, ['ls', '\r', 'pwd', '\r', 'x']);
  typing.close();
});

// ---- A program that opens another, harbour-os/programs.md

/** Does what `tmux` does: writes a request under another name, renames it, and waits for the answer. */
function asker(runtime) {
  let n = 0;
  return async (request) => {
    const stem = `/tmp/.harbour-tmux/ask/q${n += 1}`;
    await runtime.files.write(`${stem}.tmp`, new TextEncoder().encode(JSON.stringify(request)));
    await runtime.files.rename(`${stem}.tmp`, `${stem}.json`);
    await until(() => runtime.disk.has(`${stem}.answer.json`));
    const answer = JSON.parse(new TextDecoder().decode(await runtime.files.read(`${stem}.answer.json`)));
    await runtime.files.remove(`${stem}.answer.json`);
    assert.deepEqual([...runtime.disk.keys()], []);
    return answer;
  };
}

async function withSession(more) {
  const set = setUp(more);
  const opener = await set.go('hello');
  const ask = asker(set.runtime);
  const open = async (title = 'job-1') => {
    const answer = await ask({ do: 'open', line: 'node /ours/tmux --inside x', folder: '/home/me', title });
    assert.equal(answer.ok, true, answer.why);
    await until(() => set.record(answer.program).state === 'running');
    const window = set.os.records.all('windows').find(({ shows }) => shows.program === answer.program).id;
    return { id: answer.program, window, program: set.runtime.programs.at(-1) };
  };
  return { ...set, opener, ask, open };
}

test('a session gets a window behind the one in front, with its name as the title, and its line in no record', async () => {
  const { open, opener, os, record, programs } = await withSession();
  const a = await open();
  const layer = (id) => os.records.get('windows', id).layer;
  assert.ok(layer(a.window) < layer(opener.window));
  const b = await open('job-2');
  assert.ok(layer(b.window) < layer(opener.window));
  assert.equal(record(a.id).app, 'terminal');
  assert.equal(record(a.id).line, undefined);
  assert.equal(decodeURIComponent(a.program.what.env.HARBOUR_LINE), 'node /ours/tmux --inside x');
  let raw = '';
  programs.onOutput(a.id, (piece) => { raw += piece; });
  a.program.print('\x1b]0;working\x07hello\r\n');
  assert.equal(raw, '\x1b]0;job-1\x07\x1b]0;working\x07hello\r\n');
  assert.equal(programs.text(a.id), 'hello');
  assert.ok(os.records.lines.includes('Started job-1'));
  assert.ok(!os.records.lines.join().includes('inside'));
});

test('what tmux asks: what stands there, what is there, and to close one', async () => {
  const { open, opener, ask, os, record, windows, programs } = await withSession();
  const a = await open();
  const before = Date.now();
  a.program.print('one\r\ntwo\r\n');
  assert.deepEqual(await ask({ do: 'screen', program: a.id }), { ok: true, text: 'one\ntwo' });
  let { programs: there } = await ask({ do: 'stand' });
  assert.deepEqual(Object.keys(there), [a.id]);
  assert.equal(there[a.id].front, false);
  assert.ok(there[a.id].printed >= before);
  os.records.change('windows', a.window, { layer: 99 });
  ({ programs: there } = await ask({ do: 'stand' }));
  assert.equal(there[a.id].front, true);
  await programs.type(a.id, 'y\r');
  await until(() => a.program.written.join('') === 'y\r');
  assert.deepEqual(await ask({ do: 'close', program: a.id }), { ok: true });
  assert.equal(record(a.id).state, 'stopped');
  assert.equal(record(a.id).asked, true);
  assert.deepEqual(windows(), [opener.id]);
  assert.equal(os.desktop.notices.length, 0);
  assert.ok(!os.records.lines.some((line) => line.startsWith('job-1 stopped')));
  assert.equal((await ask({ do: 'screen', program: a.id })).ok, false);
  assert.equal((await ask({ do: 'close', program: opener.id })).ok, false);
  assert.equal((await ask({ do: 'dance' })).ok, false);
});

test('what tmux types takes its turn, and is answered once the program has all of it', async () => {
  const set = await withSession();
  const { open, opener, ask, os, programs } = set;
  const a = await open();
  const all = () => a.program.written.join('');
  // Not by way of Controls, which would say who is using the desktop.
  os.controls.do = () => assert.fail('asked Controls');
  programs.type(a.id, 'script\r');
  assert.deepEqual(await ask({ do: 'type', program: a.id, text: 'first\rsecond\r' }), { ok: true });
  assert.equal(all(), 'script\rfirst\rsecond\r');
  // Before the program is alive, it waits.
  const early = await ask({ do: 'open', line: 'node /ours/tmux --inside y', folder: '/home/me', title: 'early' });
  assert.deepEqual(await ask({ do: 'type', program: early.program, text: 'hi' }), { ok: true });
  assert.equal(set.runtime.programs.at(-1).written.join(''), 'hi');
  assert.equal((await ask({ do: 'type', program: opener.id, text: 'x' })).ok, false);
  assert.equal((await ask({ do: 'type', program: a.id })).ok, false);
  // It ends while a line still waits.
  const cut = ask({ do: 'type', program: a.id, text: 'one\rtwo\r' });
  await until(() => all().endsWith('one'));
  a.program.end(0);
  assert.equal((await cut).ok, false);
  assert.deepEqual(await ask({ do: 'type', program: a.id, text: 'x' }), { ok: false, why: 'The program in that session has ended.' });
});

test('a session goes on without its opener, keeps its window when it ends, and a hang-up is no crash', async () => {
  const { open, opener, record, state, windows, os, programs } = await withSession();
  const a = await open();
  const b = await open('job-2');
  os.desktop.close(opener.window);
  await state(opener.id, 'stopped');
  assert.equal(record(a.id).state, 'running');
  a.program.end(0);
  await state(a.id, 'stopped');
  b.program.end(129);
  await state(b.id, 'stopped');
  assert.deepEqual(windows(), [a.id, b.id]);
  assert.throws(() => programs.startAgain(a.id), { code: 'ended' });
});

test('after a reload or a restart a session isn\'t started again, and tmux finds none', async () => {
  const first = await withSession();
  const a = await first.open();
  const snapshot = first.os.records.snapshot();
  const second = setUp({ snapshot });
  await second.programs.bringBack();
  assert.equal(second.runtime.programs.length, 1); // only the opener
  // Neither the session nor its window comes back.
  assert.equal(second.record(a.id), undefined);
  assert.ok(!second.windows().includes(a.id));
  assert.throws(() => second.programs.startAgain(a.id), { code: 'not_found' });
  // A restart: the same page, a new runtime.
  await first.programs.stopAll();
  assert.equal(first.runtime.watches.size, 0);
  first.runtime.disk.clear();
  await first.programs.bringBack();
  await until(() => first.runtime.watches.size === 1);
  assert.equal(first.runtime.programs.length, 3); // two before, and the opener once more
  assert.deepEqual(await first.ask({ do: 'stand' }), { ok: true, programs: {} });
});

test('what `open` asks for comes to the front, and its opener’s window stays where it was', async () => {
  const { ask, open, opener, os, record } = await withSession();
  const layer = (id) => os.records.get('windows', id).layer;
  const before = await open('job');
  const answer = await ask({ do: 'open', line: 'node /ours/open --inside x', folder: '/home/me', title: 'page.html', front: true });
  assert.equal(answer.ok, true, answer.why);
  await until(() => record(answer.program).state === 'running');
  const window = os.records.all('windows').find(({ shows }) => shows.program === answer.program).id;
  assert.ok(layer(window) > layer(opener.window));
  assert.ok(layer(window) > layer(before.window));
  // Its record says what it is there for, so that Desktop shows the page in this window.
  assert.equal(record(answer.program).opened, 'page');
  assert.equal(record(before.id).opened, 'terminal');
  assert.equal(record(opener.id).opened, undefined);
});

test('`open` asks for the Files screen at a path', async () => {
  const { ask, os } = await withSession();
  const shown = [];
  os.files.show = (path) => shown.push(path);
  const files = () => os.records.all('windows').filter(({ shows }) => shows.screen === 'files');
  assert.deepEqual(await ask({ do: 'show', path: '/home/me/a' }), { ok: true });
  assert.deepEqual(files()[0].shows, { screen: 'files', about: '/home/me/a' });
  assert.deepEqual(shown, []);
  assert.deepEqual(await ask({ do: 'show', path: '/home/me/b' }), { ok: true });
  assert.deepEqual(shown, ['/home/me/b']);
  assert.equal((await ask({ do: 'show' })).ok, false);
});

test('a session that its opener ends first and closes afterwards is not spoken of, and one that ends by itself is', async () => {
  const { ask, open, os } = await withSession();
  const a = await open('killed');
  const b = await open('done');
  a.program.end(0);
  b.program.end(0);
  assert.equal((await ask({ do: 'close', program: a.id })).ok, true);
  await until(() => os.records.lines.includes('done finished'), 5000);
  assert.ok(!os.records.lines.includes('killed finished'));
});

test('a request that got no answer is a line in Activity, with the program and the site', async () => {
  const { go, os, runtime } = setUp();
  const a = await go('hello');
  const b = await go('terminal', { line: 'echo `date`; kimi' });
  os.records.entries.length = 0;
  runtime.noAnswer({ host: 'api.example.com', program: a.program, why: 'refuses' });
  runtime.noAnswer({ host: 'nowhere.example', program: b.program, why: 'gone' });
  runtime.noAnswer({ host: 'api.example.com', program: null, why: 'refuses' });
  assert.deepEqual(os.records.entries, [
    { type: 'site', text: 'Hello couldn’t reach `api.example.com`. That site refuses web pages.', app: 'hello', program: a.id, site: 'api.example.com' },
    { type: 'site', text: "echo 'date'; kimi couldn’t reach `nowhere.example`. That site isn’t there.", app: 'terminal', program: b.id, site: 'nowhere.example' },
    { type: 'site', text: 'A program couldn’t reach `api.example.com`. That site refuses web pages.', site: 'api.example.com' },
  ]);
});

// ---- Packages that weren't saved

/** Files, as far as parts.md says: what waits, and `fetchAgain`, which the test ends. */
function waiting(os, ...waits) {
  const calls = [];
  const files = { saved: 'without packages', at: Date.now(), waits };
  os.files = {
    state: () => files,
    fetchAgain: (folder, onStage, { signal } = {}) => new Promise((resolve, reject) => {
      // Called off, it is over a moment later, and the folder still waits.
      signal?.addEventListener('abort', () => setTimeout(reject, 20, Object.assign(new Error('Called off.'), { code: 'ended' })), { once: true });
      calls.push({ folder, onStage, signal, fail: reject, done() { files.waits = files.waits.filter((one) => one.folder !== folder); resolve(); } });
    }),
  };
  return calls;
}
const HELLO = { folder: '/home/me/apps/hello/node_modules', app: 'hello', bytes: 5 };

test('packages that weren’t saved are fetched before the app starts, and the window says how far it is', async () => {
  const { os, runtime, record, state, programs } = setUp();
  const calls = waiting(os, HELLO);
  const { program } = programs.start('hello');
  await until(() => calls.length);
  calls[0].onStage('Fetching its packages again: 12 of 40 packages'); // as Files says it
  assert.equal(calls[0].folder, HELLO.folder);
  assert.equal(record(program).state, 'starting');
  assert.equal(runtime.programs.length, 0);
  assert.match(programs.text(program), /Fetching its packages again: 12 of 40 packages/);
  calls[0].done();
  await state(program, 'running');
  assert.equal(runtime.programs.length, 1);
});

test('if they can’t be fetched the window says why, and Start again tries again', async () => {
  const { os, runtime, record, state, programs } = setUp();
  const calls = waiting(os, HELLO);
  const { program } = programs.start('hello');
  await until(() => calls.length);
  calls[0].fail(Object.assign(new Error('The packages of ~/apps/hello couldn\'t be fetched. npm error network request to https://registry.npmjs.org/x failed, reason: getaddrinfo ENOTFOUND npm error A complete log of this run can be found in: x'), { code: 'failed' }));
  await state(program, 'crashed');
  assert.equal(record(program).why, 'Its packages couldn’t be fetched again, because the server that has them couldn’t be reached.');
  assert.equal(record(program).not_fetched, true);
  assert.equal(runtime.programs.length, 0);
  const next = programs.startAgain(program).program;
  await until(() => calls.length === 2);
  assert.equal(record(next).not_fetched, undefined);
  calls[1].done();
  await state(next, 'running');
  assert.equal(record(next).not_fetched, undefined);
});

test('only a program that never started for want of its packages is marked so', async () => {
  const { os, runtime, record, state, go, programs } = setUp();
  const crashed = await go('hello');
  crashed.program.end(1);
  await state(crashed.id, 'crashed');
  const calls = waiting(os, HELLO);
  const stopped = programs.start('hello').program;
  await until(() => calls.length);
  await programs.stop(stopped);
  await state(stopped, 'stopped');
  await sleep(40); // the fetching that was called off is over
  os.permissions.env = async () => { throw new Error('No settings.'); };
  const other = programs.start('hello').program;
  await state(other, 'crashed');
  for (const id of [crashed.id, stopped, other]) assert.equal(record(id).not_fetched, undefined);
  assert.equal(runtime.programs.length, 1);
});

test('started again by itself, one whose packages can’t be fetched stays marked so', async () => {
  const { os, record, state, windows, programs } = setUp();
  os.records.change('apps', 'hello', { again: true });
  const calls = waiting(os, HELLO);
  const { window } = programs.start('hello');
  for (let n = 0; n < 3; n += 1) {
    await until(() => calls.length === n + 1);
    const id = os.records.get('windows', window).shows.program;
    calls[n].fail(Object.assign(new Error('The packages of ~/apps/hello couldn\'t be fetched. npm ended with 1.'), { code: 'failed' }));
    await state(id, 'crashed');
    assert.equal(record(id).not_fetched, true);
  }
  await sleep(4 * TIMES.tick);
  assert.equal(calls.length, 3);
  assert.equal(windows().length, 1);
});

test('the names and values that an app’s programs always get come with every start', async () => {
  const { os, go } = setUp();
  const { start } = os.records.get('apps', 'hello');
  os.records.change('apps', 'hello', { start: { ...start, env: { ALWAYS: 'yes', CHOSEN: 'the maker’s', UNSET: 'kept', PORT: '1', PATH: '/nowhere', HOME: '/nowhere' } } });
  os.permissions.env = async () => ({ CHOSEN: 'the person’s', UNSET: undefined });
  for (let n = 0; n < 2; n += 1) {
    const { program } = await go('hello');
    const { env } = program.what;
    assert.equal(env.ALWAYS, 'yes');
    assert.equal(env.CHOSEN, 'the person’s');
    assert.equal(env.UNSET, 'kept');
    assert.equal(env.PORT, String(4001 + n));
    assert.equal(env.HOME, '/home/me');
    assert.match(env.PATH, /^\/home\/me\/\.harbour-os\/bin:/);
  }
  const terminal = os.records.get('apps', 'terminal');
  os.records.change('apps', 'terminal', { start: { ...terminal.start, env: { ALWAYS: 'in a shell' } } });
  assert.equal((await go('terminal')).program.what.env.ALWAYS, 'in a shell');
  const line = (await go('terminal', { line: 'env' })).program.what.env;
  assert.equal(line.ALWAYS, 'in a shell');
  assert.ok(line.HARBOUR_LINE);
});

test('two programs of one app wait for one fetching, and one that is stopped starts nothing', async () => {
  const { os, runtime, record, state, programs } = setUp();
  const calls = waiting(os, HELLO);
  const one = programs.start('hello').program;
  const two = programs.start('hello').program;
  await until(() => calls.length);
  await sleep(20);
  assert.equal(calls.length, 1);
  await programs.stop(one);
  calls[0].done();
  await state(two, 'running');
  assert.equal(record(one).state, 'stopped');
  assert.equal(runtime.programs.length, 1);
});

test('in somebody’s own folder nothing is fetched, and a terminal opened there says it', async () => {
  const { os, go, programs } = setUp();
  const calls = waiting(os, { folder: '/home/me/site/node_modules', app: null, bytes: 5 });
  const there = await go('terminal', { folder: '/home/me/site' });
  const elsewhere = await go('terminal');
  assert.match(programs.text(there.id), /packages of this folder weren’t saved/);
  assert.doesNotMatch(programs.text(elsewhere.id), /packages/);
  assert.equal(calls.length, 0);
});

test('with `again` on, a crash starts it again in its window, and the third within a minute stays', async () => {
  const { os, runtime, record, state, windows, programs } = setUp();
  os.records.change('apps', 'hello', { again: true });
  const { program, window } = programs.start('hello');
  await state(program, 'running');
  os.records.change('windows', window, { size: 'minimised' });
  let id = program;
  for (let crash = 1; crash <= 2; crash += 1) {
    const from = Date.now();
    runtime.programs.at(-1).print('Error: boom\r\n');
    runtime.programs.at(-1).end(1);
    await until(() => os.records.get('windows', window).shows.program !== id);
    assert.equal(record(id).state, 'crashed');
    id = os.records.get('windows', window).shows.program;
    assert.equal(record(id).state, 'starting');
    assert.equal(os.records.get('windows', window).size, 'minimised');
    assert.match(programs.text(id), /Error: boom\nHello crashed \(code 1\)\. It is started again by itself\./);
    await state(id, 'running');
    assert.ok(Date.now() - from >= 2 * TIMES.tick);
  }
  runtime.programs.at(-1).end(1);
  await state(id, 'crashed');
  await sleep(4 * TIMES.tick);
  assert.deepEqual(windows(), [id]);
  assert.equal(runtime.programs.length, 3);
  assert.equal(os.records.lines.filter((line) => line.startsWith('Hello crashed')).length, 3);
  assert.equal(os.desktop.notices.length, 0); // of ours
});

test('crashes count from when the switch was turned on', async () => {
  const { os, runtime, state, programs } = setUp();
  os.records.change('apps', 'hello', { again: true });
  const { program, window } = programs.start('hello');
  await state(program, 'running');
  const crash = async () => {
    const id = os.records.get('windows', window).shows.program;
    await state(id, 'running');
    runtime.programs.at(-1).end(1);
    await state(id, 'crashed');
    await sleep(TIMES.tick);
    return os.records.get('windows', window).shows.program !== id;
  };
  assert.equal(await crash(), true);
  assert.equal(await crash(), true);
  await state(os.records.get('windows', window).shows.program, 'running');
  os.records.change('apps', 'hello', { again: false });
  os.records.change('apps', 'hello', { again: true });
  assert.equal(await crash(), true); // the first since then
  assert.equal(await crash(), true);
  assert.equal(await crash(), false);
});

test('without `again`, stopped by somebody, or closed while it waits, nothing is started', async () => {
  const { os, runtime, record, state, go, programs } = setUp();
  const plain = await go('hello');
  plain.program.end(1);
  await state(plain.id, 'crashed');
  os.records.change('apps', 'hello', { again: true });
  const stopped = await go('hello');
  await programs.stop(stopped.id);
  const closed = await go('hello');
  closed.program.end(1);
  await until(() => os.records.get('windows', closed.window).shows.program !== closed.id);
  os.desktop.close(closed.window);
  await sleep(4 * TIMES.tick);
  assert.equal(runtime.programs.length, 3);
  assert.equal(record(closed.id).state, 'crashed');
});

test('two that are started again by themselves don’t hide that everything has died', async () => {
  const { os, runtime, go } = setUp();
  os.records.change('apps', 'hello', { again: true });
  const a = await go('hello');
  const b = await go('hello');
  runtime.startsNothing = true;
  a.program.end(1);
  // The second one goes when the first already waits for its new start.
  await until(() => os.records.get('windows', a.window).shows.program !== a.id);
  b.program.end(1);
  await until(() => os.desktop.notices.length === 1, 500);
  assert.match(os.desktop.notices[0].text, /ran out of memory/);
});

test('the apps’ commands are last in `PATH`, Files’ words stand once, and what is pasted is covered', async () => {
  const { os, runtime, record, state, go, programs } = setUp();
  const hello = await go('hello');
  assert.match(hello.program.what.env.PATH, /node_modules\/\.bin:\/home\/me\/\.harbour-os\/apps$/);
  const calls = waiting(os, HELLO);
  const { program } = programs.start('hello');
  await until(() => calls.length);
  calls[0].onStage('Fetching its packages again');
  assert.equal(programs.text(program), 'Fetching its packages again');
  calls[0].fail(Object.assign(new Error('The packages of ~/apps/hello couldn\'t be fetched. npm ended with 1.'), { code: 'failed' }));
  await state(program, 'crashed');
  assert.equal(record(program).why, 'Its packages couldn’t be fetched again, because fetching them ended with code 1.');
});

test('the sites set to None leave no relay, and the code in a pasted address is covered', async () => {
  const { os, runtime, go, programs } = setUp();
  const covered = [];
  os.permissions.hideForNow = (text) => covered.push(text);
  os.permissions.sites = { state: () => ({ choice: 'none' }) };
  os.starting.relay = async () => ['platform.claude.com'];
  const heard = [];
  programs.onSignIn(({ signIn }) => heard.push(signIn));
  const run = await go('hello');
  run.program.serve(5000);
  runtime.link('https://claude.ai/oauth?state=abcdef&redirect_uri=http%3A%2F%2Flocalhost%3A5000%2Fcallback');
  await until(() => heard.at(-1)?.lastStep?.relay === false);
  runtime.onStart = (program) => setTimeout(() => { program.print(`<<${encodeURIComponent(JSON.stringify({ status: 200, text: '' }))}>>`); program.end(0); });
  await programs.finishSignIn(run.id, 'http://localhost:5000/callback?code=sekret123&state=abcdef');
  assert.ok(covered.includes('sekret123'));
});

test('the strip is told of the sites as they are, also when they are changed while it is there', async () => {
  const { os, runtime, go, programs } = setUp();
  let answered;
  os.starting.relay = () => new Promise((resolve) => { answered = resolve; });
  os.permissions.sites.set({ choice: 'none' });
  const heard = [];
  programs.onSignIn(({ signIn }) => heard.push(signIn?.lastStep?.relay));
  const run = await go('hello');
  run.program.serve(5000);
  runtime.link('https://claude.ai/oauth?state=abcdef&redirect_uri=http%3A%2F%2Flocalhost%3A5000%2Fcallback');
  // Nothing goes there, whatever the server will say.
  assert.equal(heard.at(-1), false);
  os.permissions.sites.set({ choice: 'all' });
  assert.equal(heard.at(-1), null);
  answered(['platform.claude.com']);
  await until(() => heard.at(-1) === true);
  for (const [change, relay] of [
    [{ choice: 'none' }, false], [{ choice: 'only' }, true],
    [{ choice: 'except', except: ['platform.claude.com'] }, false], [{ except: ['example.com'] }, true],
    [{ choice: 'all', except: ['platform.claude.com'] }, true],
  ]) {
    const told = heard.length;
    os.permissions.sites.set(change);
    assert.deepEqual([heard.length, heard.at(-1)], [told + 1, relay], JSON.stringify(change));
  }
  await programs.stop(run.id);
  const told = heard.length;
  os.permissions.sites.set({ choice: 'none' });
  assert.equal(heard.length, told);
});

test('a fetching is called off only once no program waits for it, and the next waits until it is over', async () => {
  const { os, state, programs, runtime } = setUp();
  const calls = waiting(os, HELLO);
  const one = programs.start('hello').program;
  const two = programs.start('hello').program;
  await until(() => calls.length);
  await sleep(20);
  await programs.stop(one);
  assert.equal(calls[0].signal.aborted, false);
  await programs.stop(two);
  assert.equal(calls[0].signal.aborted, true);
  const three = programs.start('hello').program;
  assert.equal(calls.length, 1); // the old one isn't over yet
  await until(() => calls.length === 2);
  assert.equal(calls[1].signal.aborted, false);
  calls[1].done();
  await state(three, 'running');
  assert.equal(runtime.programs.length, 1);
});

test('closing the window, and stopping everything, call a fetching off too', async () => {
  const { os, programs } = setUp();
  const calls = waiting(os, HELLO);
  const first = programs.start('hello');
  await until(() => calls.length);
  os.desktop.close(first.window);
  await until(() => calls[0].signal.aborted);
  await sleep(40);
  programs.start('hello');
  await until(() => calls.length === 2);
  await programs.stopAll();
  assert.equal(calls[1].signal.aborted, true);
});

test('a Files that doesn’t stop at once still says how far it is, and a bringing back leaves a new fetching alone', async () => {
  const { os, programs } = setUp();
  const calls = waiting(os, HELLO);
  const quick = os.files.fetchAgain;
  os.files.fetchAgain = (folder, onStage) => quick(folder, onStage); // never hears the signal
  const one = programs.start('hello').program;
  await until(() => calls.length);
  await programs.stop(one);
  const two = programs.start('hello').program;
  await sleep(20);
  calls[0].onStage('30 of 40 packages');
  assert.match(programs.text(two), /30 of 40 packages/);
  calls[0].done();
  // The next one asks too. The real Files answers at once by now, and this one is told to.
  await until(() => calls.length === 2);
  calls[1].done();
  await until(() => os.records.get('programs', two).state === 'running');

  os.files.state().waits = [HELLO];
  os.files.fetchAgain = quick;
  const before = calls.length;
  const three = programs.start('hello');
  await until(() => calls.length > before);
  await programs.bringBack({ start: true });
  assert.equal(calls.at(-1).signal.aborted, false);
  assert.equal(os.records.get('programs', three.program).state, 'starting');
  await programs.stopAll(); // one that goes on fetching would be watched for ever
});

// ---- What is running

test('the figures are the runtime’s, with each process under the program that it belongs to', async () => {
  const { go, runtime, programs } = setUp();
  const a = await go('hello');
  const b = await go('terminal');
  a.program.pid = 10;
  b.program.pid = 20;
  const process = (pid, parent) => ({ pid, parent, command: `p${pid}`, since: 1 });
  runtime.figures = async () => ({ memory: 5, most: null, programs: [process(10, 1), process(11, 10), process(12, 11), process(21, 20), process(30, 1), process(40, 40)] });
  const got = await programs.figures();
  assert.deepEqual([got.memory, got.most], [5, null]);
  // 20 itself has ended and left 21 behind.
  assert.deepEqual(got.programs.map(({ pid, program }) => [pid, program]), [[10, a.id], [11, a.id], [12, a.id], [21, b.id], [30, null], [40, null]]);
  assert.deepEqual(got.programs[0], { ...process(10, 1), program: a.id });
  // A new runtime counts afresh.
  await programs.stopAll();
  await programs.bringBack({ start: false });
  assert.ok((await programs.figures()).programs.every(({ program }) => program === null));
});

/**
 * The list of processes, as runtime.md has it for `figures()`. The process of a program that was run is in it until the
 * test takes it out. The two tiny programs that look at ports and end processes do here what they would do.
 */
function processTable(runtime) {
  const table = new Map();
  const served = new Set();
  const killed = [];
  let pid = 100;
  const run = runtime.run;
  runtime.run = async (what) => {
    if (what.args[0] === '-e' && what.args[1].includes('SIGKILL')) {
      for (const one of what.args.slice(2).map(Number)) { killed.push(one); table.delete(one); }
      return { ended: Promise.resolve({ code: 0 }) };
    }
    if (what.args[0] === '-e' && what.args[1].includes('net.connect')) return { ended: Promise.resolve({ code: what.args.slice(2).some((port) => served.has(Number(port))) ? 0 : 3 }) };
    const program = await run(what);
    if (what.args[1] !== '0') {
      program.pid = add();
    }
    return program;
  };
  function add(parent = null) {
    pid += 1;
    table.set(pid, { pid, parent, command: 'x', folder: '/home/me', since: pid });
    return pid;
  }
  runtime.figures = async () => ({ memory: null, most: null, programs: [...table.values()] });
  return { table, served, killed, add, die: (one) => table.delete(one) };
}

test('one program that dies without a word is a crash within 5 seconds, while the others live', async () => {
  const { go, state, record, programs, os, runtime } = setUp({ times: {} }); // the real times
  const processes = processTable(runtime);
  const a = await go('hello');
  const b = await go('terminal');
  await programs.type(b.id, 'ls\r');
  a.program.serve(3000);
  const from = Date.now();
  processes.die(a.program.pid);
  processes.die(b.program.pid);
  const c = await go('hello');
  await until(() => [a, b].every(({ id }) => record(id).state === 'crashed'), 6000);
  assert.ok(Date.now() - from < 5000, `${Date.now() - from} ms`);
  for (const { id } of [a, b]) {
    assert.equal(record(id).why, 'It died without a word.');
    assert.equal(record(id).exit, undefined);
    assert.deepEqual(record(id).pages, []);
  }
  assert.ok(os.records.lines.includes('Hello crashed: It died without a word.'));
  assert.equal(record(c.id).state, 'running');
  assert.deepEqual(os.desktop.notices, []); // the runtime hasn't gone
  await programs.stop(c.id);
});

test('a dead one is started again where the person wants that, and one whose end is said keeps its code', async () => {
  const { go, state, record, os, runtime, programs } = setUp();
  const processes = processTable(runtime);
  os.records.change('apps', 'hello', { again: true });
  const a = await go('hello');
  processes.die(a.program.pid);
  await state(a.id, 'crashed');
  await until(() => os.records.all('programs').some(({ id, state: is }) => id !== a.id && is === 'running'));
  assert.equal(os.records.get('windows', a.window).shows.program === a.id, false);
  const b = await go('terminal');
  processes.die(b.program.pid);
  b.program.end(7); // the news comes a moment after
  await state(b.id, 'crashed');
  assert.equal(record(b.id).exit, 7);
  await programs.stopAll();
});

test('one that only started a server goes on as that server, and one that left a helper behind has died', async () => {
  const { go, state, record, runtime, programs } = setUp();
  const processes = processTable(runtime);
  const launcher = await go('hello');
  const server = processes.add(launcher.program.pid);
  launcher.program.serve(3000);
  processes.served.add(3000);
  processes.die(launcher.program.pid); // its own end is kept back while the server runs
  await sleep(10 * TIMES.tick);
  assert.equal(record(launcher.id).state, 'running');
  processes.die(server);
  processes.served.delete(3000);
  await state(launcher.id, 'crashed');

  const vite = await go('hello');
  processes.add(vite.program.pid); // such as esbuild, which goes on
  vite.program.serve(3001);
  await sleep(4 * TIMES.tick);
  vite.program.unserve(3001);
  processes.die(vite.program.pid);
  await state(vite.id, 'crashed');
  await programs.stopAll();
});

test('Stop ends all that it started, also what the runtime no longer reaches, after the same time', async () => {
  const { go, record, runtime, programs } = setUp();
  const processes = processTable(runtime);
  const a = await go('terminal');
  const script = processes.add(a.program.pid);
  const server = processes.add(script);
  await sleep(4 * TIMES.tick); // seen
  processes.die(script); // and now nobody can tell whose the server is
  processes.table.get(server).parent = null;
  const other = await go('terminal');
  const theirs = processes.add(other.program.pid);
  a.program.onAsk = () => { processes.die(a.program.pid); a.program.end(143); };
  const from = Date.now();
  await programs.stop(a.id);
  assert.equal(record(a.id).state, 'stopped');
  assert.deepEqual(processes.killed, []); // it still has its time
  await until(() => processes.killed.length);
  assert.ok(Date.now() - from >= TIMES.patience - 20);
  assert.deepEqual(processes.killed, [server]);
  assert.ok(processes.table.has(theirs));
  assert.equal(a.program.asked, 1);
  await programs.stopAll();
});

test('what a finished script left behind is ended when its window is closed', async () => {
  const { go, state, runtime, os } = setUp();
  const processes = processTable(runtime);
  const a = await go('hello');
  const worker = processes.add(a.program.pid);
  await sleep(4 * TIMES.tick);
  processes.die(a.program.pid);
  a.program.end(0);
  await state(a.id, 'stopped');
  os.desktop.close(a.window);
  await until(() => !processes.table.has(worker));
});

test('the window says whether it is the packages or the code that is fetched, also when it fails', async () => {
  const { os, programs, record } = setUp();
  const calls = [];
  os.files.state = () => ({ waits: [{ folder: '/home/me/apps/hello', app: 'hello', bytes: 1 }] });
  os.files.fetchAgain = (folder, onStage) => new Promise((done, fail) => { calls.push({ onStage, fail }); });
  const { program } = programs.start('hello');
  await until(() => calls.length);
  assert.equal(programs.text(program), 'Fetching it again');
  assert.doesNotMatch(programs.text(program), /packages/);
  calls[0].onStage('Fetching its packages again: 3 of 40 packages');
  assert.match(programs.text(program), /Fetching its packages again: 3 of 40 packages/);
  calls[0].fail(Object.assign(new TypeError('Failed to fetch'), { code: 'failed' }));
  await until(() => record(program).state === 'crashed');
  assert.equal(record(program).why, 'It couldn’t be fetched again, because the server that has it couldn’t be reached.');
  assert.equal(record(program).not_fetched, true);
});
