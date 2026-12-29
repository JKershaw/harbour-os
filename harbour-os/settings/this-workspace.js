// Built from canon/harbour-os/settings.md, "This workspace", and files/copies.md: its size and whether it is saved,
// Download, Bring back and Erase everything.

import { el, painter, focus } from './dom.js';
import { size, sizes, savedness, contents, progress, inCopy, copyOf, listed, count, KINDS } from './words.js';

export function thisWorkspaceSection({ os, shared, onEnd, why }) {
  const { files } = os;
  const room = el('p', { class: 'settings-room' });
  const whole = el('p', { class: 'settings-whole' });
  const kept = el('p', { class: 'muted' });
  const below = el('div', { class: 'settings-below' });
  const status = el('div', { class: 'settings-status', 'aria-live': 'polite' });
  const picker = el('input', { type: 'file', accept: '.zip,application/zip', hidden: true, 'data-person': true, 'aria-label': 'A workspace file to bring back' });
  const download = el('button', { type: 'button', 'data-person': true, onclick: () => askDownload() }, 'Download');
  const bring = el('button', { type: 'button', 'data-person': true, onclick: () => { show(null); picker.value = ''; picker.click(); } }, 'Bring back…');
  const erase = el('button', { type: 'button', class: 'settings-danger', 'data-person': true, onclick: () => askErase() }, 'Erase everything…');
  const paintStatus = painter(status);
  let ended = false;
  let turn = 0;
  let timer;

  const nameOfApp = (id) => os.records.get('apps', id)?.name ?? id;
  const here = async () => (await files.workspaces.list()).find((one) => one.open === 'here') ?? { ...files.workspace };

  let name = files.workspace.name;

  /** What Files says, at once: a wait could be put off for as long as a program goes on writing. */
  function tell() {
    const state = files.state();
    room.textContent = sizes(name, state);
    whole.textContent = savedness(state);
    whole.classList.toggle('settings-bad', state.saved === 'not saved');
  }

  async function refresh() {
    const mine = ++turn;
    try {
      const [one, persisted] = await Promise.all([here(), Promise.resolve(files.persisted()).catch(() => null)]);
      if (ended || mine !== turn) return;
      name = one.name;
      tell();
      kept.textContent = persisted
        ? 'The browser has agreed to keep your files. Clearing its data still deletes them.'
        : 'The browser has not agreed to keep your files, so it may delete them when the disk is nearly full.';
    } catch (error) {
      kept.textContent = why(error);
    }
  }

  /** How far a download or a bringing back is, or why it failed. */
  function showJob() {
    const job = shared.job;
    download.disabled = bring.disabled = erase.disabled = Boolean(job && !job.done);
    paintStatus([job], () => job && [
      el('p', { class: job.why ? 'settings-bad' : null }, job.why ?? job.text),
      !job.done ? el('progress', { max: '1', value: job.part === null ? undefined : String(job.part), 'aria-label': job.text }) : null,
    ]);
  }

  async function run(kind, first, work, finished) {
    if (shared.job && !shared.job.done) return;
    const job = (values) => {
      shared.job = { kind, text: first, part: null, done: false, why: null, ...values };
      shared.emit('job');
    };
    show(null);
    job({});
    try {
      const made = await work((...stage) => job(progress(...stage)));
      job({ text: typeof finished === 'function' ? finished(made) : finished, done: true });
    } catch (error) {
      job({ why: `${kind} didn’t work: ${why(error)}`, done: true });
    }
    refresh();
  }

  const handed = (made) => (made?.name
    ? `“${made.name}”${Number.isFinite(made.bytes) ? ` (${size(made.bytes)})` : ''} is with your downloads.`
    : 'The file is ready. Your browser saves it with your downloads.');
  /** Files hands the file to the browser itself. */
  const runDownload = (kind) => run('Downloading', 'Putting the workspace into one file…',
    (onStage) => files.workspaces.download(kind ? { kind, onStage } : onStage), handed);

  /** Says first what each of the two kinds would hold. A Files that can't tell has only the one. */
  async function askDownload() {
    if (typeof files.workspaces.whatIsIn !== 'function') return runDownload();
    forgetJob();
    show(el('p', { class: 'muted', role: 'status' }, 'Looking what is in it…'));
    const mine = below.firstChild;
    try {
      const found = await Promise.all(Object.keys(KINDS).map(async (kind) => [kind, await files.workspaces.whatIsIn({ kind })]));
      if (ended || below.firstChild !== mine) return;
      show(el('div', { class: 'settings-confirm' },
        found.map(([kind, what]) => el('div', { class: 'settings-copy', 'data-kind': kind },
          el('h3', {}, KINDS[kind]),
          inCopy(what, kind).map((text) => el('p', {}, os.permissions.hide(text))),
          el('button', { type: 'button', 'data-person': true, 'data-focus': kind, onclick: () => runDownload(kind) }, `Download ${KINDS[kind].toLowerCase()}`))),
        el('div', { class: 'settings-buttons' }, cancel(download, 'Cancel the download'))), 'own');
    } catch (error) {
      if (!ended && below.firstChild === mine) show(el('p', { class: 'settings-bad', role: 'alert' }, `It can’t be told what is in it: ${why(error)}`));
    }
  }

  /** Puts a question or a choice under the buttons, or takes it away. */
  function show(content, first) {
    below.replaceChildren(...(content ? [content] : []));
    if (first) focus(below, first);
  }

  const cancel = (back, label, text = 'Cancel') => el('button', { type: 'button', 'data-person': true, 'data-focus': 'cancel', 'aria-label': label, onclick: () => { show(null); back.focus(); } }, text);

  picker.addEventListener('change', () => {
    const file = picker.files[0];
    if (file) offer(file);
  });

  /** What had finished is old news once something new is begun. */
  const forgetJob = () => {
    if (shared.job?.done) shared.job = null;
    showJob();
  };

  async function offer(file) {
    forgetJob();
    let inside = [];
    if (typeof files.workspaces.read === 'function') {
      show(el('p', { class: 'muted', role: 'status' }, `Reading ${file.name}…`));
      const mine = below.firstChild;
      try {
        inside = copyOf(await files.workspaces.read(file));
      } catch (error) {
        if (!ended && below.firstChild === mine) show(el('p', { class: 'settings-bad', role: 'alert' }, `“${file.name}” can’t be brought back: ${why(error)}`));
        return;
      }
      if (ended || below.firstChild !== mine) return;
    }
    const start = (options) => run('Bringing back', `Reading ${file.name}…`,
      (onStage) => files.workspaces.bringBack(file, { ...options, onStage }), 'It is all in.');
    show(el('div', { class: 'settings-confirm' },
      inside.map((text) => el('p', { class: 'settings-inside' }, os.permissions.hide(text))),
      el('p', {}, `Bring back “${file.name}” (${size(file.size)}) where? What its apps were allowed to do isn’t taken from the file, so they ask again, and none of its programs starts by itself the first time.`),
      el('div', { class: 'settings-buttons' },
        el('button', { type: 'button', class: 'primary', 'data-person': true, 'data-focus': 'new', onclick: () => start({}) }, 'Into a new workspace'),
        el('button', { type: 'button', 'data-person': true, onclick: () => replace(file, start) }, 'In place of this one…'),
        cancel(bring, 'Cancel bringing back'))), 'new');
  }

  async function replace(file, start) {
    const one = await here().catch(() => ({ ...files.workspace }));
    const inside = contents(one, nameOfApp);
    show(el('div', { class: 'settings-confirm' },
      el('p', {}, `Replace “${one.name}” with “${file.name}”? ${inside ? `It has ${inside}. ` : ''}All of its files, apps, windows and the chat with the Assistant will be lost.`),
      el('div', { class: 'settings-buttons' },
        el('button', { type: 'button', class: 'settings-danger', 'data-person': true, onclick: () => start({ instead: true }) }, `Replace “${one.name}”`),
        cancel(bring, `Keep it: “${one.name}”`, 'Keep it'))), 'cancel');
  }

  async function askErase() {
    let names;
    try {
      names = (await files.workspaces.list()).map((one) => `“${one.name}”`);
    } catch {
      names = [`“${files.workspace.name}”`];
    }
    const note = el('p', { class: 'settings-bad', role: 'alert', hidden: true });
    const sure = el('button', {
      type: 'button',
      class: 'settings-danger',
      'data-person': true,
      'aria-label': 'Erase everything: yes, now',
      onclick: async () => {
        sure.disabled = true;
        sure.textContent = 'Erasing…';
        sure.setAttribute('aria-label', 'Erasing…');
        try {
          await files.workspaces.erase();
          location.replace('/'); // As on the first visit, without a workspace in the address.
        } catch (error) {
          note.textContent = `Erasing didn’t work: ${why(error)}`;
          note.hidden = false;
          sure.disabled = false;
          sure.textContent = 'Erase everything';
          sure.setAttribute('aria-label', 'Erase everything: yes, now');
        }
      },
    }, 'Erase everything');
    show(el('div', { class: 'settings-confirm' },
      el('p', {}, `This deletes ${names.length === 1 ? 'the workspace' : `all ${count(names.length, 'workspace')}`}: ${listed(names)}. It also deletes all accounts and keys, the small AI, and everything chosen for this browser and this device, such as light or dark. Other tabs with Harbour OS have to let go of theirs. It can’t be undone.`),
      el('div', { class: 'settings-buttons' }, sure, cancel(erase, undefined, 'Keep everything')), note), 'cancel');
  }

  const later = () => {
    tell();
    clearTimeout(timer);
    timer = setTimeout(refresh, 400);
  };
  onEnd(() => {
    ended = true;
    clearTimeout(timer);
  });
  onEnd(files.on(later));
  onEnd(shared.on((what) => what === 'job' && showJob()));
  // What had finished before the screen was opened is old news.
  if (shared.job?.done) shared.job = null;
  showJob();
  tell();
  refresh();

  return el('div', {}, room, whole, kept,
    el('div', { class: 'settings-buttons' }, download, bring, erase), picker, status, below,
    el('p', { class: 'muted' }, 'Download gives one .zip file. Accounts and keys are never in it. Files are taken as they are, so a key that a program wrote into one is in there.'));
}
