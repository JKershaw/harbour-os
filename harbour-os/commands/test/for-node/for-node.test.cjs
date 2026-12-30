// node --test commands/test/for-node/for-node.test.cjs
// The same checks twice: as on any computer, and as in the runtime.
'use strict';
require('../own-path.cjs');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { files, runnable } = require('./stand-in.cjs');

function here(before) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'for-node-')));
  try {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(home, name)), { recursive: true });
      fs.writeFileSync(path.join(home, name), text, { mode: runnable.includes(name) ? 0o755 : 0o644 });
    }
    const NODE_OPTIONS = [...before, path.join(home, '.harbour-os/lib/for-node.cjs')].map((file) => `--require ${file}`).join(' ');
    const result = spawnSync('node', ['checks.mjs'], { cwd: home, env: { ...process.env, NODE_OPTIONS }, encoding: 'utf8', timeout: 60000 });
    return result.stdout + result.stderr;
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}
const allOk = (text) => assert.ok(/^END\r?$/m.test(text) && !text.includes('FAILED'), text);

test('plain Node', () => allOk(here([])));
test('plain Node with the parts for the runtime', () => allOk(here([path.join(__dirname, 'pretend-runtime.cjs')])));
