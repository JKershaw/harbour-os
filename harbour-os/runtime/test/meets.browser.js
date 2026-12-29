// What Runtime gives Node in a tab, and what it hands on from it: `node runtime/test/meets.browser.js`. The engine here runs
// nothing and only writes down what it gets, so this needs no build, and says nothing about what Node in a tab does with it.
// `ENGINE=old` is one without `onNoAnswer`. Where Playwright or its Chromium isn't there, the same checks run in plain
// Node (without-browser.cjs), and the first line that is printed says so.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { withoutBrowser } = require('./without-browser.cjs');

const here = path.join(import.meta.dirname, '..');
const ENGINE = `export async function start(how) {
  const fns = {}, scripts = [];
  if (globalThis.hang) await globalThis.hang;
  const takes = (name) => (fn) => { (fns[name] ??= new Set()).add(fn); return () => fns[name].delete(fn); };
  const files = new Map();
  const pieces = [new Blob(['a']), new Blob(['b'])];
  globalThis.engine = { how, scripts, pieces, saved: [], restored: [], tell: (name, news) => fns[name]?.forEach((fn) => fn(news)), count: (name) => fns[name]?.size ?? 0 };
  return {
    async save(how) { globalThis.engine.saved.push(how); return globalThis.knows && how.apart ? { pieces, apart: how.apart.map((folder) => ({ folder, pieces })) } : pieces; },
    async restore(saved, ...more) {
      if (more.length || !Array.isArray(saved?.pieces) || Object.keys(saved).some((key) => !['pieces', 'apart', 'without'].includes(key))) throw Object.assign(new Error('restore takes one thing, { pieces, apart, without }'), { code: 'ERR_INVALID_ARG_TYPE' });
      if ((await new Blob(saved.pieces).slice(0, 4).text()) !== 'a' && (await new Blob(saved.pieces).slice(0, 4).text()) !== 'NIAT') throw Object.assign(new Error('These aren’t pieces.'), { code: 'EINVAL' });
      globalThis.engine.restored.push(saved);
    },
    ...(globalThis.knows && { async figures() { return { memory: 5, programs: [{ pid: 2, parent: 1, command: 'node', since: 3 }] }; } }),
    onPort: takes('port'), onLink: takes('link'), onPageError: takes('pageError'), ...(!globalThis.old && { onNoAnswer: takes('noAnswer') }), async addToPages(script) { scripts.push(script); },
    files: { async list(at) { return [...files.keys()].filter((k) => k.startsWith(at + '/')).map((k) => ({ name: k.slice(at.length + 1) })); }, async write(k, v) { files.set(k, v); }, watch: (path, fn) => takes('watch')(fn) },
    async run(what) { globalThis.engine.ran = what; return { pid: 7, serves: false, empty: Promise.resolve(), ended: Promise.resolve(globalThis.exit ?? { code: 0 }) }; }, async stop() { globalThis.stopped = (globalThis.stopped ?? 0) + 1; },
  };
}`;

/** A browser, or plain Node where there is none. Any other trouble with a browser is an error. */
async function open() {
  try {
    return await require('playwright').chromium.launch();
  } catch (error) {
    const missing = (error.code === 'MODULE_NOT_FOUND' && error.message.includes("'playwright'")) || error.message.includes('Executable doesn\'t exist');
    if (!missing) throw error;
    console.log(`No browser: these ran in plain Node. ${error.message.split('\n')[0]}`);
    return withoutBrowser(ENGINE).launch();
  }
}

(async () => {
  const server = http.createServer((request, response) => {
    const send = (type, body) => { response.writeHead(200, { 'Content-Type': type }); response.end(body); };
    if (request.url === '/') return send('text/html', '<!doctype html>');
    if (request.url === '/node-in-a-tab/node-in-a-tab.js') return send('text/javascript', ENGINE);
    if (request.url === '/node-in-a-tab/pages.json') return send('application/json', '{"pages":null}');
    const file = /^\/runtime\/(index|commands|older)\.js$/.exec(request.url);
    if (file) return send('text/javascript', fs.readFileSync(path.join(here, `${file[1]}.js`)));
    response.writeHead(404); response.end();
  });
  await new Promise((done) => server.listen(0, done));
  const browser = await open();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.evaluate((old) => {
    globalThis.old = old;
    globalThis.asked = [];
    globalThis.sites = (more = {}) => ({
      hosts: async () => ['platform.claude.com'],
      may: async (what) => { asked.push(['may', what.host, what.program]); return what.host === 'yes.example'; },
      word: async (what) => { asked.push(['word', what.host, what.old ?? null]); if (what.host === 'no.example') throw Object.assign(new Error('no.example isn’t allowed.'), { code: 'ERR_HARBOUR_SITE' }); return `word ${asked.length}`; },
      ...more,
    });
    globalThis.started = async (os) => { const { create } = await import('/runtime/index.js'); const runtime = create(os); await runtime.start({ name: 'me' }); return runtime; };
  }, process.env.ENGINE === 'old');

  const checks = {
    async 'the list and the module are given at the start'() {
      const r = await page.evaluate(async () => { await started({ permissions: { sites: sites() } }); const { hosts, module } = engine.how.relay; return [hosts, new URL(module).pathname]; });
      assert.deepEqual(r, [['platform.claude.com'], '/relay/connect.js']);
    },
    async 'a list that isn’t there after 2 seconds, or that fails: it starts without one'() {
      const r = await page.evaluate(async () => {
        const t = performance.now(); await started({ permissions: { sites: sites({ hosts: () => new Promise(() => {}) }) } });
        const late = [performance.now() - t, engine.how.relay.hosts];
        await started({ permissions: { sites: sites({ hosts: async () => { throw new Error('expected here'); } }) } });
        return [late, engine.how.relay.hosts];
      });
      assert.ok(r[0][0] >= 1900 && r[0][0] < 3000, `${r[0][0]} ms`); assert.deepEqual([r[0][1], r[1]], [[], []]);
    },
    async 'Permissions is asked for a site that isn’t listed, and again before each connection'() {
      const r = await page.evaluate(async () => {
        asked.length = 0;
        const runtime = await started({ permissions: { sites: sites() } });
        const { refused, answer } = engine.how.relay;
        const said = [await refused({ host: 'yes.example', program: await runtime.run({ command: 'node', args: [], folder: '/home/me', env: {}, size: { cols: 80, rows: 24 }, record: 'p1' }) }), await refused({ host: 'no.example', program: null }), await answer({ host: 'yes.example' }), await answer({ host: 'yes.example' }), await answer({ host: 'yes.example', old: 'word 4' }), await answer({ host: 'no.example' }).catch((e) => e.code)];
        return [said, asked];
      });
      assert.deepEqual(r[0], [true, false, 'word 3', 'word 4', 'word 5', 'ERR_HARBOUR_SITE']);
      assert.deepEqual(r[1], [['may', 'yes.example', 'p1'], ['may', 'no.example', undefined], ['word', 'yes.example', null], ['word', 'yes.example', null], ['word', 'yes.example', 'word 4'], ['word', 'no.example', null]]);
    },
    async 'a question that can’t be asked is a no'() {
      const r = await page.evaluate(async () => { await started({ permissions: { sites: sites({ may: async () => { throw new Error('expected here'); } }) } }); return engine.how.relay.refused({ host: 'yes.example' }); });
      assert.equal(r, false);
    },
    async 'without Permissions’ sites there is no relay'() {
      assert.equal(await page.evaluate(async () => { await started({}); return engine.how.relay ?? null; }), null);
    },
    async 'onNoAnswer: given before start, kept after a restart, and ended by what it gives back'() {
      const r = await page.evaluate(async () => {
        const { create } = await import('/runtime/index.js');
        const runtime = create({}), got = [];
        const end = runtime.onNoAnswer((news) => got.push(news));
        const counts = [];
        for (let n = 0; n < 2; n += 1) {
          await runtime.start({ name: 'me' });
          engine.tell('noAnswer', { host: `${n}.example`, why: n ? 'gone' : 'refuses', ...(n && { program: 'p' }) });
          counts.push(engine.count('noAnswer'));
          await runtime.stop();
        }
        await runtime.start({ name: 'me' }); end(); counts.push(engine.count('noAnswer'));
        return [typeof end, counts, got];
      });
      if (process.env.ENGINE === 'old') assert.deepEqual(r, ['function', [0, 0, 0], []]);
      else assert.deepEqual(r, ['function', [1, 1, 0], [{ host: '0.example', why: 'refuses', program: null }, { host: '1.example', why: 'gone', program: 'p' }]]);
    },
  };
  Object.assign(checks, {
    async 'what was given before start is given again after each start, until it is ended'() {
      const r = await page.evaluate(async () => {
        const { create } = await import('/runtime/index.js');
        const runtime = create({}), names = ['port', 'link', 'pageError', 'noAnswer', 'watch'];
        const ends = [runtime.onPort(() => {}), runtime.onLink(() => {}), runtime.onPageError(() => {}), runtime.onNoAnswer(() => {}), runtime.files.watch('/home/me', () => {})];
        const counts = [];
        for (let n = 0; n < 2; n += 1) { await runtime.start({ name: 'me' }); counts.push(names.map((name) => engine.count(name))); await runtime.stop(); }
        await runtime.start({ name: 'me' });
        for (const end of ends) end();
        return [ends.every((end) => typeof end === 'function'), counts, names.map((name) => engine.count(name))];
      });
      const all = [1, 1, 1, process.env.ENGINE === 'old' ? 0 : 1, 1];
      assert.deepEqual(r, [true, [all, all], [0, 0, 0, 0, 0]]);
    },
    async 'every program gets HOME, and what the commands bring once they are there'() {
      const r = await page.evaluate(async () => {
        const runtime = await started({});
        await runtime.run({ command: 'node' });
        const without = engine.ran.env;
        await runtime.files.write('/home/me/.harbour-os/lib/for-node.cjs', '');
        await runtime.run({ command: 'node' });
        return [without, engine.ran.env];
      });
      assert.deepEqual(r[0], { DISPLAY: ':0', HOME: '/home/me' });
      assert.deepEqual(r[1], { DISPLAY: ':0', HOME: '/home/me', PATH: '/home/me/.harbour-os/bin:/usr/local/bin:/usr/bin:/bin:/home/me/.harbour-os/apps', SHELL: '/home/me/.harbour-os/bin/bash', NODE_OPTIONS: '--require /home/me/.harbour-os/lib/for-node.cjs' });
    },
  });
  Object.assign(checks, {
    async 'scripts for pages: given before start and while it runs, and again after a restart, in their order'() {
      const r = await page.evaluate(async () => {
        const { create } = await import('/runtime/index.js');
        const runtime = create({}), got = [];
        await runtime.addToPages('a');
        await runtime.start({ name: 'me' });
        await runtime.addToPages('b');
        got.push([...engine.scripts]);
        await runtime.stop(); await runtime.start({ name: 'me' });
        got.push([...engine.scripts]);
        return got;
      });
      assert.deepEqual(r, [['a', 'b'], ['a', 'b']]);
    },
    async 'save gives the engine’s own pieces, and the folders that are named apart, with full paths both ways'() {
      const r = await page.evaluate(async () => {
        globalThis.knows = true;
        const runtime = await started({}), apart = ['/home/me/p/node_modules', '/home/me/.npm/_cacache/'];
        const plain = await runtime.save(), both = await runtime.save({ apart });
        delete globalThis.knows;
        return [plain.pieces === engine.pieces && plain.apart.length === 0, both.pieces === engine.pieces && both.apart.every((one) => one.pieces === engine.pieces), both.apart.map((one) => one.folder), engine.saved];
      });
      const without = ['.harbour-os'];
      assert.deepEqual(r, [true, true, ['/home/me/p/node_modules', '/home/me/.npm/_cacache'], [{ without }, { without, apart: ['p/node_modules', '.npm/_cacache'] }]]);
    },
    async 'a folder that can’t be saved apart is an error, and so is an engine that knows nothing of it'() {
      const r = await page.evaluate(async () => {
        const runtime = await started({}), got = [];
        for (const folder of ['/tmp/x', '/home/me', '/home/me/', 'p', '/home/me/../x', '/home/me/.harbour-os/ask']) got.push(await runtime.save({ apart: [folder] }).catch((e) => e.code));
        const asked = engine.saved.length;
        got.push(await runtime.save({ apart: ['/home/me/p'] }).catch((e) => e.code));
        const plain = await runtime.save();
        return [got, asked, plain.pieces === engine.pieces, plain.apart];
      });
      assert.deepEqual(r, [['EINVAL', 'EINVAL', 'EINVAL', 'EINVAL', 'EINVAL', 'EINVAL', 'ENOTSUP'], 0, true, []]);
    },
    async 'restore takes what save gave, with or without apart, and the older list'() {
      const r = await page.evaluate(async () => {
        const runtime = await started({}), pieces = [new Blob(['a'])];
        const said = [await runtime.restore(pieces), await runtime.restore({ pieces, apart: [] }), await runtime.restore({ pieces }), await runtime.restore({ pieces, apart: [{ folder: '/home/me/p', pieces }] })];
        return [said.map((one) => one.older), engine.restored.map((what) => [what.pieces.length, what.apart.map((one) => one.folder), what.without])];
      });
      const without = ['.harbour-os'];
      assert.deepEqual(r, [[false, false, false, false], [[1, [], without], [1, [], without], [1, [], without], [1, ['p'], without]]]);
    },
    async 'what was saved while WebContainers were the runtime comes back as pieces, and nonsense stays an error'() {
      const old = [...fs.readFileSync(path.join(here, 'test/saved-with-webcontainers.bin'))];
      const r = await page.evaluate(async (old) => {
        const runtime = await started({});
        const said = [await runtime.restore([new Blob([new Uint8Array(old)])]), await runtime.restore({ pieces: [new Blob([new Uint8Array(old)])] })];
        const given = engine.restored.map((what) => [what.pieces.length > 0, what.apart.length, what.without]);
        return [said, given, await runtime.restore(['nonsense']).catch((e) => e.code)];
      }, old);
      const one = [true, 0, ['.harbour-os']];
      assert.deepEqual(r, [[{ older: true }, { older: true }], [one, one], 'EINVAL']);
    },
    async 'pid: what run gives has the engine’s own number'() {
      assert.equal(await page.evaluate(async () => (await (await started({})).run({ command: 'node' })).pid), 7);
    },
    async 'figures: what the engine tells, with null for what the browser doesn’t, and an error where it can’t tell'() {
      const r = await page.evaluate(async () => {
        globalThis.knows = true;
        const told = await (await started({})).figures();
        delete globalThis.knows;
        return [told, await (await started({})).figures().catch((e) => e.code)];
      });
      assert.deepEqual(r, [{ memory: 5, most: null, programs: [{ pid: 2, parent: 1, command: 'node', since: 3 }] }, 'ENOSYS']);
    },
    async 'a missing exit code is a failure'() {
      const r = await page.evaluate(async () => {
        const runtime = await started({}), got = [];
        for (const exit of [{}, { code: null }, { code: 3 }, { code: 0 }]) { globalThis.exit = exit; got.push((await (await runtime.run({ command: 'node' })).ended).code); }
        delete globalThis.exit;
        return got;
      });
      assert.deepEqual(r, [1, 1, 3, 0]);
    },
    // Last, because the clock of the page is ours from here on
    async 'an engine that doesn’t start fails after 30 seconds with a sentence, is shut down if it comes later, and the next start works'() {
      await page.clock.install();
      await page.evaluate(async () => {
        const { create } = await import('/runtime/index.js');
        globalThis.runtime = create({}); globalThis.stopped = 0; globalThis.failure = null;
        globalThis.hang = new Promise((done) => { globalThis.release = done; });
        runtime.start({ name: 'me' }).catch((error) => { failure = [error.code, error.message]; });
        delete globalThis.engine;
      });
      await page.clock.runFor(28_000);
      assert.equal(await page.evaluate(() => failure), null);
      await page.clock.runFor(2_000);
      assert.deepEqual(await page.evaluate(() => failure), ['ENETUNREACH', 'The runtime didn’t start within 30 seconds. Check your network, then reload the page.']);
      const r = await page.evaluate(async () => {
        release(); delete globalThis.hang;
        for (let n = 0; n < 100 && !stopped; n += 1) await Promise.resolve();
        const late = [stopped, await runtime.files.list('/').catch((error) => error.code)];
        await runtime.start({ name: 'me' });
        return [late, await runtime.files.list('/home/me')];
      });
      assert.deepEqual(r, [[1, 'ESRCH'], []]);
    },
  });
  let failed = 0;
  for (const [name, check] of Object.entries(checks)) {
    try { await check(); console.log(`ok   ${name}`); } catch (error) { failed += 1; console.log(`FAIL ${name}\n     ${error.message.slice(0, 900)}`); }
  }
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})();
