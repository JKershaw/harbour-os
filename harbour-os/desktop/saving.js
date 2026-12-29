// What isn't saved, what wasn't saved for lack of room, and the notices about both. Pages: files.md, parts.md ("files").
// How saving stands is said in the words of Files (`state().words`). Desktop adds names, reasons, numbers and buttons.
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
  const blocks = new Set(); // what says now how saving stands: the standing notice, and the panel while it is open

  const hide = (text) => os.permissions.hide(String(text));
  const short = (path) => hide(path.startsWith(`${HOME}/`) ? path.slice(HOME.length + 1) : path);
  const folderOf = (path) => { const at = path.lastIndexOf('/'); const folder = path.slice(0, at) || '/'; return folder === HOME ? 'your home folder' : short(folder); };
  const sentence = () => hide(state.words?.sentence ?? '');

  /** Up to five files by name, and otherwise by folder and number. */
  function what() {
    const { files = [], more = 0 } = state.unsaved ?? {};
    if (!files.length) return '';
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

  /** A save has failed, and none has succeeded since: also while the next one is under way. */
  const broken = () => state.saved === 'not saved' || (Boolean(standing) && state.saved === 'saving');

  /**
   * How saving stands, drawn again whenever Files says so. The standing notice is one, and the panel is one more, with
   * `close` for it and `copy`, the button that leads to the copies. `moved` is called when its height may have changed.
   */
  function block({ close, copy, moved } = {}) {
    const [said, names, why, size] = [h('p'), h('p'), h('p'), h('p.muted')];
    const row = buttons();
    const lead = h('p', {}, 'These are fetched again when they are needed:');
    const list = h('div');
    const again = h('button', { onclick: () => { close(); Promise.resolve(os.files.tryAgain()).catch(failed); } }, 'Try again');
    const element = h('div.desktop-unsaved', {}, said, names, why, size, row, close ? [lead, list, again, copy] : null);
    const draw = () => {
      const bad = broken();
      const without = !bad && state.saved === 'without packages';
      const had = element.contains(document.activeElement);
      setText(said, sentence());
      setText(names, bad ? what() : '');
      setText(why, bad && state.why ? hide(state.why) : '');
      setText(size, bad ? sizes() : '');
      for (const line of [said, names, why, size]) line.hidden = !line.textContent;
      row.hidden = !bad;
      if (close) {
        for (const one of [lead, list, again]) one.hidden = !without;
        if (without) list.replaceChildren(waiting());
        copy.hidden = bad;
        copy.classList.toggle('primary', !without);
      }
      // Whoever had the keyboard on a button that is gone now keeps it in here. The browser may have let go of it already.
      if (had && (document.activeElement === document.body || document.activeElement.closest('[hidden]'))) [...element.querySelectorAll('button')].find((one) => !one.closest('[hidden]'))?.focus({ preventScroll: true });
      moved?.();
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

  /** What the panel holds. */
  function panel(more) {
    const one = block(more);
    blocks.add(one);
    return one.element;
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
      else one.draw();
    }
    if (state.saved === 'without packages' && !said && state.words?.sentence) {
      said = true;
      d.notices.notice({ text: state.words.sentence });
    }
  }

  return { draw, panel };
}
