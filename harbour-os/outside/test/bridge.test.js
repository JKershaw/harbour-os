// The file and the desktop's end of the connection together, in plain Node. Only the screen and `os` are stand-ins.
import assert from 'node:assert/strict';
import net from 'node:net';
import { after, describe, test } from 'node:test';
import { createConnection, question } from '../connection.js';
import { inputFor, toolsFor } from '../tools.js';
import { aiProgram, servedFrom } from './client.js';
import { ACTIONS, standIn, until } from './desktop.js';

const PORT = 47_000 + (process.pid % 500);
const running = [];
const sockets = [];

/**
 * A browser's WebSocket says which page it is on; Node's has to be told. A browser's also always says that
 * it closed, which Node's own leaves out in some versions when it never got in, so that is made up for.
 */
class FromPage extends WebSocket {
  constructor(url, origin = 'http://localhost:3000') {
    super(url, { headers: { origin } });
    sockets.push(this);
    let closed = false;
    this.addEventListener('close', () => { closed = true; });
    this.addEventListener('error', () => setTimeout(() => {
      if (!closed && this.readyState !== WebSocket.OPEN) this.dispatchEvent(Object.assign(new Event('close'), { code: 1006 })); // Node 22 has no CloseEvent
    }, 50));
  }
}

function start(options) {
  const program = aiProgram({ port: PORT, ...options });
  running.push(program);
  return program;
}

function desktop(options) {
  const stand = standIn();
  const connection = createConnection(stand.os, { WebSocket: FromPage, address: `ws://127.0.0.1:${PORT}`, retryEvery: 100, retryFor: 1500, ...options });
  return { ...stand, connection };
}

const listening = (program) => until(() => program.stderr().includes('waiting for the desktop'), 'the file to listen');
const names = async (program) => (await program.tools()).map((t) => t.name);

after(async () => {
  await Promise.all(running.map((p) => p.end()));
});

describe('the tools', () => {
  test('never wait longer than 50 seconds from outside', () => {
    const tools = toolsFor(ACTIONS, false);
    assert.ok(!tools.some((t) => t.name === 'answer'));
    assert.ok(toolsFor(ACTIONS, true).some((t) => t.name === 'answer'));
    const install = tools.find((t) => t.name === 'install').input.properties.seconds;
    assert.equal(install.default, 50);
    assert.match(install.description, /never more than 50/);
    const action = (name) => ACTIONS.find((a) => a.name === name);
    assert.equal(inputFor(action('install'), {}).seconds, 50);
    assert.equal(inputFor(action('wait'), { seconds: 600 }).seconds, 50);
    assert.equal(inputFor(action('wait'), {}).seconds, undefined);
    assert.equal(inputFor(action('run'), { seconds: 5 }).seconds, 5);
  });
});

describe('the file and the desktop', () => {
  test('from the first status to disconnecting', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const { connection, seen } = desktop();

    assert.deepEqual(await names(program), ['status']);
    const first = await program.call('status', { seconds: 50 });
    assert.equal(first.isError, false);
    assert.match(first.answer.message, /press Connect/);
    assert.match(first.answer.next, /seconds: 50/);

    const second = program.call('status', { seconds: 50 });
    connection.connect();
    const { answer: asked } = await second;
    assert.match(asked.code, /^\d{4}$/);
    await until(() => seen.questions.length, 'the question');
    assert.equal(seen.questions[0].app, 'claude-code');
    assert.equal(seen.questions[0].text, question('claude-code', ''));
    assert.equal(seen.questions[0].box, 'It may also answer questions for me');
    assert.equal(connection.state().code, asked.code);
    assert.ok(seen.notices[0].text.includes(asked.code));
    assert.equal(seen.notices[0].person, true, 'only the person can press its button');

    const third = program.call('status', { seconds: 50 });
    seen.questions[0].allow();
    const { answer: now } = await third;
    assert.equal(now.connected, true);
    assert.equal(now.version, 'test');
    assert.equal(seen.label.name, 'claude-code');
    assert.ok(seen.notices[0].gone);
    assert.ok(program.notes.includes('notifications/tools/list_changed'));
    assert.deepEqual(await names(program), ['status', 'wait', 'run', 'install']);
    const { onStop, ...from } = seen.calls[0].from;
    assert.deepEqual(from, { by: 'outside', name: 'claude-code', mayAnswer: false });
    assert.equal(typeof onStop, 'function');

    const waiting = await program.call('install', { source: 'npm:x' });
    assert.equal(waiting.isError, false, 'waiting is not an error');
    assert.equal(seen.calls.at(-1).input.seconds, 50);
    assert.equal((await program.call('run', {})).isError, true);
    assert.equal((await program.call('answer', {})).answer.code, 'not_allowed');

    // The AI no longer wants it.
    const unwanted = program.request('tools/call', { name: 'wait', arguments: {} });
    await until(() => seen.calls.at(-1).name === 'wait', 'the wait');
    program.post({ method: 'notifications/cancelled', params: { requestId: unwanted.id } });
    await until(() => seen.aborted.length, 'the cancel');

    // Disconnect, while something is waiting.
    const left = program.call('wait', {});
    await until(() => seen.calls.filter((c) => c.name === 'wait').length === 2, 'the second wait');
    seen.label.stop(); // Stop it, on the label
    const { answer: gone } = await left;
    assert.equal(gone.ok, false);
    assert.match(gone.message, /disconnected/);
    assert.equal(seen.label, null);
    assert.deepEqual(await names(program), ['status']);
    assert.match((await program.call('status')).answer.message, /disconnected/);
    assert.equal(connection.state().phase, 'idle');
    for (const line of program.out) assert.equal(JSON.parse(line).jsonrpc, '2.0', 'only MCP on standard output');
    await program.end();
  });

  test('Not now, one tab at a time, a broken connection, and the end of the AI program', async () => {
    const program = start({ name: 'Cursor' });
    await program.ready;
    await listening(program);
    const one = desktop();
    one.os.files.others = [{ id: '2', name: 'Garden' }];

    one.connection.connect();
    await until(() => one.seen.questions.length, 'the question');
    assert.match(one.seen.questions[0].text, /desktop, in the workspace My workspace\?/);
    one.seen.questions[0].notNow();
    await until(() => one.connection.state().phase === 'idle', 'idle');
    await until(async () => /Not now/.test((await program.call('status')).answer.message), 'refused');

    one.connection.connect();
    await until(() => one.seen.questions.length === 2, 'the second question');
    one.seen.questions[1].allow(true);
    await until(async () => (await names(program)).includes('answer'), 'the tools');

    const two = desktop();
    two.connection.connect();
    await until(() => two.connection.state().problem, 'the refusal');
    assert.match(two.connection.state().problem, /Another tab/);
    assert.equal(one.connection.state().phase, 'connected');

    // The connection breaks. It comes back without a question.
    const waiting = program.call('wait', {});
    await until(() => one.seen.calls.some((c) => c.name === 'wait'), 'the wait');
    const proxy = sockets.findLast((s) => s.readyState === 1);
    proxy.close(3999);
    assert.match((await waiting).answer.message, /broke/);
    // The other side can hear of it first. Until this one has, it still says that it is connected.
    await until(() => one.seen.aborted.length, 'what was running to be stopped');
    await until(() => one.connection.state().phase === 'connected', 'it to come back');
    assert.equal(one.seen.questions.length, 2);
    assert.equal(one.seen.aborted.length, 1);
    await until(async () => (await program.call('status')).answer.connected, 'connected again');

    await program.end();
    await until(() => one.connection.state().phase === 'idle', 'idle');
    assert.match(one.seen.notices.at(-1).text, /ended/);
    assert.equal(one.seen.label, null);
  });

  test('a question goes away with the AI program, and nobody there is said plainly', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const { connection, seen, os } = desktop();
    connection.connect();
    await until(() => seen.questions.length, 'the question');
    await program.end();
    await until(() => seen.questions[0].gone, 'the question to go');
    assert.equal(connection.state().phase, 'idle');

    connection.connect();
    await until(() => connection.state().problem, 'the failure');
    assert.match(connection.state().problem, /Nothing answered/);

    // Another workspace ends it.
    const again = start();
    await again.ready;
    await listening(again);
    connection.connect();
    await until(() => seen.questions.length === 2, 'the question');
    seen.questions[1].allow();
    await until(() => connection.state().phase === 'connected', 'connected');
    os.files.workspace = { id: '9', name: 'Other' };
    connection.workspaceChanged();
    assert.equal(connection.state().phase, 'idle');
    await again.end();
  });

  test('Stop it disconnects, and another workspace ends it even while the person is asked', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const { connection, seen, os } = desktop();

    connection.connect();
    await until(() => seen.questions.length, 'the question');
    seen.questions[0].allow();
    await until(async () => (await names(program)).includes('wait'), 'the tools');
    const waiting = program.call('wait', {});
    await until(() => seen.calls.some((c) => c.name === 'wait'), 'the wait');
    const { from } = seen.calls.at(-1);
    from.onStop();
    assert.equal(connection.state().phase, 'idle');
    assert.equal(seen.label, null);
    assert.equal((await waiting).answer.code, 'not_allowed');
    assert.match((await program.call('status')).answer.message, /disconnected/);

    // It has to ask again. What is left over from before can't throw out the one who is let in now.
    connection.connect();
    await until(() => seen.questions.length === 2, 'the second question');
    seen.questions[1].allow();
    await until(() => connection.state().phase === 'connected', 'connected');
    from.onStop();
    assert.equal(connection.state().phase, 'connected');
    connection.disconnect();

    connection.connect();
    await until(() => seen.questions.length === 3, 'the third question');
    os.files.workspace = { id: '9', name: 'Other' };
    connection.workspaceChanged();
    assert.equal(connection.state().phase, 'idle');
    await until(() => seen.questions[2].gone, 'the question to go');
    await until(async () => (await program.call('status')).answer.message.includes('Not now'), 'the file to hear it');
    assert.deepEqual(await names(program), ['status']);
    await program.end();
  });

  test('disconnecting while the connection is broken still tells the file, if it can be reached', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const { connection, seen } = desktop({ retryEvery: 60_000, retryFor: 120_000 });
    connection.connect();
    await until(() => seen.questions.length, 'the question');
    seen.questions[0].allow();
    await until(() => connection.state().phase === 'connected', 'connected');
    sockets.findLast((s) => s.readyState === 1).close(3999);
    await until(() => connection.state().phase === 'reconnecting', 'the break');
    seen.label.stop();
    await until(async () => /disconnected you/.test((await program.call('status')).answer.message), 'the file to hear it');
    await program.end();
  });

  test('the first tab keeps it, also while its question stands and while its connection is broken', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const one = desktop();
    const two = desktop();
    const refused = async () => {
      two.connection.connect();
      await until(() => two.connection.state().problem, 'the refusal');
      assert.match(two.connection.state().problem, /Another tab is already connected.*Press Disconnect there first/);
      assert.equal(two.seen.questions.length, 0);
    };

    one.connection.connect();
    await until(() => one.seen.questions.length, 'the question');
    await refused();
    assert.equal(one.connection.state().phase, 'asking');
    assert.equal(one.seen.questions[0].gone, false);
    one.seen.questions[0].allow();
    await until(() => one.connection.state().phase === 'connected', 'connected');

    sockets.findLast((s) => s.url.includes('tab=') && s.readyState === 1).close(3999);
    await until(() => one.connection.state().phase === 'reconnecting', 'the break');
    await refused();
    await until(() => one.connection.state().phase === 'connected', 'it to come back');
    assert.equal(one.seen.questions.length, 1);

    // Disconnect there, and the other one can have it.
    one.connection.disconnect();
    await until(async () => /disconnected you/.test((await program.call('status')).answer.message), 'the file to hear it');
    two.connection.connect();
    await until(() => two.seen.questions.length, 'the question in the other tab');
    two.connection.disconnect();
    await program.end();
  });

  test('a tab that lets go, or vanishes without a word, gives up its place', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const { connection, seen } = desktop();
    for (let i = 1; i <= 20; i++) { // pressed again at once, also before the file has heard of the last one
      connection.connect();
      if (i % 2) await until(() => seen.questions.length > (i - 1) / 2, 'the question');
      connection.disconnect();
    }
    connection.connect();
    await until(() => connection.state().phase === 'asking', 'to be asked again');
    connection.disconnect();

    const raw = net.connect(PORT, '127.0.0.1');
    let heard = '';
    raw.on('data', (d) => { heard += d; });
    await new Promise((r) => setTimeout(r, 100));
    raw.write('GET /?tab=gone HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: http://localhost\r\n\r\n');
    await until(() => heard.includes('harbour-bridge'), 'the hello');
    raw.end(); // no close frame
    await new Promise((r) => setTimeout(r, 200));
    connection.connect();
    await until(() => connection.state().phase === 'asking', 'the place to be free');
    connection.disconnect();
    raw.destroy();
    await program.end();
  });

  test('only the desktop gets in', async () => {
    const program = start();
    await program.ready;
    await listening(program);
    const handshake = (origin) => new Promise((resolve) => {
      const socket = net.connect(PORT, '127.0.0.1', () => socket.write(
        `GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${origin ? `Origin: ${origin}\r\n` : ''}\r\n`));
      socket.once('data', (d) => {
        resolve(String(d).split(' ')[1]);
        socket.destroy();
      });
    });
    // As it lies here, nobody has written an address into it.
    for (const origin of ['http://localhost', 'http://localhost:5173']) assert.equal(await handshake(origin), '101', origin);
    for (const origin of ['', 'null', '__HARBOUR_ADDRESS__', 'https://os.harbour.cat', 'http://localhost.evil.example']) assert.equal(await handshake(origin), '403', origin);
    await program.end();

    // As a server hands it out.
    for (const [address, own, others] of [
      ['https://os.harbour.cat', 'https://os.harbour.cat', ['http://os.harbour.cat', 'https://os.harbour.cat.evil.example', 'https://elsewhere.example']],
      ['https://os.example.net:8443/', 'https://os.example.net:8443', ['https://os.example.net', 'https://os.harbour.cat']],
    ]) {
      const written = servedFrom(address);
      const served = start({ file: written.file });
      await served.ready;
      await listening(served);
      assert.ok((await served.call('status')).answer.message.includes(`(${own})`));
      for (const origin of [own, 'http://localhost:5173']) assert.equal(await handshake(origin), '101', origin);
      for (const origin of ['', 'null', 'https://evil.example', ...others]) assert.equal(await handshake(origin), '403', origin);
      await served.end();
      written.remove();
    }
  });

  test('the name is waited for, and a taken port is said', async () => {
    const first = start({ initialize: false });
    await listening(first);
    const { connection, seen } = desktop();
    connection.connect();
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(seen.questions.length, 0);
    await first.initialize('Late');
    await until(() => seen.questions.length, 'the question');
    assert.equal(seen.questions[0].app, 'Late');
    connection.disconnect();

    const second = start();
    await second.ready;
    await until(() => second.stderr().includes('taken'), 'taken');
    assert.match((await second.call('status')).answer.message, /another AI program/);
    await first.end();
    await until(() => second.stderr().includes('waiting for the desktop'), 'it to take over', 8000);
    assert.match((await second.call('status')).answer.message, /Nobody has connected/);
    await second.end();
  });
});
