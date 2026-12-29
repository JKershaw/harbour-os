// node starting/test/relay-page.browser.js     after `npm run build`. The page's side of the relay, in a real browser, through the real
// server, to a service here that has a certificate of its own. Needs Playwright and openssl.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'x.js') : import.meta.url)('playwright');
const root = path.join(import.meta.dirname, '..', '..');
const place = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-page-'));
const [key, cert] = ['key.pem', 'cert.pem'].map((name) => path.join(place, name));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=service.test', '-addext', 'subjectAltName=DNS:service.test,DNS:slow.test', '-addext', 'basicConstraints=critical,CA:FALSE'], { stdio: 'ignore' });
const BIG = 30_000_000;
let written = 0;
const service = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
  let had = 0;
  req.on('data', (bytes) => { had += bytes.length; }).on('end', () => {
    if (req.url !== '/big') return res.end(`${req.method} ${had}`);
    let left = BIG;
    const more = () => { while (left) { const n = Math.min(65536, left); left -= n; written += n; if (!res.write(Buffer.alloc(n, 'x'))) return res.once('drain', more); } return res.end(); };
    return more();
  });
});
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));
const to = await listen(service);
const probe = net.createServer();
const port = await listen(probe);
probe.close();
const env = { ...process.env, PORT: port, RELAY: 'service.test,other.test,nobody.test', TEST_RELAY: `service.test=127.0.0.1:${to},other.test=127.0.0.1:${to},nobody.test=127.0.0.1:1` };
let server;
const begin = async () => {
  server = spawn('node', ['server.js'], { cwd: root, env, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) try { await fetch(`http://localhost:${port}/relay/`); return; } catch { await new Promise((done) => setTimeout(done, 50)); }
};
const end = () => new Promise((done) => { server.on('exit', done); server.kill(); });
await begin();
const browser = await chromium.launch();
let failed = 0;
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/relay/`); // a page of ours in which nothing else runs
  await page.evaluate(async (certificates) => {
    const { connect } = await import('/relay/connect.js');
    const own = { certificates, ask: async ({ old }) => { if (!globalThis.word || globalThis.word === old) globalThis.word = (await (await fetch('/relay/word', { method: 'POST' })).json()).word; return globalThis.word; } };
    globalThis.ask = async (host, head, body, { wait = 0, more = {} } = {}) => {
      try {
        const { readable, writable } = await connect(host, { ...own, ...more });
        const writer = writable.getWriter();
        await writer.write(new TextEncoder().encode(`${head} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\nContent-Length: ${body}\r\n\r\n`));
        if (body) await writer.write(new Uint8Array(body));
        if (wait) await new Promise((done) => setTimeout(done, wait));
        let text = '', all = 0;
        for (const reader = readable.getReader(); ;) { const { value, done } = await reader.read(); if (done) break; all += value.length; if (text.length < 2000) text += new TextDecoder().decode(value); }
        return { all, text };
      } catch (error) { return { code: error.code, message: error.message }; }
    };
  }, fs.readFileSync(cert, 'utf8'));
  const check = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (error) { failed += 1; console.log(`FAIL ${name}: ${error.message}`); } };
  const ask = (...all) => page.evaluate((args) => globalThis.ask(...args), all);
  await check('a question and its answer', async () => { assert.match((await ask('service.test', 'GET /', 0)).text, /^HTTP\/1\.1 200 OK[\s\S]*GET 0/); });
  await check('much to the service', async () => { assert.match((await ask('service.test', 'POST /', 3_000_000)).text, /POST 3000000/); });
  await check('much from the service', async () => { assert.ok((await ask('service.test', 'GET /big', 0)).all > BIG); });
  await check('the service waits while nobody reads', async () => {
    written = 0;
    const asked = ask('service.test', 'GET /big', 0, { wait: 1500 });
    await new Promise((done) => setTimeout(done, 1200));
    const early = written;
    assert.ok((await asked).all > BIG);
    assert.ok(early < BIG, `${early} of ${BIG} were on their way`);
  });
  await check('a certificate for another name', async () => { const { code, message } = await ask('other.test', 'GET /', 0); assert.equal(code, 'ERR_TLS_CERT_ALTNAME_INVALID', message); });
  await check('a certificate that nobody signed', async () => { assert.equal((await ask('service.test', 'GET /', 0, { more: { certificates: null } })).code, 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'); });
  await check('a host that isn’t on the list', async () => { assert.match((await ask('elsewhere.test', 'GET /', 0)).message, /refused: it doesn’t go to that host/); });
  await check('the word is asked for the host, at each connection', async () => {
    const hosts = await page.evaluate(async (certificates) => {
      const asked = [];
      const ask = async ({ host }) => { asked.push(host); return (await (await fetch('/relay/word', { method: 'POST' })).json()).word; };
      for (let i = 0; i < 2; i++) await globalThis.ask('service.test', 'GET /', 0, { more: { certificates, ask } });
      return asked;
    }, fs.readFileSync(cert, 'utf8'));
    assert.deepEqual(hosts, ['service.test', 'service.test']);
  });
  await check('a host that the person doesn’t allow says so itself', async () => {
    const said = await page.evaluate(() => globalThis.ask('service.test', 'GET /', 0, { more: { ask: async () => { throw Object.assign(new Error('Sites are switched off here.'), { code: 'ERR_HARBOUR_SITE' }); } } }));
    assert.deepEqual(said, { code: 'ERR_HARBOUR_SITE', message: 'Sites are switched off here.' });
  });
  await check('and so does one that isn’t allowed any more when the word is old', async () => {
    const said = await page.evaluate(() => globalThis.ask('service.test', 'GET /', 0, { more: { ask: async ({ old }) => { if (old) throw Object.assign(new Error('Sites are switched off here.'), { code: 'ERR_HARBOUR_SITE' }); return 'stale'; } } }));
    assert.deepEqual(said, { code: 'ERR_HARBOUR_SITE', message: 'Sites are switched off here.' });
  });
  await check('a host that nobody answers at', async () => { assert.match((await ask('nobody.test', 'GET /', 0)).message, /the host can’t be reached/); });
  await end();
  await check('without a server', async () => { const { code, message } = await ask('service.test', 'GET /', 0); assert.equal(code, 'ERR_HARBOUR_RELAY'); assert.match(message, /can’t be reached/); });
  await begin();
  await check('after the server has started again, with a new word', async () => { assert.match((await ask('service.test', 'GET /', 0)).text ?? '', /GET 0/); });
} finally {
  await browser.close();
  server.kill();
  service.close();
  fs.rmSync(place, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
