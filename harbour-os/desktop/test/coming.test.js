// A page that is on its way goes first. Page: desktop/windows.md, "Pages in windows". No browser: a frame only keeps what
// it is given, and a test says what arrives in it and what it says. Time is played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPages } from '../pages.js';

const element = () => {
  const heard = {};
  return { style: {}, dataset: {}, classList: { add() {} }, setAttribute() {}, addEventListener(kind, fn) { heard[kind] = fn; }, append() {}, remove() {}, arrive() { heard.load?.(); } };
};
globalThis.document = { createElement: element, createTextNode: element };

/** One window with the page on port 3000, loaded and just pressed. */
function desk(t, { app = 'canon' } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 });
  const programs = new Map(), windows = new Map(), map = new Map(), shut = [];
  const records = { get: (kind, id) => (kind === 'apps' ? { serves: true } : kind === 'programs' ? programs.get(id) : windows.get(id)), change: (kind, id, fields) => Object.assign(records.get(kind, id), fields), all: () => [...programs.values()], log() {} };
  let extras = 0;
  const d = {
    os: { records, programs: { isSignIn: () => false }, permissions: { hide: (text) => text } }, look: { now: () => 'light' }, still: () => true, stays: new Set(),
    windows: { map, main: (program) => [...map.values()].find((win) => win.program === program && !win.extra), shut: (id) => { shut.push(id); map.delete(id); } },
    bringUp() {}, cameBack() {}, titles() {}, goTo() {}, offerKeep() {}, openExtra: () => `extra${++extras}`, compact: false,
  };
  const pages = createPages(d);
  programs.set('a', { id: 'a', app, state: 'running', pages: [] });
  windows.set('w', { id: 'w', errors: [] });
  const win = { id: 'w', program: 'a', paper: element(), page: null, draw() {} };
  map.set('w', win);
  const set = (...ports) => { programs.get('a').pages = ports.map((port) => ({ port, address: `http://p${port}.test/` })); pages.follow(programs.get('a')); };
  const says = (port, more) => pages.heard({ window: 'w', kind: 'loaded', title: 'T', address: `http://p${port}.test`, ...more });
  set(3000);
  // A terminal's page is in a window of its own, which the desktop makes. Here it is this one.
  if (app === 'terminal') { t.mock.timers.tick(500); win.extra = true; windows.get('w').shows = { program: 'a', port: 3000 }; pages.show(win, 3000); }
  const frame = win.page.frame;
  frame.arrive(); says(3000);
  t.mock.timers.tick(20000);
  const press = () => pages.heard({ window: 'w', kind: 'pressed' });
  press();
  return { pages, win, frame, set, says, press, shut, extras: () => extras, tick: (ms) => t.mock.timers.tick(ms), src: () => win.page?.frame.src };
}
const OLD = 'http://p3000.test/', NEW = 'http://p3001.test/', SECRET = 'http://p3001.test/#secret';

test('a page that stays gets the new port after 2 seconds', (t) => {
  const one = desk(t);
  one.set(3000, 3001);
  one.tick(1999);
  assert.equal(one.src(), OLD);
  one.tick(1);
  assert.equal(one.src(), NEW);
  assert.equal(one.win.page.port, 3001);
});

test('a terminal’s port is waited for 2 seconds too, from when it opened', (t) => {
  const one = desk(t, { app: 'terminal' });
  one.set(3000, 3001);
  one.tick(500);
  one.tick(1499);
  assert.equal(one.src(), OLD);
  one.tick(1);
  assert.equal(one.src(), NEW);
});

test('a page that goes and says so is left alone', (t) => {
  const one = desk(t);
  one.set(3000, 3001);
  one.tick(700);
  one.frame.src = SECRET; // the page goes by itself
  one.says(3001);
  one.frame.arrive();
  one.tick(10000);
  assert.equal(one.src(), SECRET);
  assert.equal(one.win.page.port, 3001);
});

test('a page without our script that goes is left alone, also when it arrives just before the 2 seconds end', (t) => {
  const one = desk(t);
  one.set(3000, 3001);
  one.tick(1900);
  one.frame.src = SECRET;
  one.frame.arrive();
  one.tick(10000);
  assert.equal(one.src(), SECRET);
  assert.equal(one.win.page.port, 3001);
});

test('a page that loads itself again on its own port has stayed, whichever is heard first', (t) => {
  for (const first of ['arrive', 'says']) {
    const one = desk(t);
    one.set(3000, 3001);
    if (first === 'arrive') { one.frame.arrive(); one.says(3000); } else { one.says(3000); one.frame.arrive(); }
    one.tick(2000);
    assert.equal(one.src(), NEW, first);
    t.mock.timers.reset();
  }
});

test('a page that loaded itself again just as the port opened, or changed its title, has stayed', (t) => {
  const one = desk(t);
  one.says(3000); // at home, so it is no sign of having gone
  one.says(3000, { retitled: true });
  one.set(3000, 3001);
  one.tick(2000);
  assert.equal(one.src(), NEW);
});

test('the old port may close while the page is on its way', (t) => {
  for (const app of ['canon', 'terminal']) { // a terminal's port is looked at half a second later
    const one = desk(t, { app });
    one.set(3000, 3001);
    one.set(3001);
    assert.equal(one.win.page?.frame, one.frame, app);
    one.tick(600);
    one.frame.src = SECRET;
    one.says(3001);
    one.tick(10000);
    assert.equal(one.src(), SECRET, app);
    assert.equal(one.win.page.port, 3001, app);
    t.mock.timers.reset();
  }
});

test('the old port has closed and the page stays: the new one is opened all the same', (t) => {
  const one = desk(t);
  one.set(3000, 3001);
  one.set(3001);
  one.tick(2000);
  assert.equal(one.src(), NEW);
});

test('the new port closes while it is waited for', (t) => {
  const one = desk(t);
  one.set(3000, 3001);
  one.set(3000);
  one.tick(5000);
  assert.equal(one.src(), OLD);
  one.press();
  one.set(3000, 3001);
  one.set(3001);
  one.set(); // and then the old one too
  assert.equal(one.win.page, null);
});

test('a port that is waited for gets no second window when it is asked for', (t) => {
  const one = desk(t);
  one.set(3000, 3001);
  assert.equal(one.pages.go(3001, null, false), 'w');
  one.pages.openLink('http://localhost:3001/');
  assert.equal(one.extras(), 0);
  assert.equal(one.src(), OLD);
  one.tick(2000);
  assert.equal(one.src(), NEW);
});
