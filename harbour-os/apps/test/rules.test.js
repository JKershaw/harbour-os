// The rules of canon/harbour-os/apps.md that need neither a browser nor the runtime.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { said } from '../dom.js';
import { aboutApp, canStart, hostsOf, missing, nativeOnly, readSites, waysToStart } from '../facts.js';
import { hello } from '../hello.js';
import { icons, letterIcon } from '../icons.js';
import { inWords } from '../install.js';
import { cameWithUs, doom, entryFor, groups, list, withWords } from '../list.js';
import { search } from '../npm.js';
import { forFile, forFolder, imports } from '../single.js';
import { idFrom, nameFrom, readSource, readTyped } from '../source.js';
import { findStart } from '../start.js';
import { packageJson } from '../tgz.js';
import { heard, runtimeName } from '../try.js';
import { asText, simpleWords, typedWords } from '../words.js';

test('a start script is taken apart only when it is one simple command', () => {
  assert.deepEqual(simpleWords('node  server.js --name "two words" \'$x\''), ['node', 'server.js', '--name', 'two words', '$x']);
  for (const line of ['a && b', 'NODE_ENV=x node a', 'a | b', 'a $HOME', 'a "$HOME"', 'a > b', 'a *.js', 'a; b', 'a "b', '', 'a `b`']) assert.equal(simpleWords(line), null, line);
});

test('words after the command survive being shown and read again', () => {
  for (const words of [['-s', 'slides'], ['a b', ''], ['say "hi"', "it's"], ["'x"], ['port=PORT']]) assert.deepEqual(typedWords(asText(words)), words);
});

test('names and ids', () => {
  assert.equal(nameFrom('@acme/log-viewer'), 'Log viewer');
  assert.equal(idFrom('@acme/log-viewer'), 'log-viewer');
  assert.equal(idFrom('Owner/My.Project'), 'my.project');
  assert.equal(idFrom('Two Words & more'), 'two-words-more');
  assert.equal(idFrom('..'), 'app');
});

test('sources', () => {
  assert.equal(readSource('npm:@a/b@1.2.3').version, '1.2.3');
  assert.equal(readSource('npm:@a/b@1.2.3').key, 'npm:@a/b');
  assert.equal(readSource('file:~/x/../y').path, '/home/me/y');
  for (const bad of ['cowsay', 'npm:', 'npm:a b', 'npm:a@1; rm', 'github:x', 'github:a/b#--upload-pack=x y', 'file:/etc/passwd', 'file:../../etc', 'npm:../x']) assert.throws(() => readSource(bad), { code: 'bad_input' }, bad);
});

test('what is typed into the box', () => {
  const all = {
    'markdown slides': { words: 'markdown slides' }, cowsay: { words: 'cowsay' }, 'cowsay@1.5.0': { source: 'npm:cowsay@1.5.0' }, '@marp-team/marp-cli': { source: 'npm:@marp-team/marp-cli' },
    'https://github.com/a/b': { source: 'github:a/b' }, 'github.com/a/b.git': { source: 'github:a/b' }, 'git@github.com:a/b.git': { source: 'github:a/b' }, 'https://github.com/a/b/tree/dev?x=1': { source: 'github:a/b#dev' },
    'a/b': { source: 'github:a/b' }, 'npm:x': { source: 'npm:x' }, 'https://www.npmjs.com/package/@a/b': { source: 'npm:@a/b' }, '/home/me/x': { source: 'file:/home/me/x' }, 'c++ parser': { words: 'c++ parser' },
  };
  for (const [typed, wanted] of Object.entries(all)) assert.deepEqual(readTyped(typed), wanted, typed);
});

test('bin comes before start, start before main, and main never counts for npm', () => {
  const pkg = { name: '@a/b', bin: { x: 'x.js', b: './b.js' }, scripts: { start: 'node s.js' }, main: 'm.js' };
  assert.deepEqual(waysToStart(pkg, 'github'), [{ file: 'b.js' }, { words: ['node', 's.js'] }, { file: 'm.js' }]);
  assert.equal(waysToStart(pkg, 'npm').length, 2);
  assert.equal(canStart({ main: 'm.js' }, 'npm'), false);
  assert.equal(canStart({ main: 'm.js' }, 'file'), true);
  assert.deepEqual(waysToStart({ scripts: { start: 'node a.js', prestart: 'x' } }, 'file'), [{ script: true }]);
  assert.deepEqual(waysToStart({ bin: '../../x.js' }, 'file'), []);
});

const names = (prefix, all) => Object.fromEntries(all.map((one) => [prefix + one, '1']));
test('native packages are told apart by their record', () => {
  const native = [
    { name: '@anthropic-ai/claude-code', dist: { unpackedSize: 212717 }, optionalDependencies: names('@anthropic-ai/claude-code-', ['linux-x64', 'darwin-arm64']) },
    { name: '@biomejs/biome', dist: { unpackedSize: 1239519 }, optionalDependencies: names('@biomejs/cli-', ['linux-x64', 'win32-x64']) },
    { name: 'turbo', dist: { unpackedSize: 808823 }, optionalDependencies: names('@turbo/', ['linux-64', 'windows-64']) },
    { name: 'x', cpu: ['x64'] }, { name: 'x', os: ['darwin'] },
  ];
  const fine = [
    { name: '@anthropic-ai/claude-code', dist: { unpackedSize: 49328681 }, optionalDependencies: names('@img/sharp-', ['linux-x64', 'darwin-arm64']) },
    { name: 'node-red', optionalDependencies: { '@node-rs/bcrypt': '1' } }, { name: 'vite', optionalDependencies: { fsevents: '1' } }, { name: 'x', os: ['linux', 'darwin'] }, { name: 'x', os: ['!win32'] },
    { name: 'esbuild', optionalDependencies: names('@esbuild/', ['linux-x64', 'win32-x64']) }, { name: 'x', cpu: ['wasm32'] },
  ];
  for (const one of native) assert.match(nativeOnly(one) ?? '', /can’t run here/, one.name);
  for (const one of fine) assert.equal(nativeOnly(one), null, one.name);
});

test('what an app says about itself', () => {
  const about = aboutApp({ name: 'a-b', description: 'D', harbour: { icon: './i.svg', width: 800, height: 10, settings: [{ name: 'KEY', secret: true }, { name: 'PATH' }, { name: 'b-d' }, { name: 'KEY' }], sites: ['a.com', 5] } }, 'x');
  assert.deepEqual(about, { name: 'A b', about: 'D', width: 800, height: 150, sites: ['a.com'], wants: [{ name: 'KEY', about: '', secret: true, optional: false }], icon: 'i.svg' });
  assert.equal(aboutApp({ harbour: { icon: '../../x.svg' } }, 'x').icon, undefined);
  assert.equal(missing({ wants: about.wants, settings: {} }).length, 1);
  assert.equal(missing({ wants: about.wants, settings: { KEY: { secret: true } } }).length, 0);
});

/** Files in memory, with the runtime's calls. */
const memory = (files) => ({
  read: async (path) => new TextEncoder().encode(files[path]),
  async list(folder) {
    const all = new Map();
    for (const path of Object.keys(files)) if (path.startsWith(`${folder}/`)) { const [name, ...rest] = path.slice(folder.length + 1).split('/'); all.set(name, rest.length > 0); }
    return [...all].map(([name, isFolder]) => ({ name, folder: isFolder }));
  },
});
const start = (pkg, files, more = {}) => findStart({ files: memory(Object.fromEntries(Object.entries(files).map(([path, text]) => [`/s/${path}`, text]))), root: '/s', home: '/h', base: '', pkg, kind: 'github', called: 'it', ...more });

test('how it starts depends on the files that are there', async () => {
  assert.deepEqual(await start({ name: 'p', bin: 'cli' }, { 'node_modules/p/cli.js': '#!/usr/bin/env -S node --no-warnings\n' }, { base: 'node_modules/p', kind: 'npm' }), { command: 'node', args: ['--no-warnings', '/h/node_modules/p/cli.js'], folder: '/h' });
  assert.deepEqual(await start({ scripts: { start: 'serve -l 80' } }, { 'node_modules/.bin/serve': '#!/usr/bin/env node' }), { command: 'node', args: ['/h/node_modules/.bin/serve', '-l', '80'], folder: '/h' });
  assert.deepEqual(await start({ scripts: { start: 'a && b' } }, { x: '' }), { command: 'npm', args: ['run', 'start', '--'], folder: '/h' });
  assert.deepEqual(await start({ scripts: { start: './go.sh now' } }, { 'go.sh': 'echo' }), { command: '/home/me/.harbour-os/bin/bash', args: ['/h/go.sh', 'now'], folder: '/h' });
  assert.deepEqual(await start({ scripts: { start: 'node gone.js' }, main: 'm' }, { 'm.js': '' }), { command: 'node', args: ['/h/m.js'], folder: '/h' });
  await assert.rejects(start({ name: 'x' }, {}, { kind: 'npm' }), /is a library/);
  await assert.rejects(start({ bin: 'x.js' }, {}), /isn’t in it/);
  await assert.rejects(start({ bin: 'x' }, { x: '\x7fELF' }), /native/);
});

test('a missing file is built first, once', async () => {
  const files = { '/s/package.json': '' };
  let built = 0;
  const found = await findStart({ files: memory(files), root: '/s', home: '/h', base: '', kind: 'github', called: 'it', pkg: { scripts: { start: 'node dist/i.js', build: 'tsc' } }, build: async () => { built += 1; files['/s/dist/i.js'] = ''; } });
  assert.deepEqual([built, found.args], [1, ['dist/i.js']]);
});

test('the packages that a single file uses', () => {
  const text = `// import a from 'comment'
import React, { useState } from "react"; import * as d3 from 'd3';
import {x} from '@a/b/deep'
import 'style.css/x'; const u = "https://x.y/z"; /* import q from 'quoted' */
import {
  One,
  Two } from 'lucide-react';
import type { T } from 'types-only';
export { z } from 'zed'; const l = import('lazy'); import fs from 'node:fs'; import p from 'path';
export default () => <p>import this from here</p>`;
  assert.deepEqual(imports(text).packages.sort(), ['@a/b', 'd3', 'lazy', 'lucide-react', 'react', 'style.css', 'types-only', 'zed']);
  assert.deepEqual(imports("import a from './b'; import c from '@/ui'").files, ['./b', '@/ui']);
  assert.throws(() => forFile('a.png', '', 'a', 'A'), { code: 'bad_input' });
  assert.throws(() => forFile('a.jsx', "import a from './b'", 'a', 'A'), /whole folder/);
  assert.equal(JSON.parse(forFile('a b.html', '', 'a-b', 'A').files['package.json']).main, 'harbour-serve.mjs');
  assert.ok(forFolder('x')['harbour-serve.mjs'].includes('"index.html"'));
});

test('a package file at an address is a source, and its package.json is found in it', async () => {
  const address = 'https://www.example.org/files/canon-app.tgz';
  assert.deepEqual(readSource(address), { kind: 'web', name: 'canon-app', key: address, text: address });
  assert.equal(readTyped('www.example.org/files/canon-app.tgz').source, address);
  assert.equal(readTyped('https://github.com/a/b/releases/download/v1/b.tgz').source, 'https://github.com/a/b/releases/download/v1/b.tgz');
  assert.equal(readTyped('https://github.com/a/b').source, 'github:a/b');
  assert.throws(() => readSource('https://example.org/page.html'), { code: 'bad_input' });
  assert.equal(entryFor(readSource('npm:@jkershaw/canon')).name, 'Canon');
  const head = (name, size) => Buffer.concat([Buffer.from(name.padEnd(124, '\0')), Buffer.from(size.toString(8).padStart(11, '0')), Buffer.alloc(377)]);
  const file = (name, text) => Buffer.concat([head(name, text.length), Buffer.from(text), Buffer.alloc((512 - (text.length % 512)) % 512)]);
  const tar = Buffer.concat([file('package/a/package.json', '{"name":"not this"}'), file('package/readme', 'x'.repeat(700)), file('package/package.json', '{"name":"this"}'), Buffer.alloc(1024)]);
  assert.equal(await packageJson(new Uint8Array(gzipSync(tar))), '{"name":"this"}');
  assert.equal(await packageJson(new Uint8Array(tar)), '{"name":"this"}');
  assert.equal(await packageJson(new Uint8Array(Buffer.from('hello'))), null);
});

test('a search looks at our own first, by any of its words', () => {
  const names = (words) => withWords([...list, ...cameWithUs], words).map(({ name }) => name);
  assert.equal(names('claude code')[0], 'Claude Code');
  assert.deepEqual(names('CLAUDE'), ['Claude Code']);
  assert.deepEqual(names('markdown slides'), ['Marp']);
  assert.equal(names('a game for the break')[0], 'Sheep');
  assert.deepEqual(names('left-pad'), []);
  assert.equal(names('http server')[0], 'HTTP Server');
});

test('our own list is complete, and only our version of a thing is on it', () => {
  assert.equal(list.length, 10);
  assert.equal(entryFor(readSource('npm:@anthropic-ai/claude-code')).name, 'Claude Code');
  assert.equal(entryFor(readSource('npm:@anthropic-ai/claude-code@2.1.200')), undefined);
  assert.equal(entryFor(readSource('npm:tiddlywiki@5.1.0')), undefined);
  assert.deepEqual(entryFor(readSource('npm:tiddlywiki')).words, ['notes', '--listen', 'port=PORT']);
  for (const icon of [...Object.values(icons), letterIcon('x', '<b> "x"')]) assert.match(icon, /^<svg[^>]+>.*<\/svg>$/s);
  assert.ok(!letterIcon('x', '<b>').includes('<b>'));
  assert.equal(JSON.parse(hello['package.json']).harbour.name, 'Hello');
});

test('searching puts the exact name first and libraries last', async (t) => {
  const packages = { slides: { main: 'x' }, tool: { bin: 'x' }, lib: {}, native: { bin: 'x', cpu: ['x64'] } };
  t.mock.method(globalThis, 'fetch', async (url) => {
    const { pathname, hostname } = new URL(url);
    if (hostname === 'api.npmjs.org') return Response.json({ downloads: 7 });
    if (pathname.includes('/-/')) return Response.json({ objects: ['lib', 'tool'].map((name) => ({ downloads: { weekly: 3 }, package: { name, version: '1.0.0', description: 'A [link](http://x) <b>x</b>' } })) });
    const name = pathname.split('/')[1];
    return packages[name] ? Response.json({ name, version: '1.0.0', ...packages[name] }) : new Response('', { status: 404 });
  });
  const items = (await search('slides')).map(({ item }) => item);
  assert.deepEqual(items.map((one) => [one.name, one.starts, one.downloads]), [['slides', false, 7], ['tool', true, 3], ['lib', false, 3]]);
  assert.equal(items[1].about, 'A link x');
  assert.deepEqual(Object.keys(items[1]), ['source', 'name', 'version', 'about', 'downloads', 'starts']);
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('no'); });
  await assert.rejects(search('slides'), { code: 'failed', message: /can’t be reached/ });
});

test('what npm prints becomes a reason', () => {
  const source = readSource('npm:x');
  const words = (step, said) => inWords(Object.assign(new Error('npm ended with 1'), { step, said }), source, 'X').message;
  assert.equal(words('npm', "npm error code E404\nnpm error 404 Not Found - GET https://registry.npmjs.org/a - Not found\nnpm error 404  'a@*' is not in this registry."), 'It needs a package that npm doesn’t have: a.');
  assert.match(words('npm', '<ref *1> Error: spawnSync /home/me/a/node_modules/@typescript/typescript-linux-x64/lib/tsc ENOEXEC\nstderr: undefined\n}\n❌ "tsc --build" exited with 1'), /is a native program/);
  assert.equal(words('npm', 'sh: line 1: ts-scripts: command not found\nnpm error code 127\nnpm error command failed\nnpm notice\nnpm notice New major version of npm available! 11 -> 12\nnpm notice'), 'npm couldn’t get its packages: sh: line 1: ts-scripts: command not found');
  assert.equal(words('npm', "npm error code E404\nnpm error 404 Not Found - GET https://registry.npmjs.org/@a%2fb - Not found\nnpm error 404  The requested resource '@a/b@^1.0.0' could not be found or you do not have permission to access it."), 'It needs a package that npm doesn’t have: @a/b.');
  assert.match(words('npm', 'npm error code ETARGET\nnpm error notarget No matching version found for a@9.'), /a@9$|a@9\.$/);
  assert.match(words('run', 'Error: Cannot find module y\n    at x\nNode.js v24'), /Cannot find module y/);
});

test('what the Store says about Canon is what was seen last', () => {
  const said = list.find((one) => one.name === 'Canon').notes.join(' ');
  assert.match(said, /Since version 1\.3 .*24 December 2026/);
  assert.doesNotMatch(said, /23 December|folders only/);
});

test('what the Store says about Claude Code: the subscription first, then the key, and one is enough', () => {
  const claude = list.find((one) => one.name === 'Claude Code');
  const said = (hosts) => claude.notes.filter(({ relay, noRelay }) => (!relay || hosts.includes(relay)) && (!noRelay || !hosts.includes(noRelay))).map((note) => note.text ?? note).join('\n');
  const [on, off] = [said(['platform.claude.com', 'api.anthropic.com']), said([])];
  assert.match(on, /One of the two is enough[^]*With a subscription:.*`\/login`[^]*With an API key[^]*What Claude Code asks Anthropic goes through the server/);
  assert.match(off, /One of the two is enough[^]*signing in can’t be finished here[^]*With an API key/);
  assert.doesNotMatch(off, /`\/login`|goes through/);
  assert.match(list.find((one) => one.name === 'Canon').notes.join(' '), /Claude Code, signed in or with a key/);
});

test('every app on our list is in one group, and every group has only such', () => {
  const held = groups.flatMap(({ holds }) => holds);
  assert.equal(new Set(held).size, held.length);
  assert.deepEqual([...held].sort(), [...list, doom, ...cameWithUs].map(({ name }) => name).sort());
  assert.equal(groups.length, 5);
  assert.deepEqual(groups.at(-1), { name: 'For a break', holds: ['Doom', 'Sheep'] });
  for (const name of ['Pi', 'Kimi Code']) {
    const entry = list.find((one) => one.name === name);
    assert.match(entry.source, /@\d+\.\d+\.\d+$/);
    assert.ok(entry.stays && entry.pageless && entry.folder === '/home/me' && (entry.settings ?? []).every((one) => one.secret && one.optional));
  }
});

test('the sites of an app: names, and those that refuse web pages', () => {
  assert.deepEqual(readSites(['a.com', { host: 'b.com', relay: true }, { host: 'c.com' }, { relay: true }, 5, null, 'b.com']), ['a.com', { host: 'b.com', relay: true }, 'c.com']);
  assert.deepEqual(hostsOf(['a.com', { host: 'b.com', relay: true }]), ['a.com', 'b.com']);
});

test('relay.json names what our own list marks as refusing web pages', () => {
  const marked = list.flatMap((entry) => (entry.sites ?? []).filter((one) => one.relay).map((one) => one.host));
  assert.deepEqual(JSON.parse(readFileSync(new URL('../relay.json', import.meta.url), 'utf8')), [...new Set(marked)]);
});

test('Kimi Code: two ways to sign in, the one for everywhere else first, and what is said before installing', () => {
  const kimi = list.find((entry) => entry.name === 'Kimi Code');
  assert.deepEqual(kimi.signIns.map(({ args }) => args), [['login', '--region', 'global'], ['login', '--region', 'mainland-cn']]);
  assert.match(said(kimi.before, ['api.kimi.ai']).map((one) => one.text).join(' '), /through the server.*own account, not for sharing/);
  assert.doesNotMatch(said(kimi.before, null).map((one) => one.text).join(' '), /server/);
});

test('npx and its yes are left out of a start script', async () => {
  const files = { list: async (at) => (at.endsWith('.bin') ? [{ name: 'serve', folder: false }] : []), read: async () => new TextEncoder().encode('#!/usr/bin/env node\n') };
  const start = await findStart({ files, root: '/r', home: '/h', base: '', pkg: { scripts: { start: 'npx -y serve .' } }, kind: 'github', called: 'x' });
  assert.deepEqual(start, { command: 'node', args: ['/h/node_modules/.bin/serve', '.'], folder: '/h' });
});

test('npm that answers is never said to be out of reach', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  for (const [status, said] of [[414, /finds nothing, because it can’t search for that/], [400, /can’t search for that/], [503, /was reached, and answered with an error \(503\)/]]) {
    globalThis.fetch = async () => new Response('{}', { status });
    await assert.rejects(search('a'.repeat(2000)), (error) => said.test(error.message) && !/can’t be reached/.test(error.message));
  }
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(search('slides'), /npm can’t be reached/);
});

test('a refusal that is about the trial says nothing about the app', () => {
  for (const code of ['not_ready', 'waiting', 'timed_out', 'ended']) assert.throws(() => heard({ ok: false, code, message: 'no' }), /no/);
  assert.equal(heard({ ok: false, code: 'failed' }).code, 'failed');
  // The name that the file of the runtime gives it, and none if there is no such file.
  assert.equal(runtimeName(new URL('../needs.json', import.meta.url)), process.env.HARBOUR_RUNTIME || null);
  assert.equal(runtimeName(new URL('./nowhere.json', import.meta.url)), process.env.HARBOUR_RUNTIME || null);
});
