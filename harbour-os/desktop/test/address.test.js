// The address that a page was opened with. Page: desktop/windows.md, "Pages in windows". No browser: a frame only keeps what it is given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPages } from '../pages.js';

const element = () => ({ style: {}, dataset: {}, classList: { add() {} }, setAttribute() {}, addEventListener() {}, append() {}, remove() {} });
globalThis.document = { createElement: element, createTextNode: element };

function desk() {
  const programs = new Map(), windows = new Map(), map = new Map();
  const records = { get: (kind, id) => (kind === 'apps' ? { serves: true } : kind === 'programs' ? programs.get(id) : windows.get(id)), change: (kind, id, fields) => Object.assign(records.get(kind, id), fields), all: () => [...programs.values()], log() {} };
  const main = (program) => [...map.values()].find((win) => win.program === program);
  const d = {
    os: { records, programs: { isSignIn: () => false }, permissions: { hide: (text) => text } }, look: { now: () => 'light' }, still: () => true, stays: new Set(),
    windows: { map, main, shut() {} }, bringUp() {}, cameBack() {}, titles() {}, goTo() {}, compact: false,
  };
  const pages = createPages(d);
  const add = (id) => {
    programs.set(id, { id, app: 'canon', state: 'running', pages: [] });
    windows.set(`w-${id}`, { id: `w-${id}`, errors: [] });
    map.set(`w-${id}`, { id: `w-${id}`, program: id, paper: element(), page: null, draw() {} });
    const win = map.get(`w-${id}`);
    const set = (...ports) => { programs.get(id).pages = ports.map((port) => ({ port, address: `http://p${port}.test/` })); pages.follow(programs.get(id)); };
    return { win, set, src: () => win.page?.frame.src, end() { programs.get(id).state = 'stopped'; set(); programs.get(id).state = 'running'; } };
  };
  return { pages, add };
}

test('the path and the # stay with their port while the program runs', () => {
  const { pages, add } = desk();
  const one = add('a');
  pages.asked('http://localhost:3000/in?x=1#token=s'); // before anything is served there
  one.set(3000);
  assert.equal(one.src(), 'http://p3000.test/in?x=1#token=s');
  one.set(); one.set(3000);
  assert.equal(one.src(), 'http://p3000.test/in?x=1#token=s');
  one.end(); one.set(3000);
  assert.equal(one.src(), 'http://p3000.test/');
});

test('a page that takes another one’s place never gets its path or #', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 });
  const { pages, add } = desk();
  const one = add('a');
  one.set(3000);
  pages.go(3000, new URL('http://localhost:3000/#key=1'), false);
  pages.heard({ window: 'w-a', kind: 'pressed' });
  one.set(3000, 3001); // the press led here
  t.mock.timers.tick(2000); // and the page stayed where it was
  assert.equal(one.win.page.port, 3001);
  assert.equal(one.src(), 'http://p3001.test/');
  pages.heard({ window: 'w-a', kind: 'leads', port: 3000, path: '/' });
  assert.equal(one.src(), 'http://p3000.test/#key=1'); // and the first one still has its own
});
