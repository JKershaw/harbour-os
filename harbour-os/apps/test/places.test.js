// Which files in the home folder are an app's although they lie outside its folder.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesOf } from '../places.js';

function desktop(files, apps) {
  const list = async (path) => {
    const all = Object.keys(files).filter((one) => one.startsWith(`${path}/`)).map((one) => one.slice(path.length + 1).split('/')[0]);
    if (!all.length) throw Object.assign(new Error('nothing'), { code: 'ENOENT' });
    return [...new Set(all)].map((name) => ({ name }));
  };
  const read = async (path) => { if (!(path in files)) throw Object.assign(new Error('nothing'), { code: 'ENOENT' }); return files[path]; };
  return { records: { all: () => apps }, runtime: { files: { list, read } } };
}
const app = (id, name, source, args = []) => ({ id, name, source, start: { command: 'node', args } });
const H = '/home/me';

test('what has the name of the app, of its package or of its command is its data', async () => {
  const canon = app('canon-app', 'Canon', 'https://x.org/canon-app.tgz');
  const claude = app('claude-code', 'Claude Code', 'npm:@anthropic-ai/claude-code', [`${H}/apps/claude-code/node_modules/@anthropic-ai/claude-code/cli.js`]);
  const os = desktop({
    [`${H}/apps/canon-app/package.json`]: '{"name":"canon-app","bin":{"canon":"bin/canon.js"}}',
    [`${H}/apps/claude-code/package.json`]: '{"dependencies":{"@anthropic-ai/claude-code":"1"}}',
    [`${H}/apps/claude-code/node_modules/@anthropic-ai/claude-code/package.json`]: '{"name":"@anthropic-ai/claude-code","bin":{"claude":"cli.js"}}',
    [`${H}/.local/share/canon-app/a`]: '', [`${H}/.config/canon/a`]: '', [`${H}/.config/canonical/a`]: '', [`${H}/canon/a.md`]: '', [`${H}/one/a`]: '',
    [`${H}/.claude/a`]: '', [`${H}/.claude.json`]: '', [`${H}/.harbour-os/a`]: '', [`${H}/.npm-global/a`]: '',
  }, [canon, claude]);
  assert.deepEqual(await placesOf(os, canon), [`${H}/.local/share/canon-app`, `${H}/.config/canon`]);
  assert.deepEqual(await placesOf(os, claude), [`${H}/.claude`, `${H}/.claude.json`]);
});

test('what two apps could claim stays, and so does what is everybody’s', async () => {
  const [a, b] = [app('notes', 'Notes', 'npm:notes'), app('notes-2', 'Notes', 'file:/x')];
  const os = desktop({ [`${H}/.notes/a`]: '', [`${H}/.config/npm/a`]: '', [`${H}/.npm/a`]: '' }, [a, b]);
  assert.deepEqual(await placesOf(os, a), []);
  assert.deepEqual(await placesOf(desktop({ [`${H}/.config/a/b`]: '', [`${H}/.npm/a`]: '' }, [app('config', 'Npm', 'npm:config')]), app('config', 'Npm', 'npm:config')), []);
});
