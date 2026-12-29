// Small panels and menus that open over everything, and holding a finger. Page: desktop/dock.md and desktop/touch.md.
import { h } from './dom.js';

export function createPopups(d) {
  const open = []; // the last one is on top

  /**
   * Opens a panel at a point: { x, y, below }. `below` true opens it downwards, a number is where "below" begins
   * when `y` is where "above" ends, false opens it upwards, and without it it goes where there is room.
   */
  function popup(element, { at, anchor, focus = true, onClose, above = false, top: atTop = false } = {}) {
    const back = document.activeElement;
    // What opened under a finger that is held isn't pressed when the finger is lifted: a press has to begin in here.
    let begun = false;
    element.addEventListener('pointerdown', () => { begun = true; }, true);
    element.addEventListener('click', (event) => {
      if (!begun && event.detail !== 0) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, true);
    element.addEventListener('contextmenu', (event) => { if (!event.target.closest('input')) event.preventDefault(); });
    element.classList.add('desktop-popup');
    d.over.append(element);
    d.views?.hush(); // something is opened: what was said about the view goes
    const entry = { element, anchor, close };
    let closed = false;
    function close({ keepFocus = false } = {}) {
      if (closed) return;
      closed = true;
      const index = open.indexOf(entry);
      for (const later of open.splice(index).slice(1)) later.close({ keepFocus: true });
      const had = element.contains(document.activeElement) || document.activeElement === document.body;
      element.remove();
      watch.disconnect();
      if (had && !keepFocus && back?.isConnected) back.focus({ preventScroll: true });
      onClose?.();
      d.views?.soon();
    }
    const from = anchor?.getBoundingClientRect();
    function place() {
      const width = element.offsetWidth, height = element.offsetHeight;
      const left = d.room.left + 8, right = d.room.left + d.room.width - 8;
      const top = d.room.top + 8, bottom = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height - 8 : window.innerHeight - 8;
      let x = at?.x ?? from.left + from.width / 2 - width / 2;
      let y;
      if (atTop) { y = top; x = d.room.left + (d.room.width - width) / 2; }
      else if (above) y = d.room.top + d.room.height - 8 - height;
      else {
        const down = typeof at.below === 'number' ? at.below : at.y;
        const canDown = down + height <= bottom, canUp = at.y - height >= top;
        y = (at.below !== false && canDown) || !canUp ? down : at.y - height;
        if (typeof at.below === 'number' && at.below < at.y) y = canUp || !canDown ? Math.min(at.below, at.y) - height : at.y;
      }
      x = Math.max(left, Math.min(x, right - width));
      y = Math.max(top, Math.min(y, bottom - height));
      element.style.left = `${Math.round(x)}px`;
      element.style.top = `${Math.round(y)}px`;
    }
    place();
    // What arrives later finds its place below the buttons: only a panel above the dock moves with its height.
    let settled = false;
    const watch = new ResizeObserver(() => { if (above || !settled) place(); settled = true; });
    watch.observe(element);
    open.push(entry);
    d.views?.soon();
    // The first button that is there to be pressed: a hidden one can't take the keyboard.
    const first = () => [...element.querySelectorAll('button:not(:disabled)')].find((one) => !one.closest('[hidden]'));
    if (focus) (element.querySelector('[autofocus]') ?? first())?.focus({ preventScroll: true });
    return { element, close, place, get closed() { return closed; } };
  }

  const closeAll = (options) => { if (open.length) open[0].close(options); };
  window.addEventListener('pointerdown', (event) => {
    for (const entry of [...open].reverse()) {
      if (entry.element.contains(event.target) || entry.anchor?.contains(event.target)) return;
      entry.close({ keepFocus: true });
    }
  }, true);
  window.addEventListener('blur', () => { if (document.activeElement?.tagName === 'IFRAME') closeAll({ keepFocus: true }); });
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !open.length) return;
    event.preventDefault();
    event.stopPropagation();
    open.at(-1).close();
  }, true);

  /** A menu. Items are { text, press, off, note, danger } or null for a line. */
  function menu(items, at, { title, again } = {}) {
    const list = h('div.desktop-menu', { role: 'menu', 'aria-label': title ?? 'Menu' });
    const draw = (all) => {
      const had = document.activeElement?.dataset?.key;
      const button = (item) => h(`button${item.danger ? '.danger' : ''}`, {
        role: item.on === undefined ? 'menuitem' : 'menuitemcheckbox', disabled: item.off, data: { key: item.key ?? item.text, ...(item.person && { person: '' }) },
        ...(item.on !== undefined && { 'aria-checked': String(item.on) }), ...(item.label && { 'aria-label': item.label, title: item.label }),
        onclick: () => { if (item.stay) item.press(panel); else { panel.close(); item.press(); } },
      }, item.text);
      list.replaceChildren(...all.map((item) => {
        if (!item) return h('hr');
        if (item.note) return h('p.muted', {}, item.note);
        if (item.row) return h('div.desktop-menu-row', { role: 'group' }, item.row.map(button));
        return button(item);
      }));
      if (had) list.querySelector(`[data-key="${CSS.escape(had)}"]:not(:disabled)`)?.focus();
    };
    draw(items);
    list.addEventListener('keydown', (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step || event.target.tagName === 'INPUT') return;
      event.preventDefault();
      const all = [...list.querySelectorAll('button:not(:disabled)')];
      all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
    });
    const panel = popup(list, { at });
    panel.draw = draw;
    panel.again = again; // what the menu says now, for items that stay
    return panel;
  }

  return { popup, menu, closeAll, closeTop: () => open.at(-1)?.close(), get count() { return open.length; }, get open() { return open.length > 0; } };
}

/**
 * A right click, holding a finger, or the menu key on an element. Lifting the finger afterwards does nothing.
 * `fn({ x, y }, event)`
 */
export function onHold(element, fn) {
  let timer = 0, from = null, held = 0;
  const forget = () => { clearTimeout(timer); timer = 0; from = null; };
  element.addEventListener('pointerdown', (event) => {
    forget();
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    from = { x: event.clientX, y: event.clientY };
    const { target } = event;
    timer = setTimeout(() => { held = performance.now(); const at = from; timer = 0; lift(); fn(at, { target }); }, 500);
  });
  // The click that follows a lifted finger belongs to nobody, however late it comes.
  const lift = () => {
    const stop = (event) => { if (event.detail !== 0) { event.preventDefault(); event.stopImmediatePropagation(); } };
    window.addEventListener('click', stop, true);
    window.addEventListener('pointerdown', () => window.removeEventListener('click', stop, true), { capture: true, once: true });
  };
  element.addEventListener('pointermove', (event) => { if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10) forget(); });
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(kind, forget);
  element.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (performance.now() - held < 2000 && event.pointerType === 'touch') return;
    const touch = event.pointerType === 'touch' || from;
    if (touch) { held = performance.now(); lift(); }
    forget();
    const box = event.target.getBoundingClientRect();
    fn(event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.top }, event);
  });
}
