// Activity's upper half: what is running now. Page: desktop/activity.md.
import { h, setText, numbered } from './dom.js';
import { inWords } from './apps.js';
import { lastLines } from './notices.js';
import { againWords } from './dom.js';

const ALIVE = new Set(['waiting', 'starting', 'running', 'stopping']);
const STANDS = { waiting: 'Waiting for you', starting: 'Starting', running: 'Running', stopping: 'Stopping' };
const EVERY = 2000;
/** From this share of what a tab can have, the memory has nearly reached it. */
const NEARLY = 0.9;

const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const since = (at) => {
  if (!at) return '';
  const date = new Date(at), time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? `since ${time}` : `since ${date.toLocaleDateString([], { day: 'numeric', month: 'long' })}, ${time}`;
};

/** Draws into `element` and gives what ends it. */
export function drawRunning(d, element) {
  const { os } = d;
  const alive = () => os.records.all('programs').filter((one) => ALIVE.has(one.state));
  let figures = null; // what was last heard: { memory, most, programs }

  const figure = (name) => {
    const value = h('b'), box = h('div.desktop-figure-box', { hidden: true }, h('small.muted', {}, name), value);
    return { box, show(text) { box.hidden = text === null; if (text !== null) setText(value, text); } };
  };
  const size = figure('Workspace'), memory = figure('Memory in use'), ports = figure('Open ports');
  const full = h('p.warning.desktop-full', { hidden: true, role: 'status' });
  const stopAll = h('button', { onclick: () => askAll(stopAll, 'Stop') }, 'Stop all');
  const startAll = h('button', { onclick: () => askAll(startAll, 'Start') }, 'Start all again');
  const list = h('ul.desktop-running-list');
  const none = h('p.muted.desktop-nothing', {}, 'Nothing is running.');
  // Those that have crashed and whose window is still there, each with its last lines and its button.
  const crashed = h('ul.desktop-running-list');
  const fallen = h('div.desktop-crashed', { hidden: true }, h('h2', {}, 'Crashed'), crashed);
  const fallenRows = new Map();
  function drawCrashed() {
    const programs = os.records.all('programs').filter((one) => one.state === 'crashed' && d.windows.main(one.id));
    for (const [id, row] of fallenRows) if (!programs.some((one) => one.id === id)) { row.item.remove(); fallenRows.delete(id); }
    const names = numbered(programs.map((one) => d.nameOf(one.id)));
    programs.forEach((record, index) => {
      let row = fallenRows.get(record.id);
      if (!row) {
        const icon = h('span.desktop-running-icon', {}, d.icons.icon(record.app)), name = h('b'), about = h('small.muted'), lines = h('pre');
        const go = h('button', { onclick: () => { const win = d.windows.main(record.id); if (win) d.goTo(win.id); } }, 'Go to it');
        const start = h('button', { onclick: () => d.startAgain(record.id, row.called) });
        const item = h('li', { data: { program: record.id } }, icon, h('div.desktop-running-text', {}, name, about, lines), h('div.desktop-row', {}, go, start));
        row = { item, name, about, lines, go, start, called: '' };
        fallenRows.set(record.id, row);
      }
      row.called = names[index];
      setText(row.name, d.nameOf(record.id));
      setText(row.about, `Crashed${record.exit ? ` (code ${record.exit})` : ''}${record.why ? `. ${os.permissions.hide(record.why)}` : ''}`);
      const last = os.permissions.hide(lastLines(os, record.id));
      setText(row.lines, last);
      row.lines.hidden = !last;
      setText(row.start, againWords(record));
      row.go.setAttribute('aria-label', `Go to it: ${row.called}`);
      row.start.setAttribute('aria-label', `${againWords(record)}: ${row.called}`);
      if (crashed.children[index] !== row.item) crashed.insertBefore(row.item, crashed.children[index] ?? null);
    });
    fallen.hidden = !programs.length;
  }
  element.append(h('section.desktop-running', { 'aria-label': 'What is running now' },
    h('div.desktop-figures', {}, size.box, memory.box, ports.box), full,
    h('div.desktop-row', {}, stopAll, startAll), list, none, fallen));

  /** One that another program opened is started again by that one, and not from here. */
  const again = () => alive().filter((one) => !one.opened);
  function askAll(button, what) {
    const programs = what === 'Stop' ? alive() : again();
    if (!programs.length) return;
    const box = button.getBoundingClientRect();
    const left = what === 'Start' ? alive().length - programs.length : 0;
    let panel;
    const go = async () => {
      panel.close();
      const here = element.closest('[data-window]')?.dataset.window;
      const answers = await Promise.all(programs.filter(({ id }) => os.records.get('programs', id)).map(({ id }) => d.act(what === 'Stop' ? 'stop' : 'start_again', { program: id })));
      const done = answers.filter((answer) => answer.ok).length;
      if (done) d.said(`${what === 'Stop' ? 'Stopping' : 'Started again:'} ${many(done, 'program')}`);
      // Each that starts again brings its window up, and whoever asked for all of them is still looking here.
      if (what === 'Start' && here && os.records.get('windows', here)) d.goTo(here);
    };
    panel = d.popups.popup(h('div.desktop-panel', { role: 'dialog', 'aria-label': what === 'Stop' ? 'Stop all?' : 'Start all again?' },
      h('p', {}, what === 'Stop' ? `Stop ${many(programs.length, 'program')}?` : `Stop and start ${many(programs.length, 'program')} again?`),
      left ? h('p.muted', {}, `${many(left, 'program that another one opened is', 'programs that others opened are')} left alone.`) : null,
      h('div.desktop-row', {}, h('button.primary', { onclick: go }, what === 'Stop' ? 'Stop them' : 'Start them again'), h('button', { autofocus: true, onclick: () => panel.close() }, 'Leave them'))),
    { at: { x: box.left, y: box.bottom + 4, below: true } });
  }

  const rows = new Map(); // program id to its row
  function rowOf(id) {
    let row = rows.get(id);
    if (row) return row;
    const icon = h('span.desktop-running-icon'), name = h('b'), about = h('small.muted'), processes = h('ul.desktop-processes');
    const count = h('small.muted'), summary = h('summary', {}, count);
    const open = h('details', {}, summary, processes);
    const go = h('button', { onclick: () => { const win = d.windows.main(id); if (win) d.goTo(win.id); } }, 'Go to it');
    const start = h('button', { onclick: () => d.startAgain(id, row.called) }, 'Start again');
    const stop = h('button', { onclick: () => d.act('stop', { program: id }, { said: `Stopping ${row.called}` }) }, 'Stop');
    const item = h('li', { data: { program: id } }, icon, h('div.desktop-running-text', {}, name, about, open), h('div.desktop-row', {}, go, start, stop));
    row = { item, icon, name, about, open, count, summary, processes, go, start, stop, called: '', picture: null, drawn: '' };
    rows.set(id, row);
    return row;
  }

  function draw() {
    const programs = alive();
    for (const [id, row] of rows) if (!programs.some((one) => one.id === id)) { row.item.remove(); rows.delete(id); }
    const names = numbered(programs.map((one) => d.nameOf(one.id))); // two shells are told apart
    programs.forEach((record, index) => {
      const row = rowOf(record.id);
      row.called = names[index];
      row.go.setAttribute('aria-label', `Go to it: ${row.called}`);
      row.start.setAttribute('aria-label', `Start again: ${row.called}`);
      row.stop.setAttribute('aria-label', `Stop: ${row.called}`);
      const app = os.records.get('apps', record.app);
      const picture = `${record.app} ${app?.icon} ${app?.version}`;
      if (row.picture !== picture) { row.picture = picture; row.icon.replaceChildren(d.icons.icon(record.app)); }
      setText(row.name, d.nameOf(record.id));
      const serves = (record.pages ?? []).map((page) => page.port);
      setText(row.about, [`${STANDS[record.state]} ${since(record.since)}`.trim(), serves.length ? `${serves.length === 1 ? 'port' : 'ports'} ${serves.join(', ')}` : ''].filter(Boolean).join(' · '));
      // Which process is under which program is for Programs to say. Without that, nothing is said about them.
      const under = figures?.programs?.some((one) => one.program !== undefined) ? figures.programs.filter((one) => one.program === record.id) : null;
      row.open.hidden = !under;
      if (under) {
        setText(row.count, many(under.length, 'process', 'processes'));
        row.summary.setAttribute('aria-label', `${row.count.textContent}: ${row.called}`);
        const key = JSON.stringify(under.map((one) => [one.pid, one.command]));
        if (row.drawn !== key) {
          row.drawn = key;
          row.processes.replaceChildren(...under.map((one) => h('li', {}, h('span.muted', {}, String(one.pid)), h('code', {}, os.permissions.hide(String(one.command ?? ''))))));
        }
      }
      row.go.disabled = !d.windows.main(record.id);
      row.stop.disabled = record.state === 'stopping';
      if (list.children[index] !== row.item) list.insertBefore(row.item, list.children[index] ?? null);
    });
    none.hidden = programs.length > 0;
    drawCrashed();
    stopAll.disabled = !programs.length;
    startAll.disabled = !again().length;

    let bytes = null;
    try { bytes = os.files.state()?.bytes ?? null; } catch { /* it isn't known */ }
    size.show(Number.isFinite(bytes) ? inWords(bytes) : null);
    ports.show(String(new Set(os.records.all('programs').flatMap((one) => (ALIVE.has(one.state) || one.pages?.length ? (one.pages ?? []).map((page) => page.port) : []))).size));
    const used = figures?.memory, most = figures?.most;
    const nearly = Number.isFinite(used) && Number.isFinite(most) && most > 0 && used >= NEARLY * most;
    memory.show(Number.isFinite(used) ? inWords(used) : null);
    memory.box.classList.toggle('warning', nearly);
    const last = programs.reduce((best, one) => (!best || d.cameAt(one.id) > d.cameAt(best.id) ? one : best), null);
    full.hidden = !nearly;
    if (nearly) setText(full, `The memory has nearly reached what a tab can have.${last ? ` The program that came last is ${d.nameOf(last.id)}.` : ''}`);
  }

  let asking = false;
  async function look() {
    if (!asking) {
      asking = true;
      try {
        const source = os.programs.figures ? os.programs : os.runtime.figures ? os.runtime : null;
        figures = source ? await source.figures() : null;
      } catch { figures = null; }
      asking = false;
    }
    if (!ended) draw();
  }

  // While its window is there and not minimised, also when others lie over it. A tab that is hidden has nothing to bring up to date.
  let timer = 0, ended = false;
  const there = () => {
    const id = element.closest('[data-window]')?.dataset.window;
    const record = id && os.records.get('windows', id);
    return Boolean(record) && record.size !== 'minimised';
  };
  const run = () => {
    const see = there() && !document.hidden;
    if (see && !timer) { look(); timer = setInterval(look, EVERY); } else if (!see && timer) { clearInterval(timer); timer = 0; }
  };
  document.addEventListener('visibilitychange', run);
  let waiting = false;
  const end = os.records.on(({ kind }) => {
    if (kind !== 'programs' && kind !== 'windows') return;
    if (kind === 'windows') run();
    if (waiting || !there()) return;
    waiting = true;
    setTimeout(() => { waiting = false; if (!ended) draw(); }, 100);
  });
  queueMicrotask(() => { if (!ended) run(); }); // the window may still be on its way onto the screen
  draw();
  return () => { ended = true; clearInterval(timer); document.removeEventListener('visibilitychange', run); end(); };
}
