// What isn't saved, what wasn't saved for lack of room, and the notices about both. Pages: files.md, parts.md ("files").
import { h, setText } from './dom.js';
import { inWords } from './apps.js';

const HOME = '/home/me';
const known = (bytes) => Number.isFinite(bytes);
const and = (all) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

export function createSaving(d) {
  const { os } = d;
  let state = {};
  let standing = null; // the notice about what isn't saved, as long as it is so
  let said = false; // that packages wait is said once
  const blocks = new Set(); // what says now what isn't saved: the notice, and the panel while it is open

  const hide = (text) => os.permissions.hide(String(text));
  const short = (path) => hide(path.startsWith(`${HOME}/`) ? path.slice(HOME.length + 1) : path);
  const folderOf = (path) => { const at = path.lastIndexOf('/'); const folder = path.slice(0, at) || '/'; return folder === HOME ? 'your home folder' : short(folder); };
  const when = (at) => {
    const date = new Date(at), time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString() ? `at ${time}` : `on ${date.toLocaleDateString([], { day: 'numeric', month: 'long' })} at ${time}`;
  };

  /** Up to five files by name, and otherwise by folder and number. */
  function what() {
    const { files = [], more = 0 } = state.unsaved ?? {};
    if (!files.length) return 'Not saved.';
    if (!more && files.length <= 5) return `Not saved: ${and(files.map(short))}.`;
    return `${files.length + more} files aren’t saved, among them some in ${and([...new Set(files.map(folderOf))])}.`;
  }
  function sizes() {
    const { bytes, savedBytes } = state;
    return [known(bytes) && `The workspace is ${inWords(bytes)} now.`, known(savedBytes) && `It was ${inWords(savedBytes)} when it was last saved.`].filter(Boolean).join(' ');
  }

  const failed = (error) => d.notices.notice({ text: error.message, bad: true });
  function buttons() {
    const again = h('button.primary', { onclick: async () => {
      again.disabled = true;
      // What still isn't saved is said where this button is, so it isn't said twice.
      try { await os.files.tryAgain(); } catch (error) { if (os.files.state().saved !== 'not saved') failed(error); }
      again.disabled = false;
    } }, 'Try again');
    const download = h('button', { onclick: () => { Promise.resolve(os.files.downloadUnsaved()).catch(failed); } }, 'Download what isn’t saved');
    return h('div.desktop-row', {}, again, download);
  }

  function block() {
    const [names, why, last, lost, size] = [h('p'), h('p'), h('p'), h('p'), h('p.muted')];
    const element = h('div.desktop-unsaved', {}, names, why, last, lost, size, buttons());
    const draw = () => {
      setText(names, what());
      setText(why, state.why ? hide(state.why) : '');
      setText(last, state.at ? `The last good save was ${when(state.at)}, and it is still whole.` : 'Nothing has been saved yet.');
      setText(lost, state.at ? 'If the tab were closed now, what changed since then would be lost.' : 'If the tab were closed now, this would be lost.');
      setText(size, sizes());
      for (const line of [why, size]) line.hidden = !line.textContent;
    };
    draw();
    return { element, draw };
  }

  /** The apps and folders whose packages wait, each with its size. */
  function waiting() {
    const all = new Map();
    for (const { folder, app, bytes } of state.waits ?? []) {
      const name = app ? os.records.get('apps', app)?.name ?? app : short(folder);
      all.set(name, (all.get(name) ?? 0) + (known(bytes) ? bytes : NaN));
    }
    return h('ul', {}, [...all].map(([name, bytes]) => h('li', {}, known(bytes) ? `${name}: ${inWords(bytes)}` : name)));
  }

  /** What the panel says when something isn't as usual, or nothing. */
  function panel(close) {
    if (state.saved === 'not saved') {
      const one = block();
      blocks.add(one);
      return [one.element];
    }
    if (state.saved !== 'without packages') return null;
    const again = h('button', { onclick: () => { close(); Promise.resolve(os.files.tryAgain()).catch(failed); } }, 'Try again');
    return [
      h('p', {}, 'Saved without packages, because there isn’t room for everything. These are fetched again when they are needed:'),
      waiting(), again,
    ];
  }

  function draw(now) {
    state = now;
    // It goes as soon as a save succeeds, and not while another one is only under way.
    if (state.saved === 'not saved' && !standing) {
      const one = block();
      blocks.add(one);
      standing = { one, end: d.notices.standing(one.element) };
    } else if (standing && (state.saved === 'saved' || state.saved === 'without packages')) {
      standing.end();
      blocks.delete(standing.one);
      standing = null;
    }
    for (const one of blocks) {
      if (!one.element.isConnected) blocks.delete(one);
      else if (state.saved === 'not saved') one.draw();
    }
    if (state.saved === 'without packages' && !said) {
      said = true;
      d.notices.notice({ text: 'There isn’t room for everything, so packages weren’t saved. Everything of your own was. Press the state of saving to see which.' });
    }
  }

  return { draw, panel };
}
