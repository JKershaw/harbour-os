// node --test commands/test/words.test.cjs
// programs.md, "The last step": where our server's relay doesn't go, an error says so in words. Whatever does go through it is the
// runtime's business, and is tried there and in starting/relay-page.browser.js.
'use strict';
require('./own-path.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { test, after } = require('node:test');
const { spawnSync } = require('node:child_process');

const ours = fs.mkdtempSync(path.join(os.tmpdir(), 'harbour-words-'));
fs.mkdirSync(path.join(ours, 'lib'));
fs.copyFileSync(path.join(__dirname, '../lib/for-node.cjs'), path.join(ours, 'lib/for-node.cjs'));
after(() => fs.rmSync(ours, { recursive: true, force: true }));

/** Nobody answers here, whoever is asked. */
const NOBODY = "const dns = require('dns'); dns.lookup = (h, o, f) => (f ?? o)(null, o?.all ? [{ address: '127.0.0.1', family: 4 }] : '127.0.0.1', 4);";
const WAYS = {
  request: (url) => `const r = https.request('${url}', no); r.on('error', no); r.end();`,
  get: (url) => `https.get('${url}', no).on('error', no);`,
  fetch: (url) => `fetch('${url}').then(no, (e) => no(e.cause ?? e));`,
};
function said(way, url, hosts) {
  if (hosts) fs.writeFileSync(path.join(ours, 'relay.json'), JSON.stringify({ hosts })); else fs.rmSync(path.join(ours, 'relay.json'), { force: true });
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/proxy/i.test(name)));
  return spawnSync('node', ['-e', `${NOBODY} const https = require('https'), no = (e) => console.log(e.code, e.message, '|', e.cause?.code ?? ''); ${WAYS[way](url)}`], { env: { ...env, NODE_OPTIONS: `--require ${ours}/lib/for-node.cjs` }, encoding: 'utf8' }).stdout;
}
for (const way of Object.keys(WAYS)) test(`an error in words, and only where the relay is missing: ${way}`, () => {
  const url = 'https://platform.claude.com/v1/oauth/token';
  for (const none of [null, []]) assert.match(said(way, url, none), /^ERR_HARBOUR_RELAY platform\.claude\.com: It doesn’t answer programs in a web page, and this Harbour OS has no relay\. \| ECONNREFUSED/);
  assert.match(said(way, url, ['api.anthropic.com']), /the relay of this Harbour OS doesn’t go there/);
  assert.match(said(way, url, ['platform.claude.com']), /^ECONNREFUSED/);
  assert.match(said(way, 'https://api.anthropic.com/api/oauth/profile', []), /has no relay/);
  for (const other of ['https://api.anthropic.com/v1/messages', 'https://example.org/']) assert.match(said(way, other, []), /^ECONNREFUSED/);
});
