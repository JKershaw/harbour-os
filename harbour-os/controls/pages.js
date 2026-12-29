// Built from canon/harbour-os/controls.md, "Inside an app's page": the desktop's side of the talk with the page script.
//
// A page is a stranger. A message counts as coming from the window whose frame sent it, whatever it says.

import { cutBetweenWords } from './small.js';

const words = (value, most) => (typeof value === 'string' ? value.slice(0, most) : '');
const finite = (value) => (Number.isFinite(value) ? value : 0);

export function createPages(os) {
  const listeners = new Set();
  const atIt = new Set();
  const retitles = new Set();
  const asked = new Map();
  /** Pages whose script has spoken since they were loaded: the frame's window, and the address to answer to. */
  const known = new WeakMap();
  const loaded = new Map();
  let last = 0;

  const windowOf = (source) => os.records.all('windows').find((one) => os.desktop.frame(one.id)?.contentWindow === source)?.id;

  function hear(event) {
    const { data, source, origin } = event;
    if (!data || typeof data !== 'object' || typeof data.harbour !== 'string' || !source || source === globalThis.window) return;
    if (data.harbour === 'answer') {
      const waiting = asked.get(data.id);
      if (waiting?.source === source) waiting.done(data);
      return;
    }
    if (!['loaded', 'clicked', 'used', 'find', 'zoom', 'pressed', 'leads', 'download', 'titled'].includes(data.harbour)) return;
    const window = windowOf(source);
    if (window === undefined) return;
    if (data.harbour === 'used' || data.harbour === 'clicked') for (const fn of atIt) fn(window);
    // Only Controls has a use for this.
    if (data.harbour === 'used') return;
    if (data.harbour === 'loaded') known.set(source, origin);
    // A title that changes later is told as `loaded` once more, the one kind that a title is taken from. `retitled` says
    // that nothing was loaded. A window of the program itself is called after its app, so one whose page has errors is
    // left alone: whoever takes this for a new load would drop them.
    const retitled = data.harbour === 'titled';
    if (retitled) {
      const record = os.records.get('windows', window);
      if (!known.has(source) || (record.shows.port === undefined && record.errors?.length)) return;
    }
    const news = { window, kind: retitled ? 'loaded' : data.harbour, title: cutBetweenWords(os.permissions.hide(String(data.title ?? '')), 300), ...(retitled && { retitled }) };
    // Whatever it says, this is where it is.
    if (news.kind === 'loaded') news.address = origin;
    if (news.kind === 'leads') Object.assign(news, { port: finite(data.port), path: words(data.path, 4000) });
    if (news.kind === 'download') {
      news.name = words(data.name, 300) || 'download';
      if (globalThis.Blob && data.blob instanceof Blob) news.blob = data.blob;
      else if (/^https?:/i.test(words(data.address, 4000))) news.address = words(data.address, 4000);
      else return;
    }
    if (news.kind === 'zoom') Object.assign(news, { delta: finite(data.delta), x: finite(data.x), y: finite(data.y) });
    // Before anybody else hears it, while what there was is still there.
    if (retitled) for (const fn of retitles) fn(window);
    for (const fn of [...listeners]) {
      try { fn(news); } catch (error) { console.error(error); }
    }
  }

  return {
    begin() {
      globalThis.window?.addEventListener('message', hear);
      for (const one of os.records.all('windows')) loaded.set(one.id, one.loaded);
      os.records.on(({ kind, id, record }) => {
        if (kind !== 'windows') return;
        // The page is being fetched again, and what comes may have no script in it.
        if (loaded.get(id) && record && !record.loaded) {
          const source = os.desktop.frame(id)?.contentWindow;
          if (source) known.delete(source);
        }
        if (record) loaded.set(id, record.loaded);
        else loaded.delete(id);
      });
    },

    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** `fn(window)` before a changed title is told. */
    onRetitle: (fn) => retitles.add(fn),

    /** `fn(window)` when somebody is at a page with their hands. */
    onUse: (fn) => atIt.add(fn),

    /** Whether the page in this window has a script that has spoken. */
    canRead(id) {
      const source = os.desktop.frame(id)?.contentWindow;
      return Boolean(source && known.has(source));
    },

    /** Sends one message, and gives what the page answers, or null when it doesn't. */
    ask(id, what, more, wait = 3000) {
      const source = os.desktop.frame(id)?.contentWindow;
      const origin = source && known.get(source);
      if (!origin) return Promise.resolve(null);
      return new Promise((resolve) => {
        const number = ++last;
        const done = (answer) => { clearTimeout(timer); asked.delete(number); resolve(answer); };
        const timer = setTimeout(done, wait, null);
        asked.set(number, { source, done });
        source.postMessage({ ...more, harbour: what, id: number }, origin);
      });
    },
  };
}
