// `node runtime/test/bring.mjs`: what `bring.js` does with `version.json`. GitHub is a stand-in that gives a made-up
// project, so this says nothing about Node in a tab itself, only that the named commit is fetched and built once.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const place = fs.mkdtempSync(path.join(os.tmpdir(), 'bring-'));
const file = (name, data) => { const at = path.join(place, name); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, data); };
const BUILT = 'export const start = 1;\n';
file('repo/made/package.json', JSON.stringify({ name: 'x', version: '1.0.0', scripts: { build: 'node build.js' } }));
file('repo/made/package-lock.json', JSON.stringify({ name: 'x', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'x', version: '1.0.0' } } }));
file('repo/made/build.js', `const fs=require('fs');fs.mkdirSync('dist');fs.writeFileSync('dist/node-in-a-tab.js',${JSON.stringify(BUILT)});fs.writeFileSync('dist/index.html','for trying');`);
execFileSync('tar', ['-czf', path.join(place, 'repo.tar.gz'), '-C', place, 'repo']);
for (const name of ['bring.js', 'version.json']) file(`runtime/${name}`, fs.readFileSync(path.join(import.meta.dirname, '..', name)));
file('runtime/package.json', '{"type":"module"}');

const asked = [];
globalThis.fetch = async (url) => { asked.push(url); return new Response(fs.readFileSync(path.join(place, 'repo.tar.gz'))); };
try {
  const { bring } = await import(path.join(place, 'runtime/bring.js'));
  await bring(); await bring();
  const { repository, commit } = JSON.parse(fs.readFileSync(path.join(place, 'runtime/version.json'), 'utf8'));
  assert.deepEqual(asked, [`https://codeload.github.com/${repository}/tar.gz/${commit}`]);
  const to = path.join(place, 'runtime/node-in-a-tab');
  assert.deepEqual(fs.readdirSync(to).sort(), ['from.json', 'node-in-a-tab.js']);
  assert.equal(fs.readFileSync(path.join(to, 'node-in-a-tab.js'), 'utf8'), BUILT);
  console.log('ok   the commit that version.json names is fetched and built once, and what is built isn’t changed');
} finally {
  fs.rmSync(place, { recursive: true, force: true });
}
