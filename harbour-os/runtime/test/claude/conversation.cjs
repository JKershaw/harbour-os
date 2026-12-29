// A piece of work with Claude Code, from its first start until it is found again after the tab was closed. The same in a terminal
// window of Harbour OS and on the real Node of this computer, and then what both screens showed, side by side.
//   node runtime/test/claude/conversation.cjs OUT [real]     CLAUDE_CLI: cli.js of 2.1.112 on this computer, for the real one. UNTIL: the name of the
//   last step. STOP=1: ends at the first that fails. THEN: a script that gets the terminal at the end
const fs = require('fs'), path = require('path'), { execFileSync, spawn } = require('child_process'); const { serve } = require('./api.cjs');
const [out, only] = process.argv.slice(2), COLS = 100, ROWS = 31, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); fs.mkdirSync(out, { recursive: true });
const lines = Array.from({ length: 1000 }, (_, i) => `line ${i + 1} of what somebody copied from a log: ü ${'x'.repeat(i % 60)}`).join('\n');
const yes = 'Do you want to', ready = /❯\s*\n─+\n/;
// [name, what is pressed, what has to come then, how long it may take]. '<…>' is a key, and { paste } is pasted
const steps = [
  ['start', [], /trust this folder/, 60], ['trust', ['<Enter>'], /want to use this API key/, 20], ['key', ['<Up>', '<Enter>'], /\? for shortcuts/, 20],
  ['read', ['Read this project, please', '<Enter>'], /Shall I mend that\?/, 30],
  ['tests: it asks', ['Run the tests', '<Enter>'], yes, 20], ['tests', ['<Enter>'], /should be 3\.60/, 40],
  ['mend: first file', ['Yes, mend it', '<Enter>'], yes, 20], ['mend: second file', ['<Enter>'], /package\.json\?/, 20], ['mend: third file', ['<Enter>'], /README\.md\?/, 20], ['mend: test again', ['<Enter>'], /want to proceed/, 20], ['mend', ['<Enter>'], /Now both tests pass/, 40],
  ['server: it asks', ['Start the server', '<Enter>'], yes, 20], ['server: it runs', ['<Enter>'], /Ask it for its page/, 20], ['server', ['<Enter>'], /Total: 7\.10/, 30],
  ['escape in an answer', ['Tell me a long story', '<Enter>', /Sentence \d\d of/, '<Escape>'], /Interrupted/, 20],
  ['slow', ['Do something slow', '<Enter>'], /step 4/, 30], ['escape in a command', ['<Escape>'], /Interrupted|interrupted/, 20],
  ['paste', [{ paste: lines }], /\[Pasted text #1 \+\d+ lines\]/, 20], ['paste: sent', [' How many lines are these?', '<Enter>'], /the last one is/, 20],
  ['second agent', ['Give this to a second agent', '<Enter>'], /there are 4 JavaScript files\./i, 30],
  ['help', ['?'], /double tap esc|to undo/, 10], ['help is gone', ['<Backspace>', '<Escape>'], ready, 10], ['commands', ['/'], /\/\w+ {3,}/, 10], ['commands are gone', ['<Backspace>'], ready, 10],
  ['mode', ['<Shift+Tab>'], /accept edits on/, 10], ['all of it', ['<Control+o>'], /ctrl\+o to toggle/i, 10], ['all of it is gone', ['<Control+o>'], ready, 10],
  ['end', ['<Control+c>', '<Control+c>'], /--resume|ENDED/, 10],
  ['again', ['<again>'], /all of it|there are 4 JavaScript files|Found|4 JavaScript/i, 60], ['again: it knows', ['What did we do?', '<Enter>'], /You have written to me \d+ times/, 20],
];
const clean = (s) => s.split('\n').map((l) => l.trimEnd()).join('\n').trim();

async function tab() {
  const { open } = require('../desk.cjs'), api = await serve({ log: path.join(out, 'tab.log') }), folder = path.join(out, 'profile'), port = 20000 + Math.floor(Math.random() * 20000); fs.rmSync(folder, { recursive: true, force: true });
  const how = { folder, port, size: { width: 1400, height: 900 }, direct: 'stand-in.test', args: ['--host-resolver-rules=MAP stand-in.test 127.0.0.1'],
    before: (c) => process.env.RAW && c.addInitScript(() => { const W = window.Worker; window.raw = {}; window.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener('message', ({ data: x }) => { if (x.bytes) (window.raw[x.run] ??= []).push(Array.from(x.bytes)); }); } }; }) }; let desk, page, program, window, began;
  const terminal = async (line) => {
    await desk.act(page, 'close', { finished: true }).catch(() => {}); const o = await desk.act(page, 'open', { app: 'terminal', new: true }); ({ program, window } = o); await wait(500); await desk.act(page, 'arrange', { window, width: 870, height: 640 }); await wait(700);
    await page.locator('.xterm-helper-textarea').last().focus(); await page.keyboard.type(line); await page.keyboard.press('Enter'); began = Date.now();
  };
  const CLAUDE = `env ANTHROPIC_BASE_URL=http://stand-in.test:${api.port} ANTHROPIC_API_KEY=${api.key} DISABLE_AUTOUPDATER=1 ${process.env.MORE ?? ''} /home/me/.harbour-os-apps`;
  const begin = async (more = '') => { desk = await open(how); page = await desk.visit(); if (!more) { const t0 = Date.now(), r = await desk.act(page, 'install', { source: 'npm:@anthropic-ai/claude-code@2.1.112', seconds: 120 }); console.log('installed', JSON.stringify(r), Date.now() - t0, 'ms'); const top = path.join(__dirname, 'project'); for (const f of fs.readdirSync(top, { recursive: true })) if (fs.statSync(path.join(top, f)).isFile()) await desk.act(page, 'write_file', { path: `/home/me/shop/${f}`, text: fs.readFileSync(path.join(top, f), 'utf8') }); if (process.env.PUT) await desk.act(page, 'write_file', { path: '/home/me/put.js', text: fs.readFileSync(process.env.PUT, 'utf8') }); }
    const app = (await desk.act(page, 'run', { command: 'ls -d /home/me/*/claude-code /home/me/.*/*/claude-code 2>/dev/null', seconds: 10 })).text.trim().split('\n')[0]; await terminal(`cd shop; ${CLAUDE.replace('/home/me/.harbour-os-apps', app)}/node_modules/.bin/claude${more}`); };
  return { api, began: () => began, page: () => page, desk: () => desk, program: () => program, begin, screen: async () => (await desk.act(page, 'read_terminal', { program, what: 'screen' })).text ?? '', shot: (f) => page.screenshot({ path: f }),
    text: (s) => page.keyboard.type(s, { delay: 5 }), key: (k) => page.keyboard.press(k.replace(/^Up$/, 'ArrowUp')), paste: (s) => page.evaluate((s) => { const d = new DataTransfer(); d.setData('text/plain', s); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, s),
    again: async () => { await wait(1500); await desk.close(); await begin(' --continue'); }, close: async () => { await desk.close(); api.close(); } };
}
async function real() {
  const HOMES = path.resolve(out, 'home'), T = (...a) => execFileSync('tmux', ['-L', 'niat-cc', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }), cli = process.env.CLAUDE_CLI; fs.rmSync(HOMES, { recursive: true, force: true }); fs.rmSync(HOMES + '.log', { force: true });
  fs.mkdirSync(HOMES); fs.cpSync(path.join(__dirname, 'project'), HOMES + '/shop', { recursive: true }); fs.writeFileSync(HOMES + '/.claude.json', '{ "hasCompletedOnboarding": true }\n');
  const begin = async (more = '') => { spawn('sh', [path.join(__dirname, 'real.sh'), COLS, ROWS, cli, ...(more ? [more] : [])], { env: { ...process.env, HOMES, PORT: 4777 }, stdio: 'inherit' }); for (let i = 0; i < 100; i++) { await wait(100); try { T('has-session'); return; } catch { /* not yet */ } } };
  return { T, begin, screen: async () => T('capture-pane', '-p', '-t', 'cc'), shot: () => {}, text: async (s) => T('send-keys', '-t', 'cc', '-l', s), key: async (k) => T('send-keys', '-t', 'cc', k === 'Shift+Tab' ? 'BTab' : k === 'Backspace' ? 'BSpace' : k.replace('Control+', 'C-')), paste: async (s) => { fs.writeFileSync(HOMES + '.paste', s); T('load-buffer', HOMES + '.paste'); T('paste-buffer', '-p', '-t', 'cc'); },
    again: async () => { T('kill-server'); await wait(1500); await begin('--continue'); }, close: async () => { T('kill-server'); } };
}
const kind = only === 'real' ? 'real' : 'tab';
if (kind === 'real' && !process.env.CLAUDE_CLI) { console.error('CLAUDE_CLI has to name cli.js of @anthropic-ai/claude-code@2.1.112'); process.exit(1); }
(async () => {
  const t = await (kind === 'real' ? real() : tab()), screens = {}, times = {}; let failed = 0;
  const until = async (what, seconds) => { const end = Date.now() + seconds * 1000; for (;;) { const s = await t.screen(); if (typeof what === 'string' ? s.includes(what) : what.test(s)) return true; if (Date.now() > end) return false; await wait(40); } };
  await t.begin(); let t0 = t.began?.() ?? Date.now();
  for (const [name, keys, what, seconds] of steps) {
    if (name !== 'start') t0 = Date.now(); let ok = true;
    for (const k of keys) { if (k instanceof RegExp) ok = await until(k, seconds); else if (k.paste) await t.paste(k.paste); else if (k === '<again>') { await t.again(); t0 = t.began?.() ?? Date.now(); } else if (/^<.*>$/.test(k)) await t.key(k.slice(1, -1)); else await t.text(k); if (k === '<again>') continue; await wait(150); if (k !== keys.at(-1)) t0 = Date.now(); }
    ok = ok && await until(what, seconds); times[name] = Date.now() - t0; await wait(600); screens[name] = clean(await t.screen()); await t.shot(path.join(out, `${name.replace(/\W+/g, '-')}.png`));
    console.log(ok ? 'yes' : 'NO ', name, times[name], 'ms'); if (!ok) { failed++; console.log(screens[name]); if (process.env.STOP) break; } if (process.env.UNTIL === name) break;
  }
  fs.writeFileSync(path.join(out, `${kind}.json`), JSON.stringify({ screens, times }, null, 1)); if (process.env.THEN) await require(path.resolve(process.env.THEN))(t);
  await t.close(); process.exit(failed ? 1 : 0);
})();
