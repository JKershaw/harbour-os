// Looking at screens and pages and using them, in a real browser with a stand-in desktop.
// `node --test controls/test/pages.browser.js`. Takes about a minute, with several side by side.

import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.js';

const { chromium } = createRequire(import.meta.url)('playwright');

const TODO = `<title>Todo</title><style>li button { display: none } li:hover button { display: inline } .gone { display: none } .faint { opacity: 0 } .faint:hover { opacity: 1 }</style>
<h1>Things to <em>do</em></h1><p class="gone">You can't see this</p>
<form><label>New one <input id="new" placeholder="What?"></label></form><ul></ul>
<label><input type="checkbox" id="all"> Show all</label>
<label>Size <select id="size"><option value="s">Small</option><option value="m">Medium</option></select></label>
<input type="password" aria-label="Key" value="hunter22"><input type="number" aria-label="How many" value="1">
<button disabled>Not yet</button><button class="faint">Hidden help</button><div id="div" style="cursor:pointer">Plain <b>press</b></div>
<a href="/second.html">Second page</a><div contenteditable aria-label="Notes">old</div><p id="log"></p><table><tr><th>Name</th><td>Ann</td></tr></table>
<script>
  const log = (text) => { document.querySelector('#log').textContent += text + ';'; };
  const input = document.querySelector('#new');
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { const li = document.createElement('li'); li.innerHTML = '<span></span> <button aria-label="Delete">x</button>'; li.firstChild.textContent = input.value; li.querySelector('button').onclick = () => li.remove(); document.querySelector('ul').append(li); input.value = ''; } });
  input.addEventListener('blur', () => log('left the field'));
  document.querySelector('#all').addEventListener('change', (event) => log('all ' + event.target.checked));
  document.querySelector('#size').addEventListener('change', (event) => log('size ' + event.target.value));
  document.querySelector('#div').addEventListener('pointerdown', () => log('down'));
  document.querySelector('#div').addEventListener('click', () => { log('div'); document.querySelector('#new').focus(); });
  document.addEventListener('keydown', (event) => log('key ' + event.key));
</script>`;
let slow = 0;
const PAGES = {
  '/todo.html': TODO,
  '/second.html': async () => { await new Promise((go) => setTimeout(go, 700)); return '<title>Second</title><h2>The second page</h2>'; },
  '/drawing.html': '<title>Drawing</title><canvas width="100" height="100"></canvas>',
  '/late.html': '<title>Late</title><div id="root"></div><script>setTimeout(() => { root.innerHTML = "<h1>Here now</h1>"; }, 1000)</script>',
  '/keys.html': '<title>Keys</title><button onclick="f.focus()">Go</button><input id="f" aria-label="F" onkeydown="o.textContent = `field ${event.key}`"><p id="o"></p><a href="https://nodejs.org/" target="_blank">Away</a>',
  '/long.html': `<title>Long</title><style>li:hover b { color: red } li button { visibility: hidden } li:hover button { visibility: visible }</style><ul>${Array.from({ length: 10000 }, (_, at) => `<li>Line ${at} <b>bold</b> <button>Press</button></li>`).join('')}</ul>`,
  '/plain.txt': 'Just words',
  '/parts.html': `<title>Parts</title><p>Start here</p><h1>Alpha</h1><button>First</button><h2>Beta</h2><p>${'word '.repeat(3000)}</p><h2>Gamma</h2><p>The needle and the thread</p><button>Sew the needle</button>`,
  '/hand.html': `<title>Hand</title><a download="list.txt" href="data:text/plain,hello">Linked</a><button onclick="const a = document.createElement('a'); a.href = window.URL.createObjectURL(new Blob(['made here'])); a.download = 'made.txt'; a.click(); window.URL.revokeObjectURL(a.href)">Made</button><a href="/bakery.zip">Attached</a><a href="/second.html">Onwards</a><a href="https://example.invalid/away">Elsewhere</a><a href="https://example.invalid/own" onclick="document.querySelector('p').textContent = 'handled here'; return false">Handled</a><p></p><input aria-label="Name">`,
  '/codes.html': `<title>Codes</title><a href="https://example.invalid/" target="_blank">New tab</a><button>${'n'.repeat(112)} s3cret-key-1234</button><input aria-label="Long" value="${'v'.repeat(1990)} s3cret-key-1234"><input type="file" aria-label="Choose"><select aria-label="Size"><option>Small</option></select><input type="number" aria-label="How many">`,
  '/bakery.zip': { body: 'zipzipzip', headers: { 'Content-Disposition': 'attachment; filename="bakery.zip"' } },
  '/count.html': async () => { await new Promise((go) => setTimeout(go, 400)); return `<title>Count</title><h1>Visit ${++slow}</h1><iframe srcdoc="<p>Inner words <button>Inner</button></p>"></iframe>`; },
  '/busy.html': '<title>Busy</title><h1>Busy</h1><script>setTimeout(() => { const end = Date.now() + 6000; while (Date.now() < end); }, 600)</script>',
};

// Each button asks for something that takes three seconds, in its own way, and says when it is there.
const slowly = (body, type = 'text/plain') => async () => { await new Promise((go) => setTimeout(go, 3000)); return body; };
Object.assign(PAGES, {
  '/slow.txt': slowly('words'),
  '/slow.png': slowly('<svg/>'),
  '/slow.js': slowly('1'),
  '/slow.css': slowly('b{}'),
  '/slow.html': slowly('<title>Slow</title><h1>Slow page</h1>'),
  '/later.txt': { later: 3000 },
  '/far.html': async () => { await new Promise((go) => setTimeout(go, 7000)); return '<title>Far</title><h1>Far away</h1>'; },
  '/asks.html': `<title>Asks</title><p id="o">nothing</p><script>
    const say = (text) => { document.querySelector('#o').textContent = text; };
    const add = (name, more) => { const el = Object.assign(document.createElement(name), more, { onload: () => say(name + ' there') }); document.body.append(el); };
    const does = {
      Fetch: () => fetch('/slow.txt').then((a) => a.text()).then(say),
      Body: () => fetch('/later.txt').then((a) => a.text()).then(say),
      Pieces: async () => { const reader = (await fetch('/later.txt')).body.getReader(); while (!(await reader.read()).done); say('pieces there'); },
      Loop: async () => { for await (const piece of (await fetch('/later.txt')).body.pipeThrough(new TextDecoderStream())) say(piece); },
      Request: () => { const x = new XMLHttpRequest(); x.onload = () => say(x.responseText); x.open('GET', '/slow.txt'); x.send(); },
      Picture: () => add('img', { src: '/slow.png' }),
      Script: () => add('script', { src: '/slow.js' }),
      Style: () => add('link', { rel: 'stylesheet', href: '/slow.css' }),
      Frame: () => add('iframe', { src: '/slow.html' }),
      Link: () => { location.href = '/far.html'; },
      Still: () => say(document.querySelector('#o').textContent),
      // None of these is on its way, so none of them may leave the page looking busy.
      Nothing: () => {
        document.querySelector('#o').innerHTML = '<script src="/slow.js"><' + '/script>';
        document.body.append(document.createElement('iframe'), Object.assign(document.createElement('img'), { loading: 'lazy', src: '/slow.png', style: 'position:absolute;top:9000px' }));
        document.body.append(Object.assign(document.createElement('script'), { type: 'text/plain', src: '/slow.js' }));
        fetch('http://localhost:1/').catch(() => {});
        const x = new XMLHttpRequest(); x.open('GET', '/slow.txt'); x.send(); x.open('GET', '/slow.txt');
      },
    };
    for (const name of Object.keys(does)) { const b = document.createElement('button'); b.textContent = name; b.onclick = does[name]; document.body.append(b); }
  </script>`,
});

let site; let browser;
before(async () => { site = await serve(PAGES); browser = await chromium.launch({ args: ['--site-per-process'] }); });
after(async () => { await browser.close(); site.close(); });

/** One check with a desktop of its own, so that several can run at once. */
const check = (name, fn) => test(name, async () => {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1200, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message));
  await page.goto(site.desk);
  await page.waitForFunction(() => window.os);
  const act = (action, input, from) => page.evaluate(([n, i, f]) => window.os.controls.do(n, i, f), [action, input, from]);
  /** Starts an app that serves this page, and waits for it the way an AI would. */
  const open = async (path, how) => {
    const started = await page.evaluate(([address, more]) => { const one = os.programs.start('hello'); os.programs.print(one.program, 'Listening\r\n'); const id = os.programs.serve(one.program, 4001, address, more); return { ...one, window: id }; }, [site.pages + path, how]);
    const waited = await act('wait', { program: started.program, for: 'page', seconds: path === '/plain.txt' ? 0.5 : 10 });
    assert.equal(waited.happened, path !== '/plain.txt', 'the page loaded');
    assert.equal(waited.window, started.window);
    return started;
  };
  try { await fn({ page, act, open }); } finally { await context.close(); }
});
const thing = (answer, name) => { const one = answer.things.find((each) => each.name === name); assert.ok(one, `${name} in ${JSON.stringify(answer.things)}`); return one; };

describe('in a browser', { concurrency: 4 }, () => {
check('harbour.do and harbour.actions are there, for a script', async ({ page, act, open }) => {
  const [status, count] = await page.evaluate(async () => [await harbour.do('status'), harbour.actions.length]);
  assert.equal(status.ok, true);
  assert.equal(count, 25);
});

check('a page: what is there, and using it', async ({ page, act, open }) => {
  const { window } = await open('/todo.html');
  const first = await act('look', { window });
  assert.equal(first.ok, true);
  assert.match(first.text, /^# Things to do$/m);
  assert.doesNotMatch(first.text + JSON.stringify(first.things), /can't see this|hunter22/);
  assert.match(first.text, /Not yet \(off\)/);
  assert.match(first.text, /Name \| Ann/);
  assert.deepEqual([thing(first, 'New one').kind, thing(first, 'Show all').kind, thing(first, 'Show all').value, thing(first, 'Size').value, thing(first, 'Key').value], ['field', 'box', false, 'Small', '••••']);
  thing(first, 'Hidden help');
  assert.equal(thing(first, 'Plain press').kind, 'button');
  assert.equal(first.things.some((one) => one.name === 'Not yet'), false);

  assert.equal((await act('use', { handle: thing(first, 'New one').handle, text: 'Buy milk' })).ok, true);
  assert.deepEqual(await act('press', { window, key: 'Enter' }), { ok: true });
  const second = await act('look', { window });
  assert.match(second.text, /^- Buy milk/m);
  assert.equal(thing(second, 'New one').handle, thing(first, 'New one').handle);
  const gone = thing(second, 'Delete');
  assert.doesNotMatch((await act('use', { handle: gone.handle })).text, /Buy milk/);
  const again = await act('use', { handle: gone.handle });
  assert.deepEqual([again.ok, again.code], [false, 'not_found']);
  assert.match(again.message, /“Delete” isn't there any more/);

  for (let twice = 0; twice < 2; twice++) await act('use', { handle: thing(first, 'Show all').handle, text: 'true' });
  await act('use', { handle: thing(first, 'Size').handle, text: 'medium' });
  await act('use', { handle: thing(first, 'Notes').handle, text: 'new notes' });
  const { text } = await act('use', { handle: thing(first, 'Plain press').handle });
  assert.match(text, /key Enter;left the field;all true;size m;/);
  assert.match(text, /down;div;/);
  assert.match(text, /new notes/);
  const wrong = await act('use', { handle: thing(first, 'Size').handle, text: 'Huge' });
  assert.match(wrong.message, /There are: Small, Medium/);
  assert.match((await act('use', { handle: thing(first, 'How many').handle, text: 'lots' })).message, /needs a number/);
  assert.match((await act('use', { handle: thing(first, 'Second page').handle })).text, /^## The second page$/m);
  assert.equal((await act('use', { handle: thing(first, 'Size').handle, text: 'Small' })).code, 'not_found');
  assert.equal((await act('use', { handle: 'zz.1' })).code, 'not_found');
});

check('a key goes where the page has put the keyboard, and a link to a new tab says why it can\'t', async ({ act, open }) => {
  const { window } = await open('/keys.html');
  const seen = await act('look', { window });
  await act('use', { handle: thing(seen, 'Go').handle });
  await act('press', { window, key: 'x' });
  assert.match((await act('look', { window })).text, /field x/);
  const answer = await act('use', { handle: thing(seen, 'Away').handle });
  assert.match(answer.message, /new browser tab.*https:\/\/nodejs\.org\//);
});

check('a page with ten thousand things is read quickly, and says that it was cut', async ({ act, open }) => {
  const { window } = await open('/long.html');
  const since = Date.now();
  const { text, things } = await act('look', { window });
  assert.ok(Date.now() - since < 3000, `${Date.now() - since} ms`);
  assert.equal(things.length, 200);
  const { parts } = await act('look', { window });
  assert.ok(parts.length >= 25, 'what is before any heading is cut into pieces');
  const last = await act('look', { window, part: parts.at(-1).part });
  assert.match(last.text, /It was cut here[\s\S]*5000 more things|5000 more things/);
});

check('somebody who is typing keeps the keyboard', async ({ page, act, open }) => {
  const { window } = await open('/todo.html');
  await page.click('#typing');
  const seen = await act('look', { window });
  await act('use', { handle: thing(seen, 'Plain press').handle });
  await act('use', { handle: thing(seen, 'Notes').handle, text: 'x' });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'typing');
  await page.keyboard.type('abc');
  assert.equal(await page.inputValue('#typing'), 'abc');
});

check('what a page tells the desktop', async ({ page, act, open }) => {
  const { window } = await open('/todo.html');
  const frame = page.locator('iframe');
  await frame.click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+k');
  const box = await frame.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await page.waitForFunction(() => os.desktop.news.length >= 5);
  const news = await page.evaluate(() => os.desktop.news);
  assert.deepEqual(news.map((one) => one.kind), ['loaded', 'clicked', 'pressed', 'find', 'zoom']);
  assert.ok(news.every((one) => one.window === window && one.title === 'Todo'));
  assert.deepEqual([news[4].x, news[4].y, news[4].delta], [30, 40, 100]);
  // A stranger can't speak for a page, and can't get an answer from one.
  await page.evaluate(() => postMessage({ harbour: 'clicked' }, '*'));
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => os.desktop.news.length), 5);
  // An address on localhost would be looked for on the real computer, so the desktop is told instead.
  await page.frames()[1].evaluate(() => { window.open('http://localhost:4567/there?a=1'); });
  await page.waitForFunction(() => os.desktop.news.length === 6);
  const last = await page.evaluate(() => os.desktop.news.at(-1));
  assert.deepEqual([last.kind, last.port, last.path], ['leads', 4567, '/there?a=1']);
});

check('a drawing, plain text, a page that comes late and one that is busy', async ({ page, act, open }) => {
  const drawing = await open('/drawing.html');
  assert.match((await act('look', { window: drawing.window })).text, /only a drawing, so nothing in it can be read/);
  const plain = await open('/plain.txt');
  await page.evaluate((id) => os.records.change('windows', id, { loaded: true, side: 'page' }), plain.window);
  assert.match((await act('look', { window: plain.window })).text, /isn't HTML/);
  assert.equal((await act('press', { window: plain.window, key: 'a' })).code, 'bad_input');
  const late = await open('/late.html');
  assert.match((await act('look', { window: late.window })).text, /^# Here now$/m);
  const busy = await open('/busy.html');
  await page.waitForTimeout(700);
  assert.match((await act('look', { window: busy.window })).text, /doesn't answer/);
});

check('look waits for a window that has only just opened', async ({ page, act, open }) => {
  const id = await page.evaluate(() => { os.desktop.drawers.files = (element) => setTimeout(() => { element.innerHTML = '<h2>Your files</h2>'; }, 800); return os.desktop.open({ screen: 'files' }); });
  assert.match((await act('look', { window: id })).text, /^## Your files$/m);
  const since = Date.now();
  const one = await page.evaluate(() => os.programs.start('terminal').window);
  assert.match((await act('look', { window: one })).text, /Nothing has been printed yet/);
  assert.ok(Date.now() - since > 4500 && Date.now() - since < 6500);
});

check('reload, errors, a frame inside, an extra page', async ({ page, act, open }) => {
  const { window, program } = await open('/count.html', { extra: true });
  assert.match((await act('look', { window })).text, /# Visit 1\nInner words +Inner/);
  assert.deepEqual(await act('reload', { window }), { ok: true });
  assert.match((await act('look', { window })).text, /# Visit 2/);
  await page.evaluate((id) => os.records.change('windows', id, { errors: Array.from({ length: 25 }, (_, at) => ({ message: `m${at}`, where: 'a.js:1', times: 1 })) }), window);
  const { errors } = await act('look', { window });
  assert.deepEqual([errors.length, errors[0]], [20, { message: 'm0', where: 'a.js:1', times: 1 }]);
  const main = await page.evaluate((id) => os.desktop.windowOf(id), program);
  assert.equal((await act('reload', { window: main })).code, 'bad_input');
  const ending = act('reload', { window });
  await page.waitForTimeout(50);
  await page.evaluate((id) => os.desktop.close(id), window);
  assert.equal((await ending).code, 'ended');
});

check('a screen: what is for the person alone stays that way', async ({ page, act, open }) => {
  const id = await page.evaluate(() => {
    os.did = [];
    os.controls.handle('stop', (input, from) => { os.did.push(['stop', from.by, from.name]); return { state: 'stopping' }; });
    os.controls.handle('change', async (input, from) => { await new Promise((go) => setTimeout(go, 500)); os.did.push(['change', from.by]); return { restart: [] }; });
    os.controls.handle('answer', (input, from) => { os.did.push(['answer', from.by, input.allow]); return {}; });
    const { program } = os.programs.start('hello');
    os.records.add('questions', { id: 'q', app: 'x', text: 'Install x?' });
    os.desktop.drawers.settings = (element) => {
      element.innerHTML = '<h1>Settings</h1><button id="stop">Stop Hello</button><button id="dark">Dark</button><form><div data-person><input aria-label="Key"><button>Keep</button></div><input aria-label="Outside"></form><p data-person="answer"><button id="yes">Allow</button></p>';
      element.querySelector('#stop').onclick = async () => { await null; os.controls.do('stop', { program }, { by: 'person' }); };
      element.querySelector('#dark').onclick = () => os.controls.do('change', { look: 'dark' }, { by: 'person' }).then(() => { element.querySelector('h1').textContent = 'Settings in the dark'; });
      element.querySelector('#yes').onclick = () => os.controls.do('answer', { question: 'q', allow: true }, { by: 'person' });
      element.querySelector('form').onsubmit = (event) => { event.preventDefault(); os.did.push(['kept']); };
    };
    return os.desktop.open({ screen: 'settings' });
  });
  const ai = { by: 'outside', name: 'Claude', mayAnswer: false };
  const seen = await act('look', { window: id }, ai);
  assert.equal(thing(seen, 'Key').for, 'person');
  assert.equal(thing(seen, 'Allow').for, 'person');
  assert.equal(thing(seen, 'Dark').for, undefined);
  for (const [name, text] of [['Key', 'x'], ['Keep'], ['Allow']]) {
    const answer = await act('use', { handle: thing(seen, name).handle, text }, ai);
    assert.equal(answer.code, 'not_allowed', name);
    assert.match(answer.message, /[Pp]erson/);
  }
  assert.equal((await act('use', { handle: thing(seen, 'Allow').handle })).code, 'not_allowed', 'a script');
  // Enter in a field beside it would press the button that is for the person.
  await act('use', { handle: thing(seen, 'Outside').handle, text: 'x' }, ai);
  assert.equal((await act('press', { window: id, key: 'Enter' }, ai)).code, 'not_allowed');
  assert.deepEqual(await page.evaluate(() => os.did), []);
  await act('use', { handle: thing(seen, 'Stop Hello').handle }, ai);
  assert.match((await act('use', { handle: thing(seen, 'Dark').handle }, ai)).text, /Settings in the dark/);
  await act('use', { handle: thing(seen, 'Allow').handle }, { ...ai, mayAnswer: true });
  await page.click('#dark');
  await page.waitForFunction(() => os.did.length === 4);
  assert.deepEqual(await page.evaluate(() => os.did), [['stop', 'outside', 'Claude'], ['change', 'outside'], ['answer', 'outside', true], ['change', 'person']]);
  const told = await page.evaluate(() => os.records.all('activity').map((one) => one.text));
  assert.ok(told.includes('Pressed Stop Hello in settings'), told.join('\n'));
  assert.ok(told.some((one) => /^Couldn't press Allow in settings: Only the person/.test(one)), told.join('\n'));
});

check('the whole desktop', async ({ page, act, open }) => {
  await open('/todo.html');
  await page.evaluate(() => { os.desktop.drawers.files = (element) => { element.innerHTML = '<h2>Your files</h2><button>New file</button>'; }; const id = os.desktop.open({ screen: 'files' }); os.programs.print(os.programs.start('terminal').program, 'home$ '); document.querySelector('#panel').innerHTML = '<p data-person="answer">Install x? <button>Allow</button></p>'; });
  const all = await act('look');
  assert.match(all.text, /^# Terminal \(window \w+, in front\)\nTerminal\n\nhome\$/);
  assert.match(all.text, /# files \(window[\s\S]*Your files[\s\S]*# Hello \(window[\s\S]*Things to do[\s\S]*# Around the windows[\s\S]*Install x\?/);
  assert.equal(all.things.filter((one) => one.name === 'New file').length, 1);
  assert.equal(thing(all, 'Allow').for, 'person');
  assert.ok(thing(all, 'New one') && thing(all, 'Open an app'));
  assert.doesNotMatch(all.text, /made by xterm/);
  const handles = all.things.map((one) => one.handle);
  assert.equal(new Set(handles).size, handles.length);
  const { text } = await act('use', { handle: thing(all, 'Close').handle });
  assert.equal(text !== undefined, true);
});

check('a minimised window can still be looked at', async ({ page, act, open }) => {
  const { window } = await open('/todo.html');
  await page.evaluate((id) => { os.records.change('windows', id, { size: 'minimised' }); os.desktop.element(id).style.display = 'none'; }, window);
  const seen = await act('look', { window });
  assert.match(seen.text, /# Things to do/);
  assert.doesNotMatch(seen.text, /can't see this/);
});

check('a long page comes in parts, and find looks through all of them', async ({ act, open }) => {
  const { window } = await open('/parts.html');
  const first = await act('look', { window });
  assert.match(first.text, /Start here/);
  assert.doesNotMatch(first.text, /Alpha|needle/);
  assert.deepEqual(first.parts.map((one) => [one.part, one.title]), [['1', 'Alpha'], ['2.1', 'Beta (1 of 2)'], ['2.2', 'Beta (2 of 2)'], ['3', 'Gamma']]);
  assert.equal(first.parts[0].things, 1);
  const alpha = await act('look', { window, part: '1' });
  assert.equal(alpha.text, '# Alpha\nFirst');
  assert.equal(thing(alpha, 'First').at, undefined);
  assert.equal((await act('look', { window, part: '2.1' })).text.length <= 8000, true);
  assert.equal((await act('look', { window, part: '9' })).code, 'not_found');
  const found = await act('find', { window, words: 'NEEDLE the' });
  assert.deepEqual(found.things.map((one) => one.name), ['Sew the needle']);
  assert.deepEqual(found.lines, ['The needle and the thread', 'Sew the needle']);
  assert.equal((await act('use', { handle: found.things[0].handle })).ok, true);
});

check('files that are handed out, and links that lead away', async ({ page, act, open }) => {
  const { window } = await open('/hand.html');
  await page.evaluate(() => { os.kept = []; os.controls.onPage((news) => { if (news.kind === 'download') os.kept.push([news.name, news.blob?.size ?? null, news.address ?? null]); }); });
  const seen = await act('look', { window });
  assert.equal(seen.handed_out, undefined);
  for (const [name, count] of [['Linked', 1], ['Made', 2], ['Attached', 3]]) {
    await act('use', { handle: thing(seen, name).handle });
    await page.waitForFunction((n) => os.kept.length === n, count);
  }
  assert.deepEqual(await page.evaluate(() => os.kept), [['list.txt', 5, null], ['made.txt', 9, null], ['bakery.zip', 9, null]]);
  const after = await act('look', { window });
  assert.deepEqual(after.handed_out, [{ name: 'list.txt', bytes: 5, path: null }, { name: 'made.txt', bytes: 9, path: null }, { name: 'bakery.zip', bytes: 9, path: null }]);
  assert.equal((await act('look', { window })).handed_out, undefined);
  assert.equal((await act('look', { window }, { by: 'outside', name: 'Claude' })).handed_out.length, 3);
  const away = await act('use', { handle: thing(seen, 'Elsewhere').handle });
  assert.match(away.message, /new browser tab.*example\.invalid\/away/);
  assert.match((await act('use', { handle: thing(seen, 'Handled').handle })).text, /handled here/);
  assert.equal(await page.frames()[1].evaluate(() => { const link = [...document.links].at(-2); link.addEventListener('click', (event) => setTimeout(() => event.preventDefault())); window.addEventListener('click', (event) => event.preventDefault(), { once: true }); link.click(); return link.target; }), '_blank');
  assert.match((await act('use', { handle: thing(seen, 'Onwards').handle })).text, /^## The second page$/m);
});

check('the person goes first, and only where they are', async ({ page, act, open }) => {
  const { window } = await open('/todo.html');
  const other = await page.evaluate(() => os.programs.start('terminal'));
  const seen = await act('look', { window });
  const frame = page.locator('iframe');
  await frame.click({ position: { x: 5, y: 5 } });
  const since = Date.now();
  const used = act('use', { handle: thing(seen, 'New one').handle, text: 'mine' }, { by: 'outside', name: 'Claude' });
  assert.equal((await act('press', { window: other.window, key: 'a' }, { by: 'outside', name: 'Claude' })).ok, true);
  assert.ok(Date.now() - since < 1000, 'another window isn\'t held up');
  assert.equal((await used).ok, true);
  assert.ok(Date.now() - since > 1900 && Date.now() - since < 5000, `${Date.now() - since} ms`);
});

check('Stop it ends what a script has under way, until the page is loaded again', async ({ page, act, open }) => {
  await page.evaluate(() => { const using = os.desktop.using.bind(os.desktop); os.desktop.using = (from, window) => { os.stop = from.stop; using(from, window); }; });
  const { program } = await page.evaluate(() => os.programs.start('terminal'));
  const waiting = act('wait', { program, for: 'ended' });
  await page.waitForTimeout(100);
  await page.evaluate(() => os.stop());
  assert.equal((await waiting).code, 'not_allowed');
  assert.equal((await act('status')).code, 'not_allowed');
  assert.equal((await act('status', {}, { by: 'outside', name: 'Claude' })).ok, true);
  assert.equal((await act('status', {}, { by: 'person' })).ok, true);
  await page.goto(await page.evaluate(() => location.href));
  await page.waitForFunction(() => window.os);
  assert.equal((await act('status')).ok, true);
});

check('the short account, and which AIs there are', async ({ page, act, open }) => {
  await open('/todo.html');
  const about = await act('about');
  assert.equal(about.ok, true, about.message);
  assert.ok(about.text.split('\n').length <= 10, about.text);
  assert.match(about.text, /My workspace.*this browser alone[\s\S]*`look`.*`run`/);
  assert.equal(about.for_you.includes('install') || about.for_you.includes('answer'), false);
  assert.equal((await act('list', { what: 'ais' })).code, 'not_ready');
  const ais = [{ name: 'Assistant', command: null, state: 'ready', good_for: ['desktop'] }];
  await page.evaluate((list) => os.runtime.files.kept.set('/home/me/.harbour-os/ais.json', JSON.stringify(list)), ais);
  assert.deepEqual(await act('list', { what: 'ais' }), { ok: true, items: ais });
});

check('a title that changes later is told', async ({ page, act, open }) => {
  const { window } = await open('/todo.html', { extra: true });
  const frame = page.frames()[1];
  // What had gone wrong is still told, also when a desktop takes the news for a new load and drops it.
  await page.evaluate((id) => { os.records.change('windows', id, { errors: [{ message: 'boom', where: 'a:1', times: 1 }] }); os.controls.onPage((news) => { if (news.retitled) os.records.change('windows', news.window, { errors: [] }); }); }, window);
  await frame.evaluate(() => { document.title = 'Todo (1)'; });
  await page.waitForFunction(() => os.desktop.news.at(-1).title === 'Todo (1)');
  assert.deepEqual(await page.evaluate(() => { const one = os.desktop.news.at(-1); return [one.kind, one.retitled, one.window]; }), ['loaded', true, window]);
  await frame.evaluate(() => { const title = document.createElement('title'); title.textContent = 'Another'; document.head.replaceWith(document.createElement('head')); document.head.append(title); });
  await page.waitForFunction(() => os.desktop.news.at(-1).title === 'Another');
  assert.deepEqual((await act('look', { window })).errors, [{ message: 'boom', where: 'a:1', times: 1 }]);
  await act('reload', { window });
  assert.deepEqual((await act('look', { window })).errors, []);
  await page.waitForTimeout(300);
  const count = await page.evaluate(() => os.desktop.news.length);
  await page.waitForTimeout(1100);
  assert.equal(await page.evaluate(() => os.desktop.news.length), count, 'only when it changes');
});

check('pressed is said as soon as the pointer goes down, once for one press', async ({ page, act, open }) => {
  await open('/todo.html');
  const pressed = () => page.evaluate(() => os.desktop.news.filter((one) => one.kind === 'pressed').length);
  // The page slides over its terminal a moment after it has loaded.
  await page.waitForTimeout(400);
  const box = await page.locator('iframe').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.waitForTimeout(100);
  assert.equal(await pressed(), 1, 'before it is let go');
  await page.mouse.up();
  await page.waitForTimeout(100);
  assert.equal(await pressed(), 1);
  await page.frames()[1].evaluate(() => document.querySelector('#div').click());
  await page.waitForTimeout(100);
  assert.equal(await pressed(), 2, 'a click without a pointer');
  await page.frames()[1].focus('.faint');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  assert.equal(await pressed(), 3, 'a key');
});

check('codes for what can\'t be filled in, and no half of a secret in a long name', async ({ page, act, open }) => {
  // It comes with the page, and isn't put in from here, which the browser would take for the person's own doing.
  const { window } = await open('/codes.html');
  const seen = await act('look', { window });
  assert.doesNotMatch(JSON.stringify(seen), /s3c(?!r•)/);
  const code = async (name, text) => (await act('use', { handle: thing(seen, name).handle, text })).code;
  assert.equal(await code('New tab'), 'not_allowed');
  assert.equal(await code('Choose'), 'not_allowed');
  assert.equal(await code('Size', 'Huge'), 'bad_input');
  assert.equal(await code('How many', 'lots'), 'bad_input');
});

for (const [name, there] of [['Fetch', /words/], ['Body', /first last/], ['Pieces', /pieces there/], ['Loop', /last/], ['Request', /words/], ['Picture', /nothing|img there/], ['Script', /script there/], ['Style', /link there/], ['Frame', /iframe there/], ['Link', /# Far away/]]) {
  check(`use says that the page is busy while it is loading: ${name}`, async ({ act, open }) => {
    const { window } = await open('/asks.html');
    const answer = await act('use', { handle: thing(await act('look', { window }), name).handle });
    assert.deepEqual([answer.ok, answer.busy], [true, true], JSON.stringify(answer));
    await new Promise((go) => setTimeout(go, name === 'Link' ? 7500 : 3500));
    assert.match((await act('look', { window })).text, there);
    if (name === 'Link') return;
    // Once it is all there, nothing is left over.
    assert.equal((await act('use', { handle: thing(await act('look', { window }), 'Still').handle })).busy, false);
  });
}

check('use says that the page is not busy when nothing is on its way', async ({ act, open }) => {
  const { window } = await open('/asks.html');
  const answer = await act('use', { handle: thing(await act('look', { window }), 'Nothing').handle });
  assert.deepEqual([answer.ok, answer.busy], [true, false], JSON.stringify(answer));
});

check('use of a button of the desktop says busy while a page that it set loading isn\'t there', async ({ page, act, open }) => {
  const { window } = await open('/todo.html');
  await page.evaluate((id) => {
    const panel = document.querySelector('#panel');
    panel.innerHTML = '<button>Still</button><button>Elsewhere</button>';
    panel.lastChild.onclick = () => { const frame = os.desktop.frame(id); os.records.change('windows', id, { loaded: false }); frame.src = frame.src.replace('todo.html', 'far.html'); };
  }, window);
  const seen = await act('look');
  assert.equal((await act('use', { handle: thing(seen, 'Still').handle })).busy, false);
  assert.equal((await act('use', { handle: thing(seen, 'Elsewhere').handle })).busy, true);
});

// What a page loads by other ways than its own `fetch`, and what it keeps open on purpose.
const hang = () => new Promise(() => {});
Object.assign(PAGES, {
  '/hang.txt': hang,
  '/hang.png': hang,
  '/drip.txt': { drip: 7000 },
  '/work.js': 'onmessage = async () => { postMessage((await (await fetch("/slow.txt")).text())); };',
  '/inner.html': `<title>Inner</title><button onclick="fetch('/slow.txt').then((a) => a.text()).then((t) => { this.textContent = t; })">Inside</button>`,
  '/stuck.html': '<title>Stuck</title><h1>Stuck</h1><button>Still</button><img src="/hang.png">',
  '/blank.html': '<title>Blank</title><script defer src="/hang.txt"></script><p></p>',
  '/more.html': `<title>More</title><p id="o">nothing</p><script>
    const say = (text) => { document.querySelector('#o').textContent = text; };
    const does = {
      Socket: () => new WebSocket(location.origin.replace('http', 'ws') + '/socket'),
      Worker: () => { const w = new Worker('/work.js'); w.onmessage = (e) => say(e.data); w.postMessage(1); },
      Kept: () => fetch('/hang.txt'),
      Asked: () => { const x = new XMLHttpRequest(); x.open('GET', '/hang.txt'); x.send(); },
      Drip: async () => { const reader = (await fetch('/drip.txt')).body.getReader(); while (!(await reader.read()).done); say('dripped'); },
      Whole: async () => say((await (await fetch('/drip.txt')).text()).slice(-4)),
      Copied: async () => say((await new Response((await fetch('/later.txt')).body).text())),
      Unseen: () => { const picture = new Image(); picture.onload = () => say('picture there'); picture.src = '/slow.png'; },
      Still: () => say(document.querySelector('#o').textContent),
    };
    for (const name of Object.keys(does)) { const b = document.createElement('button'); b.textContent = name; b.onclick = does[name]; document.body.append(b); }
  </script>`,
});

const press = async (act, window, name) => act('use', { handle: thing(await act('look', { window }), name).handle });
const later = (ms) => new Promise((go) => setTimeout(go, ms));

// Then: whether it still is busy four seconds later.
for (const [name, then] of [['Socket', false], ['Worker', false], ['Kept', false], ['Asked', false], ['Drip', true], ['Whole', true], ['Copied', false], ['Unseen', false]]) {
  check(`busy through other ways, and for how long: ${name}`, async ({ act, open }) => {
    const { window } = await open('/more.html');
    const answer = await press(act, window, name);
    assert.deepEqual([answer.ok, answer.busy], [true, true], JSON.stringify(answer));
    await later(4000);
    assert.equal((await press(act, window, 'Still')).busy, then);
  });
}

check('use in a frame says busy, and so does a frame that is being turned to another page', async ({ page, act, open }) => {
  PAGES['/outer.html'] = '<title>Outer</title><iframe src="/inner.html"></iframe><button>Still</button>';
  const { window } = await open('/outer.html');
  await later(500);
  assert.equal((await press(act, window, 'Inside')).busy, true);
  await later(3500);
  assert.equal((await press(act, window, 'Still')).busy, false);
  await page.frames().find((one) => one.url().endsWith('/inner.html')).evaluate(() => { location.href = '/far.html'; });
  await later(300);
  assert.equal((await press(act, window, 'Still')).busy, true);
});

check('a frame that asks for something makes its page busy', async ({ page, act, open }) => {
  PAGES['/framed.html'] = `<title>Framed</title><iframe src="${site.pages.replace('127.0.0.1', 'localhost')}/inner.html"></iframe><button>Still</button>`;
  const { window } = await open('/framed.html');
  await later(500);
  await page.refresh?.();
  const inner = page.frames().find((one) => one.url().endsWith('/inner.html'));
  assert.equal((await press(act, window, 'Still')).busy, false);
  await inner.evaluate(() => document.querySelector('button').click());
  await later(400);
  assert.equal((await press(act, window, 'Still')).busy, true);
  await later(3500);
  assert.equal((await press(act, window, 'Still')).busy, false);
});

check('something that never arrives doesn\'t keep a page busy', async ({ act, open }) => {
  for (const path of ['/stuck.html', '/blank.html']) {
    const { window } = await open(path);
    await later(3500);
    assert.doesNotMatch((await act('look', { window })).text, /hasn't loaded/);
    if (path === '/stuck.html') assert.equal((await press(act, window, 'Still')).busy, false);
  }
});
});
