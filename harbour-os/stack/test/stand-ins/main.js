// Stand-in for Starting: every part is made, begins, and then the desktop starts, in the order of parts.md. Like the
// finished one, it opens Welcome on a first visit and closes it when another window opens.
import * as records from './records.js';
import * as desktop from './desktop.js';
import * as controls from './controls.js';
import * as files from './files.js';
import * as stack from '../../index.js';

const asked = new URLSearchParams(location.search);
const card = (title) => {
  const made = Object.assign(document.createElement('div'), { className: 'starting-card', textContent: title });
  document.body.append(made);
};
const line = () => document.querySelector('.starting-line');

function starting() {
  let ready = false;
  const listeners = new Set();
  const state = () => ({ version: 'stand-in', stage: ready ? 'Ready' : 'Getting ready', ready });
  return {
    state,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    set(value) {
      ready = value;
      line().hidden = value;
      line().querySelector('span').textContent = state().stage;
      listeners.forEach((fn) => fn(state()));
    },
  };
}

async function main() {
  await new Promise((done) => setTimeout(done, Number(asked.get('parts') ?? 0)));
  if (asked.has('cannot')) { line().remove(); return card('This browser can’t run Harbour OS'); }
  const os = (window.standIn = {});
  Object.assign(os, { records: records.create(os), desktop: desktop.create(os), controls: controls.create(os), files: files.create(os), starting: starting() });
  os.stack = stack.create(os);
  os.desktop.screen('welcome', { title: 'Welcome', about: 'Where to begin', icon: '<svg></svg>', draw: (into) => { into.textContent = 'Welcome to Harbour OS'; return () => {}; } });
  os.desktop.begin();
  os.stack.begin();
  os.starting.set(false);
  await new Promise((done) => setTimeout(done, Number(asked.get('slow') ?? 800)));
  if (asked.has('blocked')) { os.files.block('elsewhere'); line().hidden = true; return card('Harbour OS is open in another tab'); }
  const first = !localStorage.getItem('stand-in-windows');
  os.records.load();
  const before = new Set(os.records.all('windows').map((one) => one.id));
  os.starting.set(true);
  if (first) os.desktop.open({ screen: 'welcome' });
  os.records.on(({ id, record }) => {
    if (!record || before.has(id)) return;
    before.add(id);
    if (record.shows.screen === 'welcome') return;
    queueMicrotask(() => os.records.all('windows').filter((one) => one.shows.screen === 'welcome').forEach((one) => os.desktop.close(one.id)));
  });
  for (const one of os.records.all('windows')) before.add(one.id);
}
main();
