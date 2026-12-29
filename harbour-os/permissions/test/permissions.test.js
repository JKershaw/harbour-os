// Quick tests of Permissions, with stand-ins for the other parts. `npm test`
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Puts the stand-in in the place of `commands/`, here and not in `package.json`: the whole's `npm test` runs this file without it.
import './stand-ins/without-commands.js';
import { memoryFiles } from './stand-ins/files.js';
import { askForToken } from './stand-ins/commands/git/src/ask.js';

// Only now, so that the stand-in is in place when `git.js` is looked for.
const { standIns, memory } = await import('./stand-ins/os.js');
const { create } = await import('../index.js');

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123';
const person = { by: 'person' };
const tick = () => new Promise((done) => setTimeout(done, 30));
const questions = (os) => os.records.all('questions');

function setUp(options) {
  const runtime = memoryFiles();
  const all = standIns({ runtime, every: 20, ...options });
  const { os } = all;
  os.records.add('apps', { id: 'terminal', name: 'Terminal', allowed: [] });
  os.records.add('apps', { id: 'prs', name: 'Pull requests', wants: [{ name: 'GITHUB_TOKEN' }], allowed: [] });
  os.records.add('programs', { id: 'p1', app: 'terminal', state: 'running' });
  os.records.add('programs', { id: 'p2', app: 'prs', state: 'starting' });
  return { ...all, runtime };
}
const answer = (os, allow, from = person, question = questions(os)[0].id) => os.controls.do('answer', { question, allow }, from);
const stop = (os, id) => os.records.change('programs', id, { state: 'stopped' });

test('a question waits, records itself, and is answered by the person', async () => {
  const { os } = setUp();
  const waiting = os.permissions.ask({ app: 'npm:left-pad', text: 'Install left-pad from npm?', box: 'Also this' });
  const [question] = questions(os);
  assert.equal(question.app, 'npm:left-pad');
  assert.equal(question.ticked, false);
  assert.ok(!('for' in question));
  os.records.change('questions', question.id, { ticked: true });
  assert.deepEqual(await answer(os, true), { ok: true });
  assert.deepEqual(await waiting, { allow: true, ticked: true });
  assert.equal(questions(os).length, 0);
  assert.deepEqual(os.records.lines.map((line) => line.type), ['question', 'question']);
  assert.equal((await answer(os, true, person, question.id)).ok, true, 'twice is harmless');
  assert.equal((await answer(os, false, person, question.id)).code, 'ended');
  assert.equal((await answer(os, true, person, 'nothing')).code, 'not_found');
});

test('an abort takes the question away, and is not a no', async () => {
  const { os } = setUp();
  const controller = new AbortController();
  const waiting = os.permissions.ask({ app: 'x', text: 'May it?' }, { signal: controller.signal });
  controller.abort();
  await assert.rejects(waiting, { code: 'ended' });
  assert.equal(questions(os).length, 0);
  await assert.rejects(os.permissions.ask({ app: 'x', text: 'May it?' }, { signal: controller.signal }), { code: 'ended' });
});

test('the end of its program is a no', async () => {
  const { os } = setUp();
  const waiting = os.permissions.ask({ app: 'prs', text: 'May it?', for: 'p2' });
  os.records.change('programs', 'p2', { state: 'stopping' });
  assert.equal((await waiting).allow, false);
  assert.equal(questions(os).length, 0);
});

test('who may answer', async () => {
  const { os } = setUp();
  os.permissions.ask({ app: 'x', text: 'May it?' });
  for (const from of [{ by: 'script' }, { by: 'assistant', mayAnswer: true }, { by: 'outside', name: 'claude' }, {}]) {
    assert.equal((await answer(os, true, from)).code, 'not_allowed');
  }
  assert.equal((await answer(os, true, { by: 'outside', name: 'x', mayAnswer: true })).code, 'not_allowed', 'about itself');
  assert.equal((await answer(os, false, { by: 'outside', name: 'claude', mayAnswer: true })).ok, true);
  assert.match(os.records.lines.at(-1).text, /^claude answered Not now/);
});

test('the line in Activity says who answered, and holds nothing that can be called', async () => {
  const { os } = setUp();
  os.permissions.ask({ app: 'x', text: 'May it?' });
  await answer(os, false, { by: 'outside', name: 'claude', mayAnswer: true, onStop: () => {} });
  const line = os.records.lines.at(-1);
  assert.deepEqual(line.from, { by: 'outside', name: 'claude' });
  assert.doesNotThrow(() => structuredClone(line));
});

test('allow changes `allowed`, and nothing else', async () => {
  const { os } = setUp();
  await os.permissions.allow('prs', 'github', true);
  await os.permissions.allow('prs', 'github', true);
  assert.deepEqual(os.records.get('apps', 'prs').allowed, [{ id: 'github', text: 'Use your GitHub account' }]);
  await os.permissions.allow('prs', 'github', false);
  assert.deepEqual(os.records.get('apps', 'prs').allowed, []);
  await assert.rejects(os.permissions.allow('nope', 'github', true), { code: 'not_found' });
});

test('secrets are kept by workspace, and covered up', async () => {
  const { os, storage } = setUp();
  const { secrets, hide } = os.permissions;
  await secrets.set('github', ` ${TOKEN}\n`);
  await secrets.set('ai', JSON.stringify({ kind: 'anthropic', model: 'claude-model', key: 'sk-ant-1234567890abcd' }));
  await secrets.set('app:weather:KEY', 'short-one');
  assert.equal(await secrets.get('github'), TOKEN);
  assert.equal(hide(`a ${TOKEN} b ${TOKEN}`), 'a ghp_••••••••0123 b ghp_••••••••0123');
  assert.equal(hide('sk-ant-1234567890abcd with claude-model'), 'sk-a••••••••abcd with claude-model');
  assert.equal(hide('short-one'), '••••••••');
  assert.equal(hide(undefined), undefined);
  os.files.workspace = { id: 'two' };
  assert.equal(await secrets.get('app:weather:KEY'), undefined);
  assert.equal(await secrets.get('github'), TOKEN);
  assert.equal(hide('short-one'), '••••••••', 'other workspaces’ secrets are covered too');
  await secrets.drop('one');
  assert.equal(hide('short-one'), 'short-one');
  await assert.rejects(secrets.set('other', 'x'), { code: 'bad_input' });
  await secrets.clear();
  assert.deepEqual(await secrets.names(), []);
  assert.equal(storage.getItem('harbour-os-3-permissions'), null);
});

test('a program gets its settings and its own secrets', async () => {
  const { os } = setUp();
  await os.permissions.secrets.set('app:web:KEY', 'the-weather-key');
  await os.permissions.secrets.set('app:web:OLD', 'not-asked-for');
  os.records.add('apps', { id: 'web', settings: { KEY: { secret: true }, CITY: 'Oslo', EMPTY: '', GONE: { secret: true } } });
  const { HARBOUR_ASK, ...rest } = await os.permissions.env('web', 'p9');
  assert.deepEqual(rest, { KEY: 'the-weather-key', CITY: 'Oslo' });
  assert.ok(HARBOUR_ASK);
});

test('an app with a GITHUB_TOKEN setting asks once', async () => {
  const { os } = setUp();
  assert.equal((await os.permissions.env('prs', 'p2')).GITHUB_TOKEN, undefined, 'no account, no question');
  await os.permissions.secrets.set('github', TOKEN);
  let waiting = os.permissions.env('prs', 'p2');
  assert.equal(questions(os)[0].for, 'p2');
  assert.match(questions(os)[0].text, /^Let Pull requests use your GitHub account\? It is for every project that was chosen at GitHub/);
  await answer(os, false);
  assert.equal((await waiting).GITHUB_TOKEN, undefined);
  waiting = os.permissions.env('prs', 'p2');
  await answer(os, true);
  assert.equal((await waiting).GITHUB_TOKEN, TOKEN);
  assert.equal((await os.permissions.env('prs', 'p2')).GITHUB_TOKEN, TOKEN);
});

test('two starts wait for one kind of answer', async () => {
  const { os } = setUp();
  await os.permissions.secrets.set('github', TOKEN);
  os.records.add('programs', { id: 'p3', app: 'prs', state: 'starting' });
  const both = [os.permissions.env('prs', 'p2'), os.permissions.env('prs', 'p3')];
  assert.equal(questions(os).length, 2);
  await answer(os, true);
  assert.deepEqual((await Promise.all(both)).map((env) => env.GITHUB_TOKEN), [TOKEN, TOKEN]);
  assert.equal(questions(os).length, 0);
});

test('every program gets a word, and a terminal never the key', async () => {
  const { os, runtime } = setUp();
  const first = await os.permissions.env('terminal', 'p1');
  const second = await os.permissions.env('terminal', 'p9');
  assert.match(first.HARBOUR_ASK, /^[0-9a-f]{48}$/);
  assert.notEqual(first.HARBOUR_ASK, second.HARBOUR_ASK);
  await os.permissions.secrets.set('github', TOKEN);
  await os.permissions.allow('terminal', 'github', true);
  assert.deepEqual(Object.keys(await os.permissions.env('terminal', 'p1')), ['HARBOUR_ASK']);
  os.records.add('apps', { id: 'claude', name: 'Claude Code', allowed: [] });
  os.records.add('programs', { id: 'p3', app: 'claude', state: 'starting' });
  assert.deepEqual(Object.keys(await os.permissions.env('claude', 'p3')), ['HARBOUR_ASK']);
  stop(os, 'p1');
  stop(os, 'p3');
  os.records.add('programs', { id: 'p9', app: 'terminal', state: 'stopped' });
  await tick();
  assert.equal(runtime.watchers.size, 0, 'nothing runs when no program can ask');
});

/** The real `git` side, against a folder in memory. Gives its token, or null. */
async function gitAsks(all, word, wanted) {
  const { writeFileSync, readFileSync, readdirSync, mkdtempSync, rmSync } = await import('node:fs');
  const folder = mkdtempSync(join(tmpdir(), 'ask-'));
  const controller = { done: false };
  const answer = askForToken(word, folder, wanted).finally(() => { controller.done = true; });
  // Carries the files between the real folder and the one in memory.
  const at = '/home/me/.harbour-os/ask';
  const [name] = readdirSync(folder);
  await all.runtime.files.write(`${at}/${name}`, readFileSync(`${folder}/${name}`, 'utf8'));
  const carry = setInterval(async () => {
    const reply = name.replace('.req', '.ans');
    try { writeFileSync(`${folder}/${reply}`, await all.runtime.files.read(`${at}/${reply}`)); } catch { /* not yet */ }
  }, 20);
  return {
    token: answer.finally(() => { clearInterval(carry); rmSync(folder, { recursive: true, force: true }); }),
    /** As if it had been stopped: its request goes. (The one here is then let go with a no.) */
    die: async () => {
      await all.runtime.files.remove(`${at}/${name}`);
      await tick(); await tick(); await tick();
      writeFileSync(`${folder}/${name.replace('.req', '.ans')}`, '{"token":null}');
    },
  };
}

/** A terminal with a pasted token or an account, and `git` asking in it. */
async function terminal(options) {
  const all = setUp(options);
  const { HARBOUR_ASK } = await all.os.permissions.env('terminal', 'p1');
  const git = async (wanted) => {
    const one = await gitAsks(all, HARBOUR_ASK, wanted);
    await tick();
    return one;
  };
  return { ...all, git };
}

test('git asks about one project, to read and perhaps to send, and no question comes twice', async () => {
  const { os, git } = await terminal();
  await os.permissions.secrets.set('github', TOKEN);
  let one = await git({ project: 'ada/site' });
  const [question] = questions(os);
  assert.match(question.text, /^Let git read ada\/site with your GitHub account\? The token that was pasted in can’t be made narrower/);
  assert.deepEqual([question.app, question.for, question.box, question.ticked, question.connect], ['terminal', 'p1', 'It may also send to it', false, undefined]);
  await answer(os, true);
  assert.equal(await one.token, TOKEN);
  assert.deepEqual(await os.permissions.github.git(), [{ project: 'ada/site', send: false }]);
  assert.equal(await (await git({ project: 'Ada/Site' })).token, TOKEN);
  assert.equal(questions(os).length, 0, 'the same project again');
  one = await git({ project: 'ada/site', send: true });
  assert.match(questions(os)[0].text, /^Let git send to ada\/site with your GitHub account\?/);
  assert.ok(!('box' in questions(os)[0]));
  await answer(os, false);
  assert.equal(await one.token, null);
  one = await git({ project: 'ada/site', send: true });
  await answer(os, true);
  assert.equal(await one.token, TOKEN);
  assert.deepEqual(await os.permissions.github.git(), [{ project: 'ada/site', send: true }]);
  one = await git({ project: 'ada/other' });
  assert.equal(questions(os).length, 1, 'another project is another question');
  os.records.change('questions', questions(os)[0].id, { ticked: true });
  await answer(os, true);
  assert.equal(await one.token, TOKEN);
  assert.deepEqual((await os.permissions.github.git()).at(-1), { project: 'ada/other', send: true });
  await os.permissions.github.takeBack('ada/other');
  one = await git({ project: 'ada/other' });
  assert.equal(questions(os).length, 1, 'taken back, so it is asked again');
  await answer(os, false);
  assert.equal(await one.token, null);
  for (const line of os.records.lines) assert.ok(!JSON.stringify(line).includes(TOKEN));
  stop(os, 'p1');
});

test('a yes answers every question that it covers, and the Store’s Get is a yes to reading', async () => {
  const { os, git } = await terminal();
  await os.permissions.secrets.set('github', TOKEN);
  const read = await git({ project: 'ada/site' });
  const same = await git({ project: 'ada/site' });
  const send = await git({ project: 'ada/site', send: true });
  assert.equal(questions(os).length, 2, 'the same question is one question');
  await answer(os, true, person, questions(os).find((one) => !one.box).id);
  assert.deepEqual(await Promise.all([read.token, same.token, send.token]), [TOKEN, TOKEN, TOKEN]);
  assert.equal(questions(os).length, 0);
  await os.permissions.allow('git', 'git:ada/got', true);
  assert.equal(await (await git({ project: 'ada/got' })).token, TOKEN);
  assert.equal(questions(os).length, 0);
  await assert.rejects(os.permissions.allow('git', 'git:../x', true), { code: 'bad_input' });
  stop(os, 'p1');
});

test('a list that came from elsewhere doesn’t count, and Disconnect takes it away', async () => {
  const { os, git } = await terminal();
  await os.permissions.secrets.set('github', TOKEN);
  os.records.setValue('git', { mark: 'guessed', list: [{ project: 'ada/site', send: true }] });
  assert.deepEqual(await os.permissions.github.git(), []);
  const one = await git({ project: 'ada/site', send: true });
  assert.equal(questions(os).length, 1);
  await answer(os, true);
  await one.token;
  await os.permissions.github.disconnect();
  assert.equal(os.records.value('git'), undefined);
  stop(os, 'p1');
});

test('git gets a key that is made for the one project, and nothing wider', async () => {
  const web = browser();
  const narrowed = [];
  let fails = false;
  const plain = web.page.fetch;
  web.page.fetch = async (to, init) => {
    if (to !== '/auth/github/narrow') return plain(to, init);
    narrowed.push(JSON.parse(init.body));
    return { json: async () => (fails ? { error: 'unprocessable' } : { token: `ghs_narrow${narrowed.length}key`, ends: Date.now() + HOUR }) };
  };
  const { os, git, notices } = await terminal({ page: web.page });
  await tick();
  const going = os.permissions.github.connect();
  web.heard({ token: 'good', renew: 'r1', ends: Date.now() + 8 * HOUR });
  await going;
  let one = await git({ project: 'ada/site' });
  assert.equal(questions(os)[0].text, 'Let git read ada/site with your GitHub account?');
  await answer(os, true);
  assert.equal(await one.token, 'ghs_narrow1key');
  assert.deepEqual(narrowed, [{ token: 'good', project: 'ada/site', send: false }]);
  assert.equal(os.permissions.hide('x ghs_narrow1key'), 'x ••••••••', 'a printed one is covered');
  fails = true;
  one = await git({ project: 'ada/site' });
  assert.equal(await one.token, null, 'never the wide one instead');
  assert.match(notices[0].text, /made no key for ada\/site/);
  stop(os, 'p1');
});

test('with no account and no app at GitHub, git gets a no at once', async () => {
  const all = await terminal();
  const git = await all.git();
  assert.equal(await git.token, null);
  assert.equal(all.notices.length, 1);
  assert.match(all.notices[0].text, /token can be pasted/);
  await all.notices[0].press();
  assert.deepEqual(all.done.at(-1), { name: 'open', input: { screen: 'settings', about: 'github' }, from: person });
  stop(all.os, 'p1');
});

test('a git that is stopped takes its question with it, and a forged request is not heard', async () => {
  const all = setUp();
  const { os, runtime } = all;
  await os.permissions.secrets.set('github', TOKEN);
  const { HARBOUR_ASK } = await os.permissions.env('terminal', 'p1');
  const pub = Buffer.from(generateKeyPairSync('x25519').publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)).toString('base64');
  const mac = createHmac('sha256', 'a guess').update(JSON.stringify([pub, 'ada/site', false])).digest('base64');
  await runtime.files.write('/home/me/.harbour-os/ask/forged.req', JSON.stringify({ pub, project: 'ada/site', send: false, mac }));
  await tick();
  assert.equal(questions(os).length, 0);
  const git = await gitAsks(all, HARBOUR_ASK);
  await tick();
  assert.equal(questions(os).length, 1);
  await git.die();
  assert.equal(questions(os).length, 0);
  assert.deepEqual(await os.permissions.github.git(), []);
  stop(os, 'p1');
  assert.equal(await git.token, null);
});

test('removing the account takes it from apps, here and in closed workspaces', async () => {
  const storage = memory();
  const { os } = setUp({ storage });
  await os.permissions.secrets.set('github', TOKEN);
  await os.permissions.allow('prs', 'github', true);
  await os.permissions.secrets.remove('github');
  assert.deepEqual(os.records.get('apps', 'prs').allowed, []);
  // The other workspace, opened later.
  const later = setUp({ storage });
  later.os.files.workspace = { id: 'two' };
  later.os.records.change('apps', 'prs', { allowed: [{ id: 'github', text: 'x' }] });
  await tick();
  assert.deepEqual(later.os.records.get('apps', 'prs').allowed, []);
});

/** What of the browser the account uses, with our server and GitHub's service played by functions. */
function browser({ whose = { good: 'ada' }, renew, ready = true } = {}) {
  const kept = memory();
  const it = {
    opened: [], went: [], asked: [], whose, renew, heard: null, storage: null, active: true,
    page: {
      navigator: { userActivation: { get isActive() { return it.active; } } },
      sessionStorage: kept,
      location: { pathname: '/', search: '?workspace=one', assign: (to) => it.went.push(to) },
      history: { state: null, replaceState: (a, b, to) => it.went.push(`back to ${to}`) },
      open: (to) => { it.opened.push(to); return it.blocked ? null : {}; },
      addEventListener: (name, fn) => { if (name === 'storage') { const before = it.storage; it.storage = (event) => { before?.(event); fn(event); }; } },
      BroadcastChannel: class { addEventListener(name, fn) { it.heard = (data) => fn({ data }); } },
      async fetch(to, { method, body, headers } = {}) {
        it.asked.push([to, body && JSON.parse(body)]);
        const answer = (status, json) => ({ status, ok: status < 300, json: async () => json });
        if (to === '/auth/github/') return answer(200, { ready });
        if (to === '/auth/github/narrow') return answer(200, { token: `narrow-${JSON.parse(body).project}`, ends: Date.now() + HOUR });
        if (to === '/auth/github/renew') { const [status, json] = await it.renew(JSON.parse(body).renew); return answer(status, json); }
        const login = it.whose[headers.authorization.slice(7)];
        if (!login) return answer(401, {});
        const { pathname, searchParams } = new URL(to);
        if (pathname === '/user') return answer(200, { login });
        const all = Array.from({ length: 101 }, (_, n) => ({ full_name: `ada/p${n}`, description: null, pushed_at: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}Z`, html_url: `https://github.com/ada/p${n}` }));
        const page = Number(searchParams.get('page')) - 1;
        if (pathname === '/user/installations') return answer(200, { installations: [{ id: 3 }] });
        return answer(200, { repositories: all.slice(page * 100, page * 100 + 100) });
      },
    },
  };
  return it;
}
const HOUR = 3_600_000;

test('GitHub is connected by its own page, which only signs in unless somebody wants to choose', async () => {
  const web = browser({ whose: { good: 'ada', other: 'bob' } });
  const { os, notices } = setUp({ page: web.page });
  await tick();
  const { github, secrets } = os.permissions;
  assert.deepEqual(github.state(), { account: null, app: true });
  const heard = [];
  github.on((state) => heard.push(state.account));
  web.active = false;
  await assert.rejects(github.connect(), { code: 'not_allowed' }, 'only from a click');
  web.active = true;
  let going = github.connect();
  assert.deepEqual(web.opened, ['/auth/github/start']);
  web.heard({ error: 'access_denied' });
  await assert.rejects(going, { code: 'not_allowed' });
  for (const error of ['Not Found', 'incorrect_client_credentials']) {
    going = github.connect();
    web.heard({ error });
    await assert.rejects(going, (failed) => /mistake of whoever runs it, and not yours/.test(failed.message));
  }
  going = github.connect();
  web.heard({ token: 'good', renew: 'r1', ends: Date.now() + 8 * HOUR });
  await going;
  assert.deepEqual(github.state(), { account: 'ada', app: true });
  assert.deepEqual(heard, ['ada']);
  assert.deepEqual([await secrets.get('github'), await secrets.get('github-renew'), (await secrets.names()).sort()], ['good', 'r1', ['github', 'github-renew']]);
  const projects = await github.projects();
  assert.equal(projects.length, 101);
  assert.deepEqual(projects[0], { name: 'ada/p59', about: '', address: 'https://github.com/ada/p59', changed: '2026-01-01T00:00:59Z' });
  await os.permissions.allow('prs', 'github', true);
  // Somebody else's account isn't what the app was allowed to use.
  going = github.connect({ choose: true });
  web.heard({ token: 'other', renew: 'r2', ends: Date.now() + 8 * HOUR });
  await going;
  assert.deepEqual(os.records.get('apps', 'prs').allowed, []);
  await github.disconnect();
  assert.deepEqual([github.state().account, await secrets.names()], [null, []]);
  github.connect().catch(() => {});
  assert.equal(web.opened.at(-1), '/auth/github/start');
  assert.equal(notices.length, 0);
});

test('a token is tried before it is kept, and the reason never holds it', async () => {
  const web = browser();
  const { os } = setUp({ page: web.page });
  await assert.rejects(os.permissions.github.useToken('bad_token'), (error) => error.code === 'not_allowed' && !error.message.includes('bad_token'));
  await assert.rejects(os.permissions.github.useToken('two words'), { code: 'bad_input' });
  assert.deepEqual(await os.permissions.secrets.names(), []);
  await os.permissions.github.useToken(' good ');
  assert.equal(os.permissions.github.state().account, 'ada');
});

test('it is renewed before the end, once, and nobody notices', async () => {
  const web = browser({ whose: { one: 'ada', two: 'ada' }, renew: async () => [200, { token: 'two', renew: 'r2', ends: Date.now() + 8 * HOUR }] });
  const { os, notices } = setUp({ page: web.page });
  await tick();
  const going = os.permissions.github.connect();
  web.heard({ token: 'one', renew: 'r1', ends: Date.now() + 5 * 60_000 });
  await going;
  assert.deepEqual(await Promise.all([os.permissions.secrets.get('github'), os.permissions.secrets.get('github')]), ['two', 'two']);
  assert.deepEqual(web.asked.filter(([to]) => to.endsWith('renew')).map(([, body]) => body), [{ renew: 'r1' }]);
  assert.equal(notices.length, 0);
});

test('a server that fails is asked again later, and a refusal is said, with the same button', async () => {
  let answer = [502, { error: 'unreachable' }];
  const web = browser({ whose: { one: 'ada' }, renew: async () => answer });
  const { os, notices } = setUp({ page: web.page });
  await tick();
  const going = os.permissions.github.connect();
  web.heard({ token: 'one', renew: 'r1', ends: Date.now() + 5 * 60_000 });
  await going;
  assert.equal(await os.permissions.secrets.get('github'), 'one', 'it is still good');
  assert.equal(notices.length, 0);
  await os.permissions.allow('terminal', 'github', true);
  answer = [400, { error: 'bad_refresh_token' }];
  web.whose = {}; // and GitHub doesn't take the token any more
  await assert.rejects(os.permissions.github.projects(), { code: 'not_allowed' });
  assert.equal(os.permissions.github.state().account, null);
  assert.match(notices[0].text, /ended the connection to the account ada/);
  assert.deepEqual([notices[0].button, notices[0].person], ['Connect GitHub', true]);
  assert.equal(os.records.get('apps', 'terminal').allowed.length, 1, 'what was allowed waits');
});

test('a git that needs an account waits, and Connect GitHub is the yes', async () => {
  const web = browser();
  const { os, git, notices } = await terminal({ page: web.page });
  const one = await git({ project: 'ada/site', send: true });
  assert.equal(questions(os)[0].connect, true);
  assert.match(questions(os)[0].text, /^Let git send to ada\/site with your GitHub account\? None is connected yet/);
  assert.equal((await answer(os, true, { by: 'outside', name: 'claude', mayAnswer: true })).code, 'not_allowed', 'an AI never connects an account');
  assert.equal(notices.length, 0);
  await answer(os, true);
  assert.deepEqual(web.opened, ['/auth/github/start']);
  await tick();
  assert.equal(notices[0].button, 'Connect GitHub', 'the window may have been closed');
  web.heard({ token: 'good', renew: null, ends: null });
  assert.equal(await one.token, 'narrow-ada/site');
  assert.deepEqual(await os.permissions.github.git(), [{ project: 'ada/site', send: true }]);
  assert.equal(questions(os).length, 0);
  stop(os, 'p1');
});

test('after GitHub ended it, Connect GitHub is asked once, and the box counts', async () => {
  const web = browser();
  const { os, git } = await terminal({ page: web.page });
  await tick();
  const connect = () => web.heard({ token: 'good', renew: 'r1', ends: Date.now() + 8 * HOUR });
  let going = os.permissions.github.connect();
  connect();
  await going;
  await os.permissions.allow('git', 'git:ada/site', true);
  web.whose = {};
  web.renew = async () => [400, {}];
  await assert.rejects(os.permissions.github.projects());
  assert.equal(os.permissions.github.state().account, null);
  web.whose = { good: 'ada' };
  const one = await git();
  assert.equal(questions(os)[0].connect, true);
  os.records.change('questions', questions(os)[0].id, { ticked: true });
  await answer(os, true);
  connect();
  assert.equal(await one.token, 'narrow-ada/site');
  assert.equal(questions(os).length, 0);
  assert.deepEqual(await os.permissions.github.git(), [{ project: 'ada/site', send: true }]);
  stop(os, 'p1');
});

test('“Not now” is a no, and connecting elsewhere turns the question into Allow', async () => {
  const web = browser();
  const { os, git } = await terminal({ page: web.page });
  let one = await git();
  await answer(os, false);
  assert.equal(await one.token, null);
  assert.equal(web.opened.length, 0);
  one = await git();
  assert.equal(questions(os)[0].connect, true);
  await os.permissions.github.useToken('good');
  await tick();
  assert.equal(questions(os).length, 1);
  assert.ok(!questions(os)[0].connect);
  await answer(os, true);
  assert.equal(await one.token, 'good', 'a pasted one can’t be made narrower');
  stop(os, 'p1');
});

test('with the small window blocked, the page goes itself and comes back to the same place', async () => {
  const web = browser();
  web.blocked = true;
  const storage = memory();
  const { os, done } = setUp({ page: web.page, storage });
  await tick();
  os.permissions.github.connect();
  await tick();
  assert.ok(done.includes('saved'));
  assert.deepEqual(web.went, ['/auth/github/start']);
  assert.deepEqual(JSON.parse(web.page.sessionStorage.getItem('harbour-os-3-github')), { gone: true });
  // The server's page puts its answer there and goes to `/`.
  web.page.sessionStorage.setItem('harbour-os-3-github', JSON.stringify({ token: 'good', renew: 'r1', ends: Date.now() + 8 * HOUR }));
  web.page.location.search = '';
  const later = setUp({ page: web.page, storage });
  await tick();
  assert.equal(web.went.at(-1), 'back to /?workspace=one');
  assert.equal(later.os.permissions.github.state().account, 'ada');
  assert.equal(web.page.sessionStorage.getItem('harbour-os-3-github'), null);
});

test('create is usable before anything else is there', () => {
  const permissions = create({}, { storage: memory() });
  assert.equal(permissions.hide('hello'), 'hello');
});

test('what is secret for some minutes is covered, also where a terminal breaks it', async () => {
  const { os } = setUp();
  const { hide, hideForNow } = os.permissions;
  hideForNow('made-up+state-4711');
  assert.equal(hide('state=made-up+state-4711&x'), 'state=••••••••&x');
  assert.equal(hide('a made-u\np+state\n-4711 b'), 'a •••••••• b');
  assert.equal(hide('│ made-up+st │\n│ ate-4711 │'), '│ •••••••• │');
  assert.equal(hide('made-up+state'), 'made-up+state');
  hideForNow('short');
  assert.equal(hide('short'), 'short');
  hideForNow('over-in-a-moment', 0);
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(hide('over-in-a-moment'), 'over-in-a-moment');
});

// --- Sites

/** A server with a relay, and an app of our own that needs two sites. */
function withRelay({ relay = ['github.com', 'api.anthropic.com'], says = {}, ...options } = {}) {
  const posted = [];
  let words = 0;
  const page = {
    fetch: async (address, init) => {
      if (address === '/relay/') return { json: async () => ({ hosts: relay }) };
      if (address === '/relay/word') {
        posted.push(JSON.parse(init.body));
        return { ok: true, json: async () => ({ word: `word-${++words}`, ends: Date.now() + 86_400_000, ...says }) };
      }
      throw new Error('offline');
    },
  };
  const all = standIns({ runtime: memoryFiles(), page, ...options });
  const { os } = all;
  os.apps = { list: async () => [{ name: 'Claude Code', sites: [{ host: 'api.anthropic.com', relay: true }, 'example.org'] }] };
  os.records.add('apps', { id: 'kimi', name: 'Kimi Code', allowed: [] });
  for (const id of ['k1', 'k2']) os.records.add('programs', { id, app: 'kimi', state: 'running' });
  return { ...all, posted, sites: os.permissions.sites };
}

/** The same for the server's owner, whom it takes anywhere. */
async function owned() {
  const all = withRelay({ says: { owner: true } });
  await all.os.permissions.secrets.set('github', TOKEN);
  await tick();
  return all;
}
/** What the list starts with: what our own apps need, and what the server names for everybody. */
const START = [{ host: 'api.anthropic.com', apps: ['Claude Code'] }, { host: 'github.com', apps: ['git'] }];

test('what the server names for everybody is on the list from the start, so git clone asks nothing', async () => {
  const { os, sites } = withRelay({ relay: ['github.com', 'api.anthropic.com', 'files.example.org'] });
  for (const host of ['github.com', 'GitHub.com', 'files.example.org']) assert.equal(await sites.may({ host, program: 'k1' }), true, host);
  assert.equal(questions(os).length, 0);
  assert.deepEqual(sites.state().only, [...START, { host: 'files.example.org', apps: [] }]);
  await sites.set({ only: ['api.anthropic.com', 'files.example.org'] });
  assert.deepEqual(sites.state().only.map((one) => one.host), ['api.anthropic.com', 'files.example.org'], 'it can be taken off like any other');
  const asked = sites.may({ host: 'github.com', program: 'k1' });
  await tick();
  assert.equal(questions(os).length, 1, 'and then it is asked about');
  await answer(os, true);
  assert.equal(await asked, true);
  assert.deepEqual(sites.state().only.find((one) => one.host === 'github.com'), { host: 'github.com', apps: ['git', 'Kimi Code'] });
});

test('a site that isn’t on the list is asked about, once for all who wait, and Allow keeps it', async () => {
  const { os, sites } = await owned();
  assert.equal(await sites.may({ host: 'api.anthropic.com', program: 'k1' }), true, 'an app of ours needs it');
  const both = [sites.may({ host: 'API.kimi.ai', program: 'k1' }), sites.may({ host: 'api.kimi.ai', program: 'k1' }), sites.may({ host: 'api.kimi.ai', program: 'k2' })];
  await tick();
  assert.equal(questions(os).length, 1);
  assert.equal(questions(os)[0].for, 'k1');
  assert.equal(questions(os)[0].text, 'Let Kimi Code reach api.kimi.ai through our server? That site refuses web pages. Our server passes everything on encrypted and can’t read it. Whether the site allows it is between you and them. “Allow” counts for every program in this browser.');
  await answer(os, true);
  assert.deepEqual(await Promise.all(both), [true, true, true]);
  assert.deepEqual(sites.state().only, [...START, { host: 'api.kimi.ai', apps: ['Kimi Code'] }]);
  assert.deepEqual(os.records.get('apps', 'kimi').allowed, [{ id: 'site:api.kimi.ai', text: 'Reach api.kimi.ai through our server' }]);
  assert.deepEqual(await sites.hosts(), ['github.com', 'api.anthropic.com', 'api.kimi.ai']);
  await os.permissions.allow('kimi', 'site:api.kimi.ai', false);
  assert.deepEqual(os.records.get('apps', 'kimi').allowed, []);
  assert.deepEqual(await sites.hosts(), ['github.com', 'api.anthropic.com']);
});

test('without a program, Not now holds for a minute and then it asks again', async (t) => {
  const { os, sites } = await owned();
  const first = sites.may({ host: 'api.kimi.ai' });
  await tick();
  await answer(os, false);
  assert.equal(await first, false);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  assert.equal(await sites.may({ host: 'api.kimi.ai' }), false, 'what tries again at once asks nothing');
  assert.equal(questions(os).length, 0);
  t.mock.timers.tick(60_000);
  const later = sites.may({ host: 'api.kimi.ai' });
  await tick();
  t.mock.timers.reset();
  assert.equal(questions(os).length, 1);
  await answer(os, true);
  assert.equal(await later, true);
});

test('Not now counts for that program until it ends, and the end of the asking program is nobody else’s no', async () => {
  const { os, sites } = await owned();
  const first = sites.may({ host: 'api.kimi.ai', program: 'k1' });
  await tick();
  await answer(os, false);
  assert.equal(await first, false);
  assert.equal(await sites.may({ host: 'api.kimi.ai', program: 'k1' }), false);
  assert.equal(questions(os).length, 0);
  const other = sites.may({ host: 'api.kimi.ai', program: 'k2' });
  await tick();
  assert.equal(questions(os).length, 1, 'another program is asked about');
  os.records.add('programs', { id: 'k3', app: 'kimi', state: 'running' });
  const third = sites.may({ host: 'api.kimi.ai', program: 'k3' });
  stop(os, 'k2');
  assert.equal(await other, false);
  await tick();
  assert.equal(questions(os)[0].for, 'k3');
  await answer(os, true);
  assert.equal(await third, true);
});

test('the four choices, the two lists, and a change that answers a waiting question', async () => {
  const { os, sites, storage } = await owned();
  let told = 0;
  sites.on(() => { told += 1; });
  const waiting = sites.may({ host: 'api.kimi.ai', program: 'k1' });
  await tick();
  await sites.set({ choice: 'all' });
  assert.equal(await waiting, true);
  assert.equal(questions(os).length, 0);
  await sites.set({ choice: 'except', except: ['api.kimi.ai.'] });
  assert.equal(await sites.may({ host: 'api.kimi.ai', program: 'k1' }), false);
  assert.equal(await sites.may({ host: 'api.anthropic.com', program: 'k1' }), true);
  await assert.rejects(sites.word({ host: 'api.kimi.ai' }), { code: 'ERR_HARBOUR_SITE' });
  await sites.set({ choice: 'none' });
  assert.deepEqual(await sites.hosts(), []);
  assert.equal(await sites.may({ host: 'api.anthropic.com', program: 'k1' }), false);
  await assert.rejects(sites.word({ host: 'api.anthropic.com' }), { code: 'ERR_HARBOUR_SITE', message: /switched off/ });
  await sites.set({ choice: 'only', only: ['api.kimi.ai'] });
  assert.deepEqual(sites.state().only.map((one) => one.host), ['api.kimi.ai'], 'one of ours can be taken off');
  assert.deepEqual(sites.state().except, ['api.kimi.ai'], 'the other list stays');
  assert.ok(storage.getItem('harbour-os-3-sites'));
  assert.ok(told >= 4);
  await assert.rejects(sites.set({ only: ['10.0.0.1'] }), { code: 'bad_input' });
  await assert.rejects(sites.set({ choice: 'some' }), { code: 'bad_input' });
});

test('the word: one for many connections, a new one for an old one, the token only when connected', async () => {
  const { os, sites, posted } = withRelay({ says: { owner: true } });
  assert.equal(await sites.word({ host: 'api.anthropic.com' }), 'word-1');
  assert.equal(await sites.word({ host: 'api.anthropic.com' }), 'word-1');
  assert.equal(await sites.word({ host: 'api.anthropic.com', old: 'word-1' }), 'word-2');
  assert.deepEqual(posted, [{}, {}]);
  assert.equal(await sites.may({ host: 'api.kimi.ai', program: 'k1' }), false, 'beyond the server’s list, without an account');
  assert.equal(questions(os).length, 0);
  await os.permissions.secrets.set('github', TOKEN);
  await tick();
  assert.deepEqual(posted.at(-1), { token: TOKEN });
  assert.equal(sites.state().owner, true);
  const beyond = sites.may({ host: 'api.kimi.ai', program: 'k1' });
  await tick();
  await answer(os, true);
  assert.equal(await beyond, true);
  await os.permissions.secrets.clear();
  assert.deepEqual(sites.state().only, START);
});

test('somebody who isn’t the owner is not asked about other sites, and a server without a relay passes nothing', async () => {
  const stranger = withRelay({ says: { owner: false } });
  await stranger.os.permissions.secrets.set('github', TOKEN);
  await tick();
  assert.equal(await stranger.sites.may({ host: 'api.kimi.ai', program: 'k1' }), false);
  assert.equal(stranger.sites.state().owner, false);
  await assert.rejects(stranger.sites.word({ host: 'api.kimi.ai' }), { message: /only its owner/ });
  const off = withRelay({ relay: [] });
  assert.equal(await off.sites.may({ host: 'api.anthropic.com', program: 'k1' }), false);
  assert.deepEqual(await off.sites.hosts(), []);
  await assert.rejects(off.sites.word({ host: 'api.anthropic.com' }), { message: /passes nothing on/ });
});

test('whether it goes further is asked again when somebody else connects, without a Disconnect between', async () => {
  const web = browser({ whose: { owner: 'ada', other: 'bob', renewed: 'bob' } });
  const github = web.page.fetch;
  web.page.fetch = async (to, init) => {
    if (to === '/relay/') return { json: async () => ({ hosts: ['github.com'] }) };
    if (to !== '/relay/word') return github(to, init);
    web.asked.push([to]);
    const { token } = JSON.parse(init.body);
    return { ok: true, json: async () => ({ word: 'w', ends: Date.now() + 86_400_000, owner: token === 'owner' }) };
  };
  const { os } = setUp({ page: web.page });
  const { sites } = os.permissions;
  const words = () => web.asked.filter(([to]) => to === '/relay/word').length;
  await tick();
  await os.permissions.github.useToken('owner');
  await tick();
  assert.equal(sites.state().owner, true);
  const told = [];
  sites.on((state) => told.push(state.owner));
  await os.permissions.github.useToken('other');
  await tick();
  assert.equal(sites.state().owner, false);
  assert.equal(told.at(-1), false);
  assert.equal(await sites.may({ host: 'api.kimi.ai', program: 'p1' }), false);
  assert.equal(questions(os).length, 0);
  const before = words();
  await os.permissions.github.useToken('renewed');
  await tick();
  assert.equal(words(), before, 'another token of the same person asks nothing new');
});

test('a question that was asked for no program is for the first program that waits for it', async () => {
  const { os, sites } = await owned();
  const none = sites.may({ host: 'api.kimi.ai' });
  await tick();
  assert.ok(!('for' in questions(os)[0]));
  const one = sites.may({ host: 'api.kimi.ai', program: 'k1' });
  const two = sites.may({ host: 'api.kimi.ai', program: 'k2' });
  await tick();
  assert.equal(questions(os).length, 1);
  assert.equal(questions(os)[0].for, 'k1');
  assert.match(questions(os)[0].text, /^Let Kimi Code reach/);
  await answer(os, true);
  assert.deepEqual(await Promise.all([none, one, two]), [true, true, true]);
});

/** GitHub's service, which is slow to say whose `token` is until `release` is called. */
function slow(token, options) {
  const web = browser(options);
  const real = web.page.fetch;
  let open;
  const held = new Promise((done) => { open = done; });
  web.page.fetch = async (to, how) => {
    if (to.endsWith('/user') && how.headers.authorization === `Bearer ${token}`) await held;
    return real(to, how);
  };
  return { web, release: async () => { open(); await tick(); } };
}
const WHOSE = { slow: 'ada', good: 'bob' };

test('a token that is still being tried counts for nothing after Disconnect, another token or erasing', async () => {
  for (const [newer, left] of [
    [(p) => p.github.disconnect(), undefined],
    [(p) => p.secrets.remove('github'), undefined],
    [(p) => p.secrets.clear(), undefined],
    [(p) => p.github.useToken('good'), 'good'],
    [(p) => p.secrets.set('github', 'good'), 'good'],
    [(p) => assert.rejects(p.github.useToken('wrong'), { code: 'not_allowed' }), undefined],
  ]) {
    const { web, release } = slow('slow', { whose: WHOSE });
    const { os } = setUp({ page: web.page });
    const first = assert.rejects(os.permissions.github.useToken('slow'), { code: 'ended' });
    await newer(os.permissions);
    await release();
    await first;
    assert.equal(await os.permissions.secrets.get('github'), left);
  }
});

test('an answer from GitHub’s page counts only while going there is the newest press', async () => {
  for (const [newer, left] of [
    [(p) => p.github.disconnect(), undefined],
    [(p) => p.github.useToken('good'), 'good'],
  ]) {
    for (const when of ['before it comes', 'while it is tried']) {
      const { web, release } = slow('slow', { whose: WHOSE });
      const { os, notices } = setUp({ page: web.page });
      await tick();
      // Settled either way: by the newer press.
      const going = os.permissions.github.connect().catch((error) => assert.equal(error.code, 'ended'));
      if (when === 'while it is tried') web.heard({ token: 'slow', renew: 'r', ends: null });
      await newer(os.permissions);
      if (when === 'before it comes') web.heard({ token: 'slow', renew: 'r', ends: null });
      await release();
      await going;
      assert.equal(await os.permissions.secrets.get('github'), left, when);
      assert.equal(notices.length, 0);
    }
  }
});

test('a press in another tab counts here too, and nothing is taken without a press', async () => {
  const storage = memory();
  const { web, release } = slow('slow', { whose: WHOSE });
  const here = setUp({ page: web.page, storage });
  const there = setUp({ page: browser({ whose: WHOSE }).page, storage });
  await tick();
  web.heard({ token: 'good', renew: null, ends: null });
  await tick();
  assert.equal(await here.os.permissions.secrets.get('github'), undefined, 'nobody pressed');
  const going = assert.rejects(here.os.permissions.github.connect(), { code: 'ended' });
  web.heard({ token: 'slow', renew: null, ends: null });
  await there.os.permissions.github.disconnect();
  web.storage({ key: 'harbour-os-3-permissions' });
  await going;
  await release();
  assert.equal(await here.os.permissions.secrets.get('github'), undefined);
});

test('of two tokens from GitHub’s page, the slow first one doesn’t replace the second', async () => {
  const { web, release } = slow('slow', { whose: WHOSE });
  const { os } = setUp({ page: web.page });
  await tick();
  const going = os.permissions.github.connect();
  web.heard({ token: 'slow', renew: null, ends: null });
  web.heard({ token: 'good', renew: null, ends: null });
  await going;
  await release();
  assert.equal(await os.permissions.secrets.get('github'), 'good');
});

test('with the window blocked, the page stays if something newer was done while the work was saved', async () => {
  const web = browser();
  web.blocked = true;
  const { os } = setUp({ page: web.page });
  await tick();
  let saved;
  os.files.save = () => new Promise((done) => { saved = done; });
  const going = assert.rejects(os.permissions.github.connect(), { code: 'ended' });
  await os.permissions.github.disconnect();
  saved();
  await going;
  await tick();
  assert.deepEqual(web.went, []);
});

test('neither an old name nor an old key outlives Disconnect', async () => {
  const web = browser({ whose: { good: 'ada', other: 'bob' } });
  const real = web.page.fetch;
  let release, hold = null;
  web.page.fetch = async (to, how) => {
    const answer = await real(to, how);
    if (hold && to.endsWith(hold)) await new Promise((done) => { release = done; });
    return answer;
  };
  const { os, git } = await terminal({ page: web.page });
  await tick();
  const going = os.permissions.github.connect();
  web.heard({ token: 'good', renew: null, ends: null });
  await going;
  await os.permissions.allow('git', 'git:ada/site', true);
  hold = '/narrow';
  const one = await git();
  await os.permissions.github.disconnect();
  release();
  assert.equal(await one.token, null);
  // The token is replaced while GitHub still says whose the old one is.
  hold = '/user';
  await os.permissions.secrets.set('github', 'good');
  await tick();
  const old = release;
  hold = null;
  await os.permissions.secrets.set('github', 'other');
  await tick();
  old();
  await tick();
  assert.equal(os.permissions.github.state().account, 'bob');
  stop(os, 'p1');
});
