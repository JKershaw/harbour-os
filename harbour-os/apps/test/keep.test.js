// harbour-os/apps.md, "Keeping what runs", the script that counts when there is nothing else, and what `try.js` leaves alone.
import assert from 'node:assert/strict';
import test from 'node:test';
import { canStart, scriptInstead } from '../facts.js';
import { processOf, startOf } from '../keep.js';
import { toTry } from '../try.js';

test('without bin, start and main, the first of dev, serve, preview and develop counts', () => {
  assert.equal(scriptInstead({ scripts: { build: 'x', develop: 'node a', serve: 'node b' } }, 'github'), 'serve');
  assert.equal(scriptInstead({ scripts: { start: 'node a', dev: 'node b' } }, 'github'), null);
  assert.equal(scriptInstead({ bin: 'a.js', scripts: { dev: 'node b' } }, 'github'), null);
  assert.equal(scriptInstead({ scripts: { build: 'x' } }, 'file'), null);
  assert.equal(canStart({ scripts: { dev: 'vite' } }, 'github'), true);
});

test('in a package from npm such a script counts only if what it names comes along', () => {
  assert.equal(scriptInstead({ main: 'i.js', scripts: { dev: 'tsc --watch' }, devDependencies: { typescript: '5' } }, 'npm'), null);
  assert.equal(scriptInstead({ scripts: { dev: 'node server.js' } }, 'npm'), 'dev');
  assert.equal(scriptInstead({ scripts: { dev: 'vite' }, dependencies: { vite: '7' } }, 'npm'), 'dev');
});

test('the process that is kept: the one that listens if that is told, and else what the shell started', () => {
  const own = (pid, parent, command, since = pid) => ({ pid, parent, command, since, program: 'p1' });
  const figures = [own(1, 0, 'bash -i'), own(2, 1, 'sh -c "node s.js"'), own(3, 2, 'node s.js'), own(4, 3, 'esbuild --service')];
  assert.equal(processOf(figures, { id: 'p1' }).command, 'node s.js');
  assert.equal(processOf(figures.map((one) => (one.pid === 4 ? { ...one, ports: [5173] } : one)), { id: 'p1', pages: [{ port: 5173 }] }).pid, 4);
  assert.equal(processOf([own(1, 0, 'bash')], { id: 'p1' }), undefined);
});

test('a kept command is started as words, or by the shell if only a shell can read it', () => {
  assert.deepEqual(startOf('node s.js --port 1', '/a'), { command: 'node', args: ['s.js', '--port', '1'], folder: '/a' });
  assert.deepEqual(startOf('a && b', '/a').args, ['-c', 'a && b']);
});

test('what was tried by hand isn’t written over by a trial', () => {
  const list = [{ name: 'A', source: 'npm:a', by_hand: null }, { name: 'Prettier', source: 'npm:prettier', by_hand: '2026-12-28' }, { name: 'Python', source: null }];
  assert.deepEqual(toTry(list), { here: [list[0]], byHand: ['Prettier'] });
  assert.deepEqual(toTry(list, ['A']), { here: [list[0]], byHand: [] });
});
