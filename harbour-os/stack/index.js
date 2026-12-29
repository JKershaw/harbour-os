// Built from canon/harbour-os/apps/stack.md and canon/parts.md, "stack": the screen `stack`, and at `/stack` the way
// from the whole tab into its window. It keeps nothing in the browser.
import html from './page.html';
import './page.js';
import { likeDrawing, iconFrom } from './decide.js';

export function create(os) {
  const FOLDER = os?.FOLDER;
  /** The one element that the server sent, at `/stack`. */
  let sent = null;
  /** Where the desktop draws Stack at the moment. */
  let host = null;
  let drawn = () => {};
  let opening = null;

  const stack = () => globalThis.harbourStack;
  const windows = () => os.records.all('windows').filter((one) => one.shows?.screen === 'stack');
  const outside = () => sent && !sent.classList.contains('stack-windowed');

  function blocked() {
    for (const part of [os.starting, os.files]) {
      try {
        if (part?.state().blocked) return true;
      } catch { /* it can't say yet */ }
    }
    return false;
  }

  function fresh() {
    const holder = document.createElement('template');
    holder.innerHTML = html;
    return holder.content.firstElementChild;
  }

  /** Puts the page into the window, scrolled as it was. */
  function settle(page, into) {
    const restore = stack().keepPlace(page);
    stack().away();
    page.classList.remove('stack-moving');
    page.classList.add('stack-windowed');
    page.removeAttribute('style');
    into.append(page);
    stack().wire(page);
    restore();
    // A page that has just been put somewhere may not have its size until the next frame.
    requestAnimationFrame(restore);
  }

  function draw(into) {
    host = into;
    // While the server's page is still outside, the window waits empty for it to arrive.
    let page = null;
    if (!outside()) {
      // The same element again, with its place in it, unless it is in another window.
      page = sent && !sent.isConnected ? sent : fresh();
      const scrolled = page === sent ? (sent.stackScrolled ?? 0) : 0;
      settle(page, into);
      page.querySelector('.stack-scroll').scrollTop = scrolled;
    }
    drawn();
    return () => {
      if (host === into) host = null;
      const inside = into.querySelector('#stack-page');
      if (!inside) return;
      inside.stackScrolled = inside.querySelector('.stack-scroll').scrollTop;
      inside.remove();
    };
  }

  /** A new window is where the drawing has it, and not the small one of other screens. Only where windows can be sized. */
  async function sizeAsDrawn(id) {
    if (os.desktop.layout().now !== 'desktop') return;
    const view = await os.controls.do('view', {}, { by: 'person' });
    if (!view.ok) return;
    await os.controls.do('arrange', { window: id, ...likeDrawing(view, { width: innerWidth, height: innerHeight }) }, { by: 'person' });
  }

  async function intoWindow() {
    if (!outside()) return;
    if (blocked()) return location.assign('/' + location.search);
    stack().pressed = false;
    const before = windows().length;
    // From here the desktop names the tab and can be reached.
    stack().away();
    const answer = await os.controls.do('open', { screen: 'stack' }, { by: 'person' });
    // Should it be refused all the same, `/` is the desktop that was asked for.
    if (!answer.ok) return location.assign('/' + location.search);
    const id = answer.window;
    // One that was there already is where the person left it.
    if (!before) await sizeAsDrawn(id);
    if (!host) await new Promise((done) => { drawn = done; setTimeout(done, 1000); });
    drawn = () => {};
    const win = os.desktop.element(id);
    // Measured without the desktop's own fading in, which would make it look smaller than it is.
    for (const animation of win?.getAnimations?.() ?? []) {
      try { animation.finish(); } catch { /* one that never ends */ }
    }
    if (win && host) {
      const box = win.getBoundingClientRect();
      await stack().move(sent, box, Math.max(0, host.getBoundingClientRect().top - box.top));
    }
    // Closed while the page was on its way.
    if (!host?.isConnected) {
      stack().away();
      sent.classList.add('stack-windowed');
      sent.classList.remove('stack-moving');
      sent.removeAttribute('style');
      sent.remove();
      return;
    }
    settle(sent, host);
    arrived(sent);
  }

  /** The button that was pressed is gone, so the keyboard goes on in the page, and a screen reader hears what happened. */
  function arrived(page) {
    const scroller = page.querySelector('.stack-scroll');
    if (document.activeElement === document.body) {
      scroller.tabIndex = -1;
      scroller.focus({ preventScroll: true });
    }
    setTimeout(() => { page.querySelector('.stack-said').textContent = 'This page is now a window on the desktop'; }, 50);
  }

  const open = () => {
    opening ??= intoWindow()
      .catch((error) => {
        console.error(error);
        os.desktop.notice({ text: `Stack couldn’t be opened as a window. ${error.message}`, bad: true });
      })
      .finally(() => { opening = null; });
    return opening;
  };

  function watch() {
    let ready = false;
    const look = () => {
      stack().blocked = blocked();
      // Asked for, and then it turned out that this can't be: `/` says why, and what can be done.
      if (stack().blocked && stack().pressed) return location.assign('/' + location.search);
      if (ready || stack().blocked || !os.starting.state().ready) return;
      ready = true;
      // A moment later, so that whatever Starting opens first is there, and Stack comes in front of it.
      setTimeout(() => {
        stack().open = open;
        if (stack().pressed) open();
      }, 0);
    };
    os.starting.on(look);
    os.files.on(look);
    look();
  }

  function begin() {
    if (typeof document === 'undefined') return;
    sent = document.getElementById('stack-page');
    os.desktop.screen('stack', { title: 'Stack', about: 'What we make, and how it fits together', icon: iconFrom(html), draw });
    if (sent) watch();
  }

  return { FOLDER, begin };
}
