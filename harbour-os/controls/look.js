// Built from canon/harbour-os/controls.md, `look`: what a window or the whole desktop shows, and what can be used there.

import { read } from './inside/read.js';
import { makeHandles, plain, cut, NAME, VALUE } from './inside/things.js';
import { append, empty, inParts, said, textOf } from './parts.js';
import { trouble } from './trouble.js';
import { sleep, showsPage, programOf, cutBetweenWords } from './small.js';

/** How long a window that has only just opened, or whose page has, gets to show something. */
const PATIENCE = 5000;
/** A page that has loaded slides over its terminal a moment later. Until then the terminal isn't what counts. */
const SLIDING = 1500;
const NEWEST = 20;
/** How many things and lines `find` gives at most, and how many handed out files are remembered. */
const MOST_FOUND = 200;
const KEPT_FILES = 100;

export function createLook(os, { pages, screenOf }) {
  // The seconds since 2026 make the handles of this desktop different from those before a reload.
  const session = Math.floor(Date.now() / 1000 - 1767225600).toString(36);
  const own = makeHandles(session);
  /** For things in the desktop their window, and for those in pages also what the page calls them. */
  const about = new Map();
  const outer = new Map();
  const fresh = new Map();
  const arrived = new Map();
  let count = 0;
  /** What apps have handed out, by window, and how far each asker has heard of it. */
  const handed = new Map();
  const heard = new Map();
  let files = 0;
  /** By window, what had gone wrong when its title changed. Desktop may take that news for a new load, and drop it. */
  const before = new Map();

  function handOut(news) {
    if (news.kind !== 'download') return;
    const record = os.records.get('windows', news.window);
    const app = os.records.get('apps', programOf(os, record)?.app);
    const file = { name: news.name, bytes: news.blob?.size ?? null };
    // To this device there is no path. Where else it goes, Desktop decides, and says with `went`.
    if (!app?.hands_out || app.hands_out === 'device') file.path = null;
    news.went = (path) => { file.path = path; };
    const list = handed.get(news.window) ?? [];
    handed.set(news.window, [...list, { number: ++files, file }].slice(-KEPT_FILES));
  }

  /** The files since the same asker last looked at this window. */
  function handedSince(window, from) {
    const key = JSON.stringify([window, from.by, from.name ?? null]);
    const list = (handed.get(window) ?? []).filter((one) => one.number > (heard.get(key) ?? 0));
    if (!list.length) return {};
    heard.set(key, list.at(-1).number);
    return { handed_out: list.map((one) => ({ ...one.file })) };
  }

  function begin() {
    pages.on(handOut);
    pages.on((news) => { if (news.kind === 'loaded' && !news.retitled) before.delete(news.window); });
    pages.onRetitle((window) => before.set(window, wrongIn(os.records.get('windows', window))));
    for (const one of os.records.all('windows')) fresh.set(one.id, Date.now());
    const loaded = new Map();
    os.records.on(({ kind, id, record }) => {
      if (kind !== 'windows') return;
      if (!record) { for (const one of [fresh, loaded, arrived, handed, before]) one.delete(id); return; }
      if (!record.loaded) before.delete(id);
      if (!fresh.has(id) || Boolean(loaded.get(id)) !== Boolean(record.loaded)) fresh.set(id, Date.now());
      if (record.loaded && !loaded.get(id)) arrived.set(id, Date.now());
      loaded.set(id, record.loaded);
    });
  }

  const isForPerson = (from) => (el) => {
    const mark = personMark(el);
    return mark !== null && !(mark === 'answer' && from.mayAnswer);
  };

  /** A thing's name and value, with secrets covered before either is cut to its length. */
  function covering({ name, value }) {
    const kept = (text, most) => cut(os.permissions.hide(text), most);
    return { name: kept(name, NAME), ...(value !== undefined && { value: typeof value === 'string' ? kept(value, VALUE) : value }) };
  }

  /** What Activity and messages call a thing. They are kept, so it is never cut inside a word. */
  const spoken = (name) => cutBetweenWords(os.permissions.hide(name), NAME);

  function readDesktop(root, window, from, skip) {
    const found = read(root, {
      handleOf: own.of,
      forPerson: isForPerson(from),
      skip: (el) => skip?.(el) || el.classList.contains('xterm'),
    });
    for (const one of found.things) {
      const name = spoken(one.name);
      Object.assign(one, covering(one));
      about.set(one.handle, { window, name });
    }
    return found;
  }

  /** What a page said about its things, as far as it makes sense. */
  function fromPage(window, things) {
    if (!Array.isArray(things)) return [];
    return things.slice(0, 10000).filter((one) => typeof one?.handle === 'string').map((one) => {
      const key = `${window} ${one.handle}`;
      // The dash keeps these apart from the desktop's own.
      if (!outer.has(key)) outer.set(key, `${session}-${++count}`);
      const handle = outer.get(key);
      const value = ['string', 'boolean', 'number'].includes(typeof one.value) ? one.value : undefined;
      const kept = covering({ name: String(one.name ?? ''), value });
      about.set(handle, { window, inner: one.handle, name: spoken(String(one.name ?? '')) });
      const mine = { handle, kind: String(one.kind).slice(0, 20), ...kept };
      mine.at = Number.isInteger(one.at) && one.at >= 0 ? one.at : 0;
      return mine;
    });
  }

  /** What a window shows right now. `something` is false when there is nothing to see yet. */
  async function once(id, from, wait) {
    const record = os.records.get('windows', id);
    if (!record) throw trouble('ended', 'The window has closed.');
    const element = os.desktop.element(id);
    const frame = os.desktop.frame(id);
    const program = programOf(os, record);
    const title = plain(await os.desktop.title(id));
    const dom = element ? readDesktop(element, id, from, (el) => el === frame) : { ...empty(), words: 0, drawings: 0 };
    const doc = append(empty(), dom);
    const note = (text) => append(doc, said(text));
    const found = (something, more) => ({ doc, get text() { return textOf(doc); }, something, ...more });

    if (showsPage(record, frame)) {
      const page = pages.canRead(id) ? await pages.ask(id, 'look', {}, wait) : null;
      let something = false;
      if (page) {
        const lines = Array.isArray(page.lines) ? page.lines.map(String) : [];
        const heads = Array.isArray(page.heads) ? page.heads.filter((one) => Number.isInteger(one) && one >= 0 && one < lines.length) : [];
        const things = fromPage(id, page.things);
        append(doc, lines.length ? { lines, heads, things } : { ...said('This page is empty.'), things });
        something = Boolean(page.something);
      } else if (pages.canRead(id)) {
        note('The page doesn\'t answer. It may be busy, or a link has led to something that isn\'t HTML and can\'t be read. Try again, or use `reload`.');
        something = true;
      } else if (record.loaded) {
        note('This page can\'t be read, because it isn\'t HTML. The person sees it as it is. To read it, use `run` with `curl` and its address, `http://localhost:PORT`.'.replace('PORT', record.shows.port ?? program?.pages?.[0]?.port ?? 'PORT'));
        something = true;
      } else note('The page hasn\'t loaded yet.');
      // A page that says nothing is still loading only if it has never arrived.
      return found(something, { leaving: page?.leaving, busy: page ? page.busy === true : !record.loaded });
    }

    if (record.shows.program) {
      const text = await screenOf(record.shows.program, from);
      if (text.trim()) note(text);
      const coming = program?.pages?.length > 0 && frame && (!record.loaded || Date.now() - (arrived.get(id) ?? 0) < SLIDING);
      const over = !program || ['stopped', 'crashed', 'waiting'].includes(program.state);
      const something = over || (Boolean(text.trim()) && !coming);
      if (frame && record.loaded) note('[Its page is behind the terminal. `arrange` with `side: "page"` turns it over.]');
      else if (!something && !text.trim()) note('[Nothing has been printed yet.]');
      return found(something, { busy: Boolean(frame) && !record.loaded });
    }
    return found(dom.drawings > 0 || Boolean(dom.text.split('\n').filter((line) => plain(line.replace(/^#+ /, '')) !== title).join('').trim()));
  }

  /** One window. It waits for something to see, if the window is new. */
  async function inWindow(id, from, signal) {
    const until = Math.min(Date.now(), fresh.get(id) ?? 0) + PATIENCE;
    for (;;) {
      const left = until - Date.now();
      const found = await once(id, from, Math.max(1500, Math.min(left, 3000)));
      if (found.something || left <= 0 || signal?.aborted) return found;
      await sleep(100, signal);
    }
  }

  /** Everything: the windows, the front one first, and then what isn't in a window. */
  async function everything(from, signal) {
    const windows = os.records.all('windows').filter((one) => one.size !== 'minimised').sort((a, b) => b.layer - a.layer);
    const inside = new Set(os.records.all('windows').map((one) => os.desktop.element(one.id)).filter(Boolean));
    const found = await Promise.all(windows.map(async (one) => {
      try { return { one, title: await os.desktop.title(one.id), ...await inWindow(one.id, from, signal) }; } catch { return null; }
    }));
    const rest = readDesktop(document.body, null, from, (el) => inside.has(el));
    const doc = empty();
    const under = (title, more) => {
      if (doc.lines.length) doc.lines.push('');
      doc.heads.push(doc.lines.length);
      doc.lines.push(`# ${title}`);
      append(doc, more, { close: true });
    };
    found.filter(Boolean).forEach(({ one, title, doc: more }, at) => under(`${plain(title)} (window ${one.id}${at ? '' : ', in front'})`, more));
    if (rest.text) under('Around the windows', rest);
    else append(doc, rest);
    const small = os.records.all('windows').length - windows.length;
    if (small) append(doc, said(`[${small} minimised ${small === 1 ? 'window isn\'t' : 'windows aren\'t'} shown. \`list\` has them.]`));
    if (!doc.lines.length) append(doc, said('The desktop is empty.'));
    return { doc, busy: found.some((one) => one?.busy), get text() { return textOf(doc); } };
  }

  /** What went wrong in the page of this window since it was loaded, the newest first. */
  function wrongIn(record) {
    const now = record?.errors ?? [];
    const gone = (before.get(record?.id) ?? []).filter((old) => !now.some((one) => one.message === old.message && one.where === old.where));
    return [...now, ...gone].slice(0, NEWEST);
  }

  const errorsOf = (records) => records.flatMap(wrongIn).slice(0, NEWEST).map(({ message, where, times }) => ({ message, where, times }));

  /** Secrets are covered before anything is cut, so that no cut leaves half of one. */
  function covered(doc) {
    const lines = os.permissions.hide(doc.lines.join('\n')).split('\n');
    return { ...doc, lines };
  }

  async function look({ window, part }, from, signal) {
    const found = window === undefined ? await everything(from, signal) : await inWindow(window, from, signal);
    const errors = errorsOf(window === undefined ? os.records.all('windows') : [os.records.get('windows', window) ?? {}]);
    const answer = inParts(covered(found.doc), part);
    if (answer.missing) throw trouble('not_found', `There is no part \`${part}\`. ${answer.missing.length ? `There are: ${answer.missing.slice(0, 50).join(', ')}${answer.missing.length > 50 ? ' and more' : ''}.` : 'It is short, so leave `part` out.'}`);
    return { ...answer, errors, ...(window === undefined ? {} : handedSince(window, from)) };
  }

  /** What in one window has all of these words, however long it is. */
  async function find({ window, words }, from, signal) {
    const { doc } = await inWindow(window, from, signal);
    const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
    const has = (text) => { const low = text.toLowerCase(); return wanted.every((word) => low.includes(word)); };
    return {
      things: doc.things.filter((one) => has(`${one.name} ${one.value ?? ''}`)).slice(0, MOST_FOUND).map(({ at, ...one }) => one),
      lines: covered(doc).lines.map((line) => line.trim()).filter((line) => line && has(line)).slice(0, MOST_FOUND),
    };
  }

  /** The thing a handle stands for: `{ window, name, el }` in the desktop, `{ window, name, inner }` in a page. */
  function thing(handle) {
    const known = about.get(handle);
    if (!known) throw trouble('not_found', `There is nothing with the handle \`${handle}\`. Handles come from \`look\`, and a reload of the desktop ends them.`);
    if (known.window !== null && !os.records.get('windows', known.window)) throw trouble('not_found', `“${known.name}” is gone, because its window has closed.`);
    if (known.inner) return known;
    const el = own.find(handle);
    if (!el) throw gone(known.name);
    return { ...known, el };
  }

  return { begin, look, find, once, inWindow, everything, thing, nameOf: (handle) => about.get(handle) };
}

export const gone = (name) => trouble('not_found', `“${name}” isn't there any more. Use \`look\` to see what is there now.`);

/** What `data-person` says on the thing or on anything around it: null when nobody marked it. */
export function personMark(el) {
  for (let one = el; one; one = one.parentElement ?? one.getRootNode().host) if (one.hasAttribute?.('data-person')) return one.getAttribute('data-person');
  return null;
}
