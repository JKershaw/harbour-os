// apps.md, "Its commands work in Terminal", and apps/works-here.md: what needs only Node.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createCommands } from '../commands.js';
import { list } from '../list.js';
import { insteadOf, tried, triedFor, triedSentence } from '../tried.js';
import { turned } from '../try.js';
import { program } from '../work.js';

/** Runs one job of work.js on this computer. */
function job(dir, what) {
  writeFileSync(path.join(dir, 'work.cjs'), program);
  const answer = path.join(dir, 'answer.json');
  execFileSync(process.execPath, [path.join(dir, 'work.cjs')], { env: { ...process.env, HARBOUR_APPS_JOB: encodeURIComponent(JSON.stringify({ ...what, answer })) } });
  const said = JSON.parse(readFileSync(answer, 'utf8'));
  assert.equal(said.failed, undefined);
  return said.done;
}

test('a command starts in the folder one is in, with the settings, and goes when its app does', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'commands-'));
  try {
    const file = path.join(dir, 'say.js');
    writeFileSync(file, "#!/usr/bin/env node\nconsole.log(JSON.stringify([process.cwd(), process.argv.slice(2), process.env.A, process.env.B, process.env.ALWAYS])); process.exit(3);\n");
    const folder = path.join(dir, 'bin');
    job(dir, { kind: 'commands', folder, files: [{ name: 'say', app: 'sayer', file, settings: { A: 'set', B: 'set' }, always: { ALWAYS: '1' } }] });
    const command = path.join(folder, 'say');
    assert.equal(readFileSync(command, 'utf8').split('\n')[1], '// app sayer');
    const ran = spawnSync(command, ['two words'], { cwd: dir, encoding: 'utf8', env: { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, B: 'mine', ALWAYS: '0' } });
    assert.equal(ran.status, 3, ran.stderr);
    const [cwd, args, a, b, always] = JSON.parse(ran.stdout);
    assert.ok(cwd.endsWith(path.basename(dir)));
    assert.deepEqual([args, a, b, always], [['two words'], 'set', 'mine', '1']);
    job(dir, { kind: 'commands', folder, files: [] });
    assert.deepEqual(readdirSync(folder), []);
    assert.ok(existsSync(file));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('of two apps with one command, the one installed first has it, until the person says otherwise', async () => {
  const apps = new Map();
  const values = new Map();
  const files = {};
  const add = (id, more) => {
    apps.set(id, { id, name: id, settings: {}, start: {}, ...more });
    files[`/home/me/apps/${id}`] = { 'package.json': JSON.stringify({ name: id, bin: { serve: './s.js' } }), 's.js': '' };
  };
  const os = {
    records: {
      all: () => [...apps.values()],
      get: (kind, id) => apps.get(id),
      change: (kind, id, fields) => apps.set(id, { ...apps.get(id), ...fields }),
      value: (name) => values.get(name),
      setValue: (name, value) => values.set(name, value),
      on: () => () => {},
    },
    runtime: {
      files: {
        read: async (at) => files[path.dirname(at)]?.[path.basename(at)],
        list: async (at) => Object.keys(files[at] ?? {}).map((name) => ({ name, folder: false })),
      },
    },
  };
  // The work itself is tried above.
  os.programs = { guard: () => Promise.resolve({}) };
  os.runtime.run = () => new Promise(() => {});
  os.runtime.files.write = async () => {};
  const commands = createCommands(os);
  add('zeta');
  await commands.sync();
  add('alpha');
  await commands.sync();
  assert.deepEqual(commands.list(), [{ name: 'serve', app: 'zeta', others: ['alpha'] }]);
  await commands.prefer('serve', 'alpha');
  assert.deepEqual(commands.list(), [{ name: 'serve', app: 'alpha', others: ['zeta'] }]);
  apps.delete('alpha');
  await commands.sync();
  assert.deepEqual(commands.list(), [{ name: 'serve', app: 'zeta', others: [] }]);
});

test('tried.json holds every app on our list and the others, in its firm form, with nothing assumed', () => {
  const keys = ['name', 'source', 'version', 'when', 'runtime', 'starts', 'does', 'signs_in', 'returns', 'why', 'instead', 'by_hand'];
  for (const one of tried) {
    assert.deepEqual(Object.keys(one), keys, one.name);
    for (const key of ['starts', 'does', 'signs_in', 'returns']) assert.ok([true, false, null].includes(one[key]), `${one.name} ${key}`);
  }
  const names = tried.map((one) => one.name);
  for (const name of [...list.map((one) => one.name), 'Doom', 'Sheep', 'Notes', 'Hello', 'Codex', 'Gemini CLI', 'Playwright', 'Vite with React', 'Next.js', 'Astro', 'TypeScript', 'tsx', 'esbuild', 'webpack', 'Vitest', 'Jest', 'ESLint', 'Prettier', 'Express', 'Fastify', 'SQLite', 'PGlite', 'Prisma', 'Python', 'Docker']) assert.ok(names.includes(name), name);
});

test('what was tried, in words', () => {
  assert.equal(triedSentence({ version: '2.1.112', when: '2026-12-27', starts: true, does: true, signs_in: true, returns: true }),
    'Tried on 27 December, version 2.1.112: it starts, does its job, signs in, and comes back after a reload.');
  assert.equal(triedSentence({ starts: false }), 'Tried: it doesn’t start.');
  assert.equal(triedSentence(triedFor('npm:@anthropic-ai/claude-code@2.1.112')), 'Tried on 24 December, version 2.1.112: it starts and signs in.');
  assert.equal(triedSentence(triedFor('npm:left-pad')), null);
  assert.match(insteadOf('@anthropic-ai/claude-code'), /2\.1\.112/);
  assert.equal(insteadOf('left-pad'), '');
  assert.equal(turned([{ name: 'A', starts: true }], [{ name: 'A', starts: false }]), 'Turned: A no longer starts.');
});
