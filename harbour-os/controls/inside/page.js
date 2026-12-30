// Built from canon/harbour-os/controls.md, "Inside an app's page": the script in every page that a program serves.
//
// It answers four messages of the desktop, and nobody else's: `look`, `press`, `fill` and `key`. It tells the desktop:
// `loaded` with the title, `clicked`, `used` when somebody is at it, at most once a second, `find` or `zoom` when Ctrl+K
// or Ctrl+wheel was used, `download` with the file, and what may lead to another page of the program: `pressed`, and
// `leads` for an address on `localhost`, where the browser would find nobody.
// DESKTOP is the desktop's address. build.js puts it around everything here.

import { read } from './read.js';
import { makeHandles, leadsAway } from './things.js';
import { press, fill, target, tellKey } from './act.js';
import { watchLoading, reportLoading } from './loading.js';

const desktop = window.parent;
const around = window.location.ancestorOrigins;
const mine = Symbol.for('harbour-os-controls');

if (desktop !== window && !window[mine] && (!around || !around.length || around[0] === DESKTOP)) {
  Object.defineProperty(window, mine, { value: true });
  // A page may change what it likes of its own. These are taken before it can.
  const { setTimeout, setInterval, Date } = window;
  const send = desktop.postMessage.bind(desktop);
  const handles = makeHandles(Array.from(crypto.getRandomValues(new Uint8Array(8)), (one) => one.toString(16).padStart(2, '0')).join(''));
  const tell = (what, more) => send({ harbour: what, title: document.title, ...more }, DESKTOP);
  let leaving = false;
  // A server may take long with the next page, so this is remembered for longer than `leaving`. A link that turns out
  // to be a download looks the same from here, so it can't be for ever.
  let goingSince = 0;
  const loading = watchLoading(window);
  // Where the browser doesn't say what is around, this may be a frame in a page. The desktop takes no notice of it.
  if (!around) reportLoading(window, loading);

  const DOES = {
    look() {
      const { lines, heads, things, drawings, words } = read(document.body ?? document.documentElement, { handleOf: handles.of });
      const something = Boolean(words || things.length || drawings);
      const only = drawings && !words && !things.length;
      const busy = Date.now() - goingSince < 30000 || loading();
      return { lines: only ? ['This page is only a drawing, so nothing in it can be read.'] : lines, heads: only ? [] : heads, things, something, busy };
    },
    press: ({ handle }) => on(handle, (el) => press(el, { whole: true })),
    fill: ({ handle, text }) => on(handle, (el) => fill(el, text)),
    key({ key }) { tellKey(target(document), key); return {}; },
  };
  const on = (handle, act) => {
    const el = handles.find(handle);
    if (!el) return { gone: true };
    return act(el) ?? {};
  };

  window.addEventListener('message', (event) => {
    if (event.source !== desktop || event.origin !== DESKTOP) return;
    const asked = event.data;
    if (typeof asked?.harbour !== 'string' || !Object.hasOwn(DOES, asked.harbour)) return;
    event.stopImmediatePropagation();
    let answer;
    try { answer = DOES[asked.harbour](asked); } catch (error) { answer = { why: `The page went wrong: ${error?.message ?? error}` }; }
    send({ harbour: 'answer', id: asked.id, leaving, ...answer }, DESKTOP);
  }, true);

  // "Loaded" means that there is something to see. A page that draws itself with a script gets a moment for that.
  const isThere = () => document.body && (document.body.innerText.trim() || document.body.querySelector('canvas,img,svg,video,input,button,iframe'));
  let told = false;
  let since = 0;
  const watch = () => {
    if (told) return;
    if (document.readyState === 'complete') since ||= Date.now();
    // Something in it may never arrive. What there is by then is the page.
    const stuck = document.readyState !== 'complete' && !loading();
    if ((document.readyState !== 'loading' && (stuck || isThere() || (since && Date.now() - since > 2000))) || (stuck && isThere())) {
      told = true;
      // The title is often set just after the first drawing.
      setTimeout(() => { let title = document.title; tell('loaded'); setInterval(() => { if (document.title !== title) { title = document.title; tell('titled'); } }, 500); }, 50);
    } else setTimeout(watch, 50);
  };
  watch();
  window.addEventListener('pageshow', (event) => { leaving = false; goingSince = 0; if (event.persisted) tell('loaded'); });
  window.addEventListener('beforeunload', () => { goingSince = Date.now(); leaving = true; setTimeout(() => { leaving = false; }, 5000); });

  window.addEventListener('pointerdown', (event) => { if (event.isTrusted) tell('clicked'); }, { capture: true, passive: true });

  // The person goes first, so the desktop has to know that somebody is at this page. Once a second is enough, and what
  // came in between is told at the end of it, so that the last thing is never more than a second late.
  let saidAt = 0;
  let toSay = 0;
  const say = () => { toSay = 0; saidAt = Date.now(); tell('used'); };
  const used = (event) => {
    if (!event.isTrusted || toSay) return;
    const wait = saidAt + 1000 - Date.now();
    if (wait > 0) toSay = setTimeout(say, wait);
    else say();
  };
  for (const kind of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'paste', 'drop', 'compositionupdate']) window.addEventListener(kind, used, { capture: true, passive: true });
  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    tell('find');
  }, true);
  // What somebody presses may open another page, so it is said as soon as the pointer goes down, the desktop's own
  // presses too. A key, and a click that had neither, press as well, and one press is said once.
  let down = false;
  const pressed = () => { down = true; tell('pressed'); };
  window.addEventListener('pointerdown', pressed, { capture: true, passive: true });
  window.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') pressed(); }, { capture: true, passive: true });
  window.addEventListener('keyup', () => { setTimeout(() => { down = false; }); }, { capture: true, passive: true });
  window.addEventListener('click', () => { if (!down) tell('pressed'); down = false; }, { capture: true, passive: true });
  const { URL, open } = window;
  const leads = (address) => {
    let url;
    try { url = new URL(address, document.baseURI); } catch { return false; }
    if (!/^https?:$/.test(url.protocol) || !/^(localhost|127\.0\.0\.1)$/.test(url.hostname) || !url.port || url.host === location.host) return false;
    tell('leads', { port: Number(url.port), path: url.pathname + url.search + url.hash });
    return true;
  };
  // A file that is downloaded here is taken and given to the desktop.
  const { fetch } = window;
  const named = (answer) => {
    const said = answer.headers.get('Content-Disposition') ?? '';
    const long = /filename\*\s*=\s*[\w-]*'[\w-]*'([^;]+)/i.exec(said);
    if (long) { try { return decodeURIComponent(long[1].trim()); } catch { /* then the plain one */ } }
    return /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(said)?.slice(1).find(Boolean)?.trim();
  };
  const lastOf = (address) => {
    if (!/^https?:/i.test(address)) return '';
    try { return decodeURIComponent(new URL(address).pathname.split('/').pop()); } catch { return ''; }
  };
  const handOut = async (address, wanted) => {
    let blob;
    let said;
    try {
      const answer = await fetch(address);
      if (answer.ok) { said = named(answer); blob = await answer.blob(); }
    } catch { /* then only the browser can fetch it */ }
    tell('download', { name: said || wanted || lastOf(address) || 'download', ...(blob ? { blob } : { address }) });
  };
  const isDownload = (link) => link.hasAttribute('download') && /^(https?|blob|data):$/.test(link.protocol);
  const take = (event, link) => { event.preventDefault(); handOut(link.href, link.getAttribute('download')); };
  // A link that the page made for a file, and never put into the document, is heard by nobody but itself.
  const Link = window.HTMLAnchorElement.prototype;
  const { click, dispatchEvent } = window.EventTarget.prototype;
  const apart = (link, act) => {
    if (link.isConnected || !isDownload(link)) return act();
    const last = (event) => { if (!event.defaultPrevented) take(event, link); };
    link.addEventListener('click', last);
    try { return act(); } finally { link.removeEventListener('click', last); }
  };
  const press$ = window.HTMLElement.prototype.click ?? click;
  Link.click = function () { return apart(this, () => press$.call(this)); };
  Link.dispatchEvent = function (event) { return event?.type === 'click' ? apart(this, () => dispatchEvent.call(this, event)) : dispatchEvent.call(this, event); };

  /** The link that is being followed right now, in case its answer turns out to be a file. */
  let following = null;
  window.addEventListener('click', (event) => {
    const link = !event.defaultPrevented && event.composedPath().find((one) => one.localName === 'a' && one.hasAttribute?.('href'));
    if (!link) return;
    if (isDownload(link)) { take(event, link); return; }
    if (leads(link.href)) { event.preventDefault(); return; }
    // Most sites can't be shown in a window.
    if (leadsAway(link) && ['', '_self', '_top', '_parent'].includes(link.target)) { link.target = '_blank'; link.rel = `${link.rel} noopener`.trim(); return; }
    if ((!link.target || link.target === '_self') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      following = link.href;
      setTimeout(() => { following = null; });
    }
  });
  // A page that routes by itself, with `navigate`, is left to it.
  let routes = false;
  const nav = window.navigation;
  nav?.addEventListener('navigate', (event) => {
    const address = event.destination.url;
    if (routes || nav.onnavigate || address !== following || !event.cancelable || event.defaultPrevented || event.hashChange || event.formData || new URL(address).origin !== location.origin) return;
    following = null;
    event.preventDefault();
    // Whoever pressed it has to wait for what comes, as for any page that is being left.
    leaving = true;
    // Only the answer says whether it is an attachment. It is asked for without its body first.
    fetch(address, { method: 'HEAD' })
      .then((answer) => /^\s*attachment/i.test(answer.headers.get('Content-Disposition') ?? ''), () => false)
      .then((file) => { if (file) { leaving = false; goingSince = 0; handOut(address); } else location.assign(address); });
  });
  window.open = function (address, ...more) { return address && leads(address) ? null : open.call(window, address, ...more); };
  window.navigation?.addEventListener('navigate', (event) => { if (event.cancelable && leads(event.destination.url)) event.preventDefault(); });
  // Only the page's own listeners are counted, so this comes after ours.
  if (nav) {
    const listen = nav.addEventListener;
    nav.addEventListener = function (kind, ...more) { if (kind === 'navigate') routes = true; return listen.call(this, kind, ...more); };
  }
  window.addEventListener('wheel', (event) => {
    if (!event.isTrusted || !event.ctrlKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    tell('zoom', { delta: event.deltaY * [1, 16, window.innerHeight][event.deltaMode], x: event.clientX, y: event.clientY });
  }, { capture: true, passive: false });
}

// A frame inside a page only says whether something is on its way in it, for `busy` of `use`.
if (desktop !== window && !window[mine] && around?.length > 1 && around[around.length - 1] === DESKTOP) {
  Object.defineProperty(window, mine, { value: true });
  reportLoading(window, watchLoading(window));
}
