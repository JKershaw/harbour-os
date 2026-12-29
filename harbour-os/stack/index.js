// canon/harbour-os/apps/stack.md and canon/parts.md, "stack": the screen `stack`, and at /stack what happens between the
// page that fills the tab and the desktop behind it.
import './page.js';
import markup from './page.html';
import { SIGN } from './sign.js';

export function create(os) {
  const page = globalThis.harbourStack;
  // The page that the server sent, which is only there at /stack.
  let element = document.getElementById('stack-page');
  const sent = element !== null;
  /** The body of Stack's window, while it is open. */
  let slot = null;
  let ready = false;
  /** Counts the presses, so that a movement that a later press overtook stops. */
  let turn = 0;

  const mine = () => os.records.all('windows').find((window) => window.shows.screen === 'stack');
  const act = (name, input) => os.controls.do(name, input, { by: 'person' });

  /** Puts the page into its window, where it was scrolled to. */
  function dock() {
    if (!slot || !element || element.parentNode === slot) return;
    const top = element.querySelector('.stack-scroll').scrollTop;
    page.full();
    element.classList.add('stack-inwindow');
    slot.append(element);
    element.querySelector('.stack-scroll').scrollTop = top;
  }

  /** At /stack the page stays where it is until the person has put it away or made it a window. */
  const held = () => sent && !element.classList.contains('stack-inwindow') && (page.wanted === 'full' || !ready);

  function draw(into) {
    if (!element) {
      const made = document.createElement('template');
      made.innerHTML = markup;
      element = made.content.firstElementChild;
      element.classList.add('stack-inwindow');
      page.wire(element);
    }
    slot = into;
    // While it moves, `apply` docks it when it has arrived.
    if (!held() && !element.classList.contains('stack-windowed')) dock();
    return () => {
      if (slot !== into) return;
      slot = null;
      if (element.parentNode === into) element.remove();
    };
  }

  /** Stack's window, opened if it isn't there, at the drawing's place if it is new. */
  async function open() {
    const answer = await act('open', { screen: 'stack' });
    if (!answer.ok) return null;
    const id = answer.window;
    if (!answer.was_open && !page.phone()) {
      const at = await act('view', {});
      const rect = page.rect();
      const zoom = at.zoom || 1;
      await act('arrange', { window: id, x: Math.round((at.x || 0) + rect.left / zoom), y: Math.round((at.y || 0) + rect.top / zoom), width: Math.round(rect.width / zoom), height: Math.round(rect.height / zoom) });
    }
    return id;
  }
  /** Stack's window as it was last seen, so that one sees it being put away. */
  let last = null;

  /** Out of the way: into the dock, or on a phone home, where it stays open among the apps. */
  async function minimise(id) {
    if (page.phone()) os.desktop.home();
    else await act('arrange', { window: id, size: 'minimised' });
  }

  /** Whoever has nothing else open gets the list of apps, which on a phone is the home screen itself. */
  function offer() {
    if (page.phone() || os.records.all('windows').some((window) => window.shows.screen !== 'stack')) return;
    os.desktop.home();
  }

  /** What the person wants of the page, done with the desktop. */
  async function apply(what) {
    const now = ++turn;
    if (what === 'closed') {
      const there = mine();
      if (there) await act('close', { window: there.id });
      else offer();
      await page.away();
      if (now === turn) element.classList.add('stack-gone');
      return;
    }
    let id = mine()?.id;
    if (!id || what === 'window') {
      id = await open();
      if (!id) return;
    }
    if (now !== turn) return;
    if (what === 'window' && os.records.get('windows', id)?.size === 'minimised') await act('arrange', { window: id, size: 'normal' });
    // Made large before there was a desktop: it stays large in it.
    if (what === 'window' && element.getAttribute('data-large') === 'yes') await act('arrange', { window: id, size: 'maximised' });
    if (what === 'min') {
      const wasThere = os.records.get('windows', id)?.size === 'minimised';
      await minimise(id);
      // A phone that goes home changes no record, so nothing else would say it.
      if (wasThere) offer();
      // A window that was only just made has the page already, and is minimised with it.
      if (element.classList.contains('stack-inwindow')) return;
      await page.away();
      if (now === turn) dock();
      return;
    }
    await settle(id, now);
  }

  /** The page goes to where its window is, and into it. */
  async function settle(id, now) {
    // A window that has just come is still growing into its place.
    await new Promise((done) => setTimeout(done, 250));
    let box = os.desktop.element(id)?.getBoundingClientRect();
    // It may have been left where nobody sees it now. Then the desktop goes there first.
    if (box?.width && (box.right < 40 || box.bottom < 40 || box.left > innerWidth - 40 || box.top > innerHeight - 40)) {
      await act('view', { window: id });
      box = os.desktop.element(id)?.getBoundingClientRect();
    }
    if (now !== turn) return;
    if (box?.width) await page.move({ left: box.left, top: box.top, width: box.width, height: box.height });
    if (now === turn) dock();
  }

  /** Whether the page still fills the tab, with the desktop out of sight behind it. */
  const filling = () => sent && ready && page.wanted === 'full' && !element.classList.contains('stack-inwindow');
  /** What of a window can be seen on the desktop, by its `id`, so that a page that has loaded doesn't count as a change. */
  const places = new Map();
  /** Whether a window came, went or moved while the page filled the tab. */
  let stirred = false;

  /** An AI or a script did something with the windows: what it did is to be seen. */
  async function makeRoom() {
    if (!filling()) return;
    stirred = false;
    const now = ++turn;
    const there = mine();
    page.wanted = !there ? 'closed' : there.size === 'minimised' ? 'min' : 'window';
    if (page.wanted === 'window') {
      if (page.phone()) dock();
      else await settle(there.id, now);
      return;
    }
    await page.away();
    if (now !== turn) return;
    if (there) dock();
    else element.classList.add('stack-gone');
  }

  function noticed({ kind, id, record }) {
    if (kind === 'windows') {
      const place = record && JSON.stringify([record.layer, record.size, record.x, record.y, record.width, record.height]);
      if (places.get(id) !== place) stirred = true;
      if (record) places.set(id, place);
      else places.delete(id);
    }
    // Controls writes this line when the action is done (canon/parts.md, "records").
    if (kind === 'activity' && record?.type === 'action' && record.from.by !== 'person' && stirred && filling()) setTimeout(makeRoom);
  }

  async function becameReady() {
    ready = true;
    const there = mine();
    if (there) last = { id: there.id, size: there.size };
    if (!sent || element.classList.contains('stack-inwindow')) return;
    if (page.wanted !== 'full') return apply(page.wanted);
    // Behind the page: the window is there, in front of what was left last time.
    await open();
    stirred = false;
    return undefined;
  }

  function begin() {
    os.desktop.screen('stack', { title: 'Stack', about: 'What this computer is', icon: SIGN, draw });
    page.view = () => (ready ? os.desktop.layout?.().now : null);
    page.blocked = () => Boolean(os.starting.state().blocked);
    page.press = (what) => {
      // In its window already: only Look around is left to press.
      if (element.classList.contains('stack-inwindow')) {
        const there = mine();
        if (there) {
          page.say('Stack minimised');
          minimise(there.id);
        }
        return;
      }
      if (ready) apply(what).catch((error) => console.error(error));
      else page.show(what);
    };

    const told = (state) => {
      // Where it can't run, the page stays a page.
      if (state.blocked && sent && !element.classList.contains('stack-inwindow')) {
        page.wanted = 'full';
        page.full();
      }
      if (state.ready && !ready) becameReady().catch((error) => console.error(error));
    };
    os.starting.on(told);

    // Put away by the window's own buttons, or by anybody else.
    os.records.on(({ kind, id, record }) => {
      noticed({ kind, id, record });
      if (kind !== 'windows') return;
      if (record?.shows.screen === 'stack') {
        const went = record.size === 'minimised' && last?.size !== 'minimised';
        last = { id, size: record.size };
        if (went && ready) setTimeout(offer);
      } else if (!record && last?.id === id) {
        last = null;
        if (ready) setTimeout(offer);
      }
    });
  }

  return { begin };
}
