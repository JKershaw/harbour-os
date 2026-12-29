// Tries Files on the real runtime: `node test/runtime.browser.js`, after `npm run build`.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os_ from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from './stand-in/serve.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const { address, close } = await serve();
const profile = fs.mkdtempSync(path.join(os_.tmpdir(), 'files-real-')); // a real disk, which a private window hasn't
const context = await chromium.launchPersistentContext(profile, { ignoreHTTPSErrors: true, acceptDownloads: true, viewport: { width: 960, height: 660 } });
const limit = setTimeout(() => { console.log('It took too long'); process.exit(2); }, 100000);
const page = await context.newPage();
page.on('pageerror', (error) => console.log('  page:', error.message));
await page.addInitScript(() => localStorage.setItem('test-runtime', 'real'));
const booted = async () => { await page.waitForFunction('window.booted || window.failed', null, { timeout: 40000 }); assert.equal(await page.evaluate('window.failed'), undefined); };
const inside = (program) => page.evaluate((p) => os.runtime.inside(p), program);
const BIG = Number(process.env.BIG ?? 10); // how many files of 10 MB. BIG=50 is the 500 MB that the page speaks of
let bad = 0;
const step = async (name, fn) => { if (BIG > 10 && /download|bring/.test(name)) return; const start = Date.now(); try { const more = await fn(); console.log(`ok  ${name} (${Date.now() - start} ms)`, more ?? ''); } catch (error) { bad++; console.log(`BAD ${name}\n`, error); } };
const LOOK = 'const fs=require("fs");process.stdout.write(JSON.stringify([fs.readFileSync("/home/me/node_modules/p7/f3.js","utf8").length,fs.readlinkSync("/home/me/node_modules/.bin/tool"),fs.statSync("/home/me/node_modules/p1/tool").mode&73,fs.existsSync("/home/me/.config/x")]))';
const GOOD = [1500, '../p1/tool', 73, true];
const last = (text) => JSON.parse(text.trim().split('\n').pop());

await page.goto(address); await booted();
await step(`a project of 3,000 files and ${BIG * 10} MB, saved`, async () => {
  await inside(`const fs=require('fs');process.chdir('/home/me');for(let i=0;i<300;i++){fs.mkdirSync('node_modules/p'+i,{recursive:true});for(let j=0;j<10;j++)fs.writeFileSync('node_modules/p'+i+'/f'+j+'.js',('// '+i+j).padEnd(1500,'x'))}
    fs.mkdirSync('node_modules/.bin');fs.writeFileSync('node_modules/p1/tool','#!/usr/bin/env node\\nconsole.log(1)',{mode:0o755});fs.chmodSync('node_modules/p1/tool',0o755);fs.symlinkSync('../p1/tool','node_modules/.bin/tool');
    fs.mkdirSync('.config');fs.writeFileSync('.config/x','1');const c=require('crypto');for(let i=0;i<${BIG};i++)fs.writeFileSync('node_modules/big'+i,c.randomBytes(1e7));fs.writeFileSync('small.txt','1')`);
  await page.waitForFunction(() => os.files.state().saved === 'saving');
  return page.evaluate(async () => { const t = performance.now(); await os.files.save(); return `the save took ${Math.round(performance.now() - t)} ms`; });
});
await step('a small change is saved quickly', async () => {
  const ms = await page.evaluate(async () => { await os.runtime.files.write('/home/me/small.txt', '2'); const t = performance.now(); await os.files.save(); return Math.round(performance.now() - t); });
  assert.ok(ms < 400, `${ms} ms`); return `${ms} ms`;
});
await step('it comes back', async () => { await page.reload(); await booted(); assert.deepEqual(last(await inside(LOOK)), GOOD); });
await step('and again, after a save that writes it anew', async () => { await page.evaluate(() => os.files.save()); await page.reload(); await booted(); assert.deepEqual(last(await inside(LOOK)), GOOD); });
await step('the Files screen notices what a program does', async () => {
  await page.evaluate(() => os.desktop.open({ screen: 'files', about: '/home/me/small.txt' }));
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === '2');
  await inside('require("fs").writeFileSync("/home/me/small.txt","three");require("fs").writeFileSync("/home/me/fresh.txt","")');
  await page.waitForFunction(() => document.querySelector('.files-text')?.value === 'three' && [...document.querySelectorAll('.files-label')].some((one) => one.textContent === 'fresh.txt'), null, { timeout: 5000 });
  const answer = await page.evaluate(() => os.controls.do('read_file', { path: '/home/me/nope/x' }));
  assert.equal(answer.code, 'not_found');
  for (const [name, input] of [['write_file', { path: 'new/deep.txt', text: 'é' }], ['delete_file', { path: 'node_modules/p2' }]]) assert.equal((await page.evaluate(([n, i]) => os.controls.do(n, i), [name, input])).ok, true, name);
});
let zip;
await step('download', async () => {
  const down = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => os.files.workspaces.download());
  zip = path.join(profile, 'x.zip'); await (await down).saveAs(zip);
  fs.mkdirSync(path.join(profile, 'out')); execFileSync('unzip', ['-q', zip, '-d', path.join(profile, 'out')]);
  const home = path.join(profile, 'out/home');
  assert.equal(fs.readlinkSync(`${home}/node_modules/.bin/tool`), '../p1/tool'); assert.ok(fs.statSync(`${home}/node_modules/p1/tool`).mode & 0o100); assert.equal(fs.readFileSync(`${home}/new/deep.txt`, 'utf8'), 'é');
});
await step('bring back', async () => {
  await page.evaluate(() => { const field = document.createElement('input'); field.type = 'file'; field.id = 'zip'; document.body.append(field); });
  await page.setInputFiles('#zip', zip);
  await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.evaluate(() => { os.files.workspaces.bringBack(document.querySelector('#zip').files[0], { instead: true }); })]);
  await booted(); assert.deepEqual(last(await inside(LOOK)), GOOD); assert.equal(await page.evaluate('window.came.strange'), true);
  await page.waitForFunction(async () => os.files.state().saved === 'saved' && (await os.files.workspaces.list()).length === 1, null, { timeout: 20000 });
});
clearTimeout(limit);
await context.close(); close(); fs.rmSync(profile, { recursive: true, force: true });
console.log(bad ? `${bad} went wrong` : 'all good');
process.exit(bad ? 1 : 0);
