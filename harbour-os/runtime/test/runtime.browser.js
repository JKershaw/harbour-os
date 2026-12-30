// Built from canon/harbour-os/runtime.md. Every line of it, asked of the part itself in a real browser:
// `node runtime/test/runtime.browser.js`, after `npm run build`. A quarter of a minute.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const { open } = require('./desk.cjs');
const here = path.dirname(fileURLToPath(import.meta.url));
const { outputFiles: [{ text: part }] } = await esbuild.build({ entryPoints: [path.join(here, '../index.js')], bundle: true, write: false, format: 'esm', external: ['/node-in-a-tab/*'] });

const desk = await open({ log: false });
const page = await desk.context.newPage();
await page.route('**/runtime-part.js', (route) => route.fulfill({ contentType: 'text/javascript', body: part }));
await page.goto(`${desk.base}manifest.webmanifest`); // a page of this server with nothing in it
const old = [...fs.readFileSync(path.join(here, 'saved-with-webcontainers.bin'))];
const checks = {
  async 'it says a sentence for each step while it starts'() {
    const said = await page.evaluate(async () => { const { create } = await import('/runtime-part.js'); const os = {}; const runtime = create(os); const l = []; await runtime.start({ name: 'other', onStage: (s) => l.push(s) }); await runtime.stop(); return l; });
    assert.equal(said[0], 'Getting ready');
    assert.ok(new Set(said).size > 1 && said.every((one) => typeof one === 'string' && one), said.join(' | '));
  },
  async 'work that was saved with WebContainers comes back: contents, marks, links and empty folders'() {
    const r = await page.evaluate(async (old) => {
      const { create } = await import('/runtime-part.js'); const one = new Uint8Array(old), list = new TextEncoder().encode(JSON.stringify([['.', one.length], ['p/node_modules', one.length]])), found = [];
      for (const saved of [new Blob([one]), new Blob([String(list.length).padEnd(12), list, one, one])]) {
        const runtime = create({}); await runtime.start({ name: 'me' }); await runtime.restore(saved);
        const p = await runtime.run({ command: 'node', args: ['-e', "const fs=require('fs');const w=(d)=>{for(const n of fs.readdirSync(d).sort()){const p=d+'/'+n,s=fs.lstatSync(p);console.log(p,(s.mode&0o777).toString(8),s.isSymbolicLink()?fs.readlinkSync(p):s.isDirectory()?'folder':fs.readFileSync(p).toString('hex').slice(0,12)+' '+s.size);if(s.isDirectory())w(p)}};w('.')"] }); let out = ''; p.onOutput((s) => { out += s; }); await p.ended; found.push(out); await runtime.stop();
      }
      const runtime = create({}); await runtime.start({ name: 'me' }); found.push(await runtime.restore(new Blob(['12 [[nonsense'])).catch((e) => e.code)); await runtime.stop(); return found;
    }, old);
    const tree = ['a.txt 664 68656c6c6f 5', 'dir 755 folder', 'dir/sub 755 folder', 'dir/sub/long.txt 664 787878787878 300', 'dir/ü.bin 664 0001feff 4', 'empty 755 folder', 'link 777 a.txt', 'run.sh 755 23212f62696e 16'], at = (folder) => tree.map((l) => `${folder}/${l}\n`).join('');
    assert.equal(r[0], at('.')); assert.equal(r[1], at('.').replace('./run.sh', `./p 755 folder\n./p/node_modules 755 folder\n${at('./p/node_modules')}./run.sh`)); assert.equal(r[2], 'EINVAL');
  },
  async 'what Harbour OS saved until the switch comes back, with what was changed last on top, and says that it is older'() {
    const r = await page.evaluate(async (old) => {
      const { create } = await import('/runtime-part.js'); const one = new Uint8Array(old), at = (path, more) => ({ path, size: one.length, shape: '', run: [], ...more });
      const save = (pieces, mark = 'HARBOUR3') => { const index = new TextEncoder().encode(JSON.stringify({ pieces })); return new Blob([...pieces.map(() => one), index, index.length.toString(36).padStart(8, '0') + mark]); };
      const runtime = create({}); await runtime.start({ name: 'me' });
      const said = await runtime.restore(save([at('p/big', { run: ['p/big/a.txt', 'p/big/dir/sub/long.txt'] }), at('p/gone'), at('', { run: ['a.txt'] }), at('', { run: ['run.sh'], patch: { gone: ['p/gone', 'p/big/dir', 'not/there'], put: ['a.txt', 'run.sh'] } })]));
      const p = await runtime.run({ command: 'node', args: ['-p', "const fs = require('fs'), runs = (f) => !!(fs.statSync(f).mode & 0o111); [...fs.readdirSync('p'), ...fs.readdirSync('p/big'), runs('a.txt'), runs('run.sh'), runs('p/big/a.txt'), fs.readFileSync('a.txt', 'utf8')].join(' ')"], folder: '/home/me' }); let text = ''; p.onOutput((x) => { text += x; }); await p.ended;
      const now = await runtime.save(); const again = await runtime.restore(now); const cut = await runtime.restore(save([at('')]).slice(9)).catch((e) => e.code); await runtime.stop();
      return [said, again, cut, text.trim().split(/\s+/)];
    }, old);
    assert.deepEqual(r, [{ older: true }, { older: false }, 'EINVAL', ['big', 'a.txt', 'empty', 'link', 'run.sh', 'false', 'true', 'true', 'hello']]);
  },
  async 'what was given before start counts, and goes on after stop and another start'() {
    const r = await page.evaluate(async () => {
      const { create } = await import('/runtime-part.js');
      const os = (globalThis.os = {});
      const runtime = (os.runtime = create(os));
      globalThis.said = [];
      globalThis.end = runtime.onPort((news) => said.push({ ...news, program: news.program && news.program.name }));
      runtime.onLink((address) => said.push(address));
      runtime.files.watch('/home/me', () => said.push('watched'));
      runtime.onPageError((error) => said.push(error));
      await runtime.addToPages('window.added = 1');
      const early = await runtime.files.list('/').catch((error) => error.code);
      const stages = [];
      const out = [early];
      for (let n = 0; n < 2; n += 1) {
        await runtime.start({ name: 'me', onStage: (stage) => stages.push(stage) });
        await runtime.files.write('/home/me/s.js', "require('http').createServer((q,r)=>{r.setHeader('content-type','text/html');r.setHeader('x-frame-options','DENY');r.end('<p>hi</p>')}).listen(4005,()=>require('child_process').spawn('open',['https://a.b/c']))");
        const program = await runtime.run({ command: 'node', args: ['s.js'], folder: '/home/me', env: {} });
        program.name = `run ${n}`;
        const until = Date.now() + 5000;
        while (!said.some((one) => one.open) || !said.includes('https://a.b/c')) { if (Date.now() > until) break; await new Promise((done) => setTimeout(done, 10)); }
        const { address } = said.find((one) => one.open) ?? {};
        const frame = document.createElement('iframe');
        const answer = new Promise((done) => addEventListener('message', (event) => typeof event.data === 'string' && event.data.startsWith('added') && done(event.data)));
        if (!n) await runtime.addToPages("parent.postMessage('added ' + window.added, '*')");
        frame.src = address;
        document.body.append(frame);
        out.push([said.filter((one) => one.open).map((one) => [one.port, one.program]), said.includes('watched'), said.includes('https://a.b/c'), await Promise.race([answer, new Promise((done) => setTimeout(done, 4000, 'nothing'))])]);
        frame.remove();
        await runtime.stop();
        out.push((await program.ended).code);
        said.length = 0;
      }
      return { out, stages: stages.length > 2 && stages.every((stage) => typeof stage === 'string') };
    });
    const once = (n) => [[[4005, `run ${n}`]], true, true, 'added 1'];
    assert.deepEqual(r, { out: ['ESRCH', once(0), 137, once(1), 137], stages: true });
  },
  async 'files: bytes stay bytes, folders are made, errors have a code, and both sides see them at once'() {
    const r = await page.evaluate(async () => {
      const { runtime } = os;
      await runtime.start({ name: 'me' });
      const { files } = runtime;
      const all = Uint8Array.from({ length: 256 }, (_, n) => n);
      await files.write('/home/me/a/b/bytes', all);
      const say = async (what) => what.then(() => 'fine', (error) => [error instanceof Error, error.code]);
      const program = await runtime.run({ command: 'node', args: ['-e', "const fs=require('fs');console.log(fs.readFileSync('a/b/bytes').length,process.env.HOME,process.env.SHELL,process.env.NODE_OPTIONS);fs.writeFileSync('c',fs.readFileSync('a/b/bytes'));fs.writeSync(1,'last')"], folder: '/home/me', env: {} });
      await program.ended;
      await new Promise((done) => setTimeout(done, 50));
      const text = await new Promise((done) => program.onOutput(done));
      return { text, same: (await files.read('/home/me/c')).join() === all.join(), list: (await files.list('/home/me')).sort((a, b) => (a.name < b.name ? -1 : 1)),
        errors: [await say(files.read('/home/me/none')), await say(files.read('/home/me/a')), await say(files.list('/home/me/c')), await say(files.makeFolder('/home/me/a')), await say(files.rename('/home/me/c', '/home/me/d')), await say(files.remove('/home/me/a')), await say(files.list('/home/me/a')), await say(runtime.run({ command: 'node', folder: '/home/me/none' }))] };
    });
    assert.deepEqual(r, { text: '256 /home/me undefined undefined\nlast', same: true, list: [{ name: 'a', folder: true }, { name: 'c', folder: false }], errors: [[true, 'ENOENT'], [true, 'EISDIR'], [true, 'ENOTDIR'], 'fine', 'fine', 'fine', [true, 'ENOENT'], [true, 'ENOENT']] });
  },
  async 'once the commands are there, every program gets them'() {
    const r = await page.evaluate(async () => {
      const { runtime } = os;
      await runtime.files.write('/home/me/.harbour-os/lib/for-node.cjs', 'globalThis.loaded = true;');
      const program = await runtime.run({ command: 'node', args: ['-p', '[loaded,process.env.PATH,process.env.SHELL,process.env.DISPLAY,process.env.NODE_OPTIONS].join()'], folder: '/home/me', env: { PATH: '/x:/usr/bin', NODE_OPTIONS: '--no-warnings' } });
      let text = '';
      program.onOutput((piece) => { text += piece; });
      const { code } = await program.ended;
      return [code, text];
    });
    assert.deepEqual(r, [0, 'true,/home/me/.harbour-os/bin:/x:/usr/bin,/home/me/.harbour-os/bin/bash,:0,--require /home/me/.harbour-os/lib/for-node.cjs --no-warnings\n']);
  },
  async 'typing, sizes, 127, the shell, and stopping'() {
    const r = await page.evaluate(async () => {
      const { runtime } = os;
      await runtime.files.remove('/home/me/.harbour-os');
      const size = { cols: 80, rows: 24 };
      const wait = async (ready) => { for (const until = Date.now() + 5000; !ready() && Date.now() < until;) await new Promise((done) => setTimeout(done, 5)); };
      const program = await runtime.run({ command: 'node', args: ['-e', "process.stdin.setRawMode(true);process.stdin.on('data',d=>process.stdout.write(d));process.stdout.on('resize',()=>console.log(process.stdout.columns));console.log('up')"], folder: '/home/me', env: {}, size });
      let text = '';
      program.onOutput((piece) => { text += piece; });
      await wait(() => text.includes('up'));
      await Promise.all(Array.from({ length: 50 }, (_, n) => program.write(`<${n}>`)));
      await wait(() => text.includes('<49>'));
      await program.resize({ cols: 91, rows: 20 });
      await wait(() => text.includes('91'));
      await program.ask();
      const asked = await program.ended;
      const none = await (await runtime.run({ command: 'nosuch', folder: '/home/me', size })).ended;
      const shell = await runtime.run({ command: 'shell', folder: '/home/me', env: {}, size });
      await shell.write('exit 5\r');
      const left = await shell.ended;
      const deaf = await runtime.run({ command: 'node', args: ['-e', "process.on('SIGTERM',()=>{});setInterval(()=>{},1000);console.log('on')"], folder: '/home/me', env: {}, size });
      let on = false;
      deaf.onOutput(() => { on = true; });
      await wait(() => on);
      await deaf.ask();
      const still = await Promise.race([deaf.ended, new Promise((done) => setTimeout(done, 300, 'alive'))]);
      await deaf.force();
      return { whole: text.includes(Array.from({ length: 50 }, (_, n) => `<${n}>`).join('')), size: text.includes('91'), asked, none, left, still, forced: await deaf.ended };
    });
    assert.deepEqual(r, { whole: true, size: true, asked: { code: 143 }, none: { code: 127 }, left: { code: 5 }, still: 'alive', forced: { code: 137 } });
  },
  async 'a run that leaves a server behind goes on as long as that does'() {
    const r = await page.evaluate(async () => {
      const { runtime } = os;
      await runtime.files.write('/home/me/back.js', "require('http').createServer((q,r)=>{r.end('x');}).listen(4010,()=>require('fs').writeFileSync('up',''))");
      const program = await runtime.run({ command: 'node', args: ['-e', "const c=require('child_process').spawn('node',['back.js'],{detached:true,stdio:'ignore'});c.unref();const t=setInterval(()=>{if(require('fs').existsSync('up')){clearInterval(t)}},5)"], folder: '/home/me', env: {} });
      const first = await Promise.race([program.ended, new Promise((done) => setTimeout(done, 700, 'going on'))]);
      let seen;
      for (const until = Date.now() + 5000; !seen && Date.now() < until; await new Promise((done) => setTimeout(done, 20))) seen = said.find((one) => one.open && one.port === 4010);
      await program.ask();
      return [first, Boolean(seen), await program.ended];
    });
    assert.deepEqual(r, ['going on', true, { code: 0 }]);
  },
  async 'save gives pieces, without .harbour-os, the very same ones as long as nothing changes, and folders apart'() {
    const r = await page.evaluate(async () => {
      const { runtime } = os;
      const { files } = runtime;
      await files.write('/home/me/.harbour-os/x', 'system');
      await files.write('/home/me/large', new Uint8Array(3 << 20).fill(1));
      await files.write('/home/me/run.sh', '#!/bin/sh\necho ran');
      await (await runtime.run({ command: 'node', args: ['-e', "const fs=require('fs');fs.chmodSync('run.sh',0o755);fs.symlinkSync('run.sh','link')"], folder: '/home/me', env: {} })).ended;
      const { pieces: one } = await runtime.save();
      await files.write('/home/me/.harbour-os/x', 'changed');
      const { pieces: two } = await runtime.save();
      await files.write('/home/me/p/node_modules/big.js', new Uint8Array(3 << 20).fill(2));
      const { pieces: whole } = await runtime.save();
      const saved = await runtime.save({ apart: ['/home/me/p/node_modules', '/home/me/not-there'] });
      const less = saved.pieces;
      const folders = saved.apart.map((one) => one.folder);
      const size = (list) => list.reduce((sum, piece) => sum + piece.size, 0);
      const leftOut = Array.isArray(less) && size(whole) - size(less) >= 3 << 20;
      const kept = less.filter((piece) => whole.includes(piece)).length;
      await files.remove('/home/me/p');
      await runtime.stop();
      await runtime.start({ name: 'me' });
      await files.write('/home/me/mine', 'stays');
      await runtime.restore(await Promise.all(one.map((piece) => piece.arrayBuffer())));
      const program = await runtime.run({ command: './link', folder: '/home/me', env: {} });
      let text = '';
      program.onOutput((piece) => { text += piece; });
      await program.ended;
      const names = (await files.list('/home/me')).map(({ name }) => name).sort();
      return { list: Array.isArray(one) && one.every((piece) => piece instanceof Blob), same: one.length === two.length && one.every((piece, n) => piece === two[n]), leftOut, kept: kept > 0, folders, text, names };
    });
    assert.deepEqual(r, { list: true, same: true, leftOut: true, kept: true, folders: ['/home/me/p/node_modules'], text: 'ran\n', names: ['back.js', 'd', 'large', 'link', 'mine', 'run.sh', 'up'] });
  },
};

let failed = 0;
for (const [name, check] of Object.entries(checks)) {
  try { await check(); console.log(`ok   ${name}`); } catch (error) { failed += 1; console.log(`FAIL ${name}\n     ${error.message.slice(0, 1200)}`); }
}
await desk.close();
process.exit(failed ? 1 : 0);
