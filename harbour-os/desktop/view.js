// The surface: which part of it is seen, how large, and Show all. Page: desktop.md and desktop/around.md.
import { slideTo, tidy, anyOverlap, viewOf, GAP } from './place.js';

const LOW = 0.25, HIGH = 3;
export const clampZoom = (zoom) => Math.max(LOW, Math.min(HIGH, zoom));

export function createView(d) {
  let current = { x: 0, y: 0, zoom: 1 };
  let showing = null; // while Show all lasts: { view, places }, places being where windows are seen meanwhile
  let saving = 0, moving = 0;
  const still = { x: 0, y: 0, zoom: 1 };

  const seen = () => (showing ? showing.view : d.compact ? still : current);
  const keep = () => {
    clearTimeout(saving);
    saving = setTimeout(() => d.os.records.setValue('desktop-view', { ...current }), 300);
  };
  const round = (view) => ({ x: Math.round(view.x * 100) / 100, y: Math.round(view.y * 100) / 100, zoom: Math.round(view.zoom * 1000) / 1000 });

  function apply(smooth = false) {
    if (smooth) {
      d.root.classList.add('desktop-gliding');
      clearTimeout(moving);
      moving = setTimeout(() => d.root.classList.remove('desktop-gliding'), 300);
    } else if (moving) {
      clearTimeout(moving);
      moving = 0;
      d.root.classList.remove('desktop-gliding');
    }
    const { x, y, zoom } = seen();
    d.layer.style.transform = `translate(${-x * zoom}px, ${-y * zoom}px) scale(${zoom})`;
    d.back.style.backgroundPosition = `${d.room.left - x * zoom}px ${d.room.top - y * zoom}px`;
    d.back.style.backgroundSize = `${48 * zoom}px ${48 * zoom}px`;
    d.root.classList.toggle('desktop-far', Boolean(showing) || (!d.compact && zoom < 0.75));
    d.root.classList.toggle('desktop-showing', Boolean(showing));
    d.windows?.placeAll();
    d.dock?.drawView();
  }
  function change(to, smooth) {
    const next = { ...seen(), ...to };
    next.zoom = showing ? next.zoom : clampZoom(next.zoom);
    if (showing) showing.view = next;
    else if (!d.compact) { current = round(next); keep(); }
    apply(smooth);
  }

  const view = {
    seen,
    get showing() { return Boolean(showing); },
    get places() { return showing?.places; },
    apply,
    change,
    load() {
      const saved = d.os.records.value('desktop-view');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && saved.zoom > 0) current = { x: saved.x, y: saved.y, zoom: clampZoom(saved.zoom) };
      apply();
    },
    /** The whole screen above the dock, in the desktop's own measure. */
    whole() {
      const { x, y, zoom } = seen();
      return { x, y, width: d.room.width / zoom, height: d.room.height / zoom };
    },
    /** From a point in the tab to one on the desktop. */
    toDesktop(px, py) {
      const { x, y, zoom } = seen();
      return { x: x + (px - d.room.left) / zoom, y: y + (py - d.room.top) / zoom };
    },
    /** Zooms around a point of the tab. */
    zoom(zoom, px = d.room.left + d.room.width / 2, py = d.room.top + d.room.height / 2, smooth = false) {
      if (d.compact && !showing) return;
      const now = seen();
      const to = Math.max(Math.min(LOW, now.zoom), Math.min(HIGH, zoom));
      const at = view.toDesktop(px, py);
      change({ zoom: to, x: at.x - (px - d.room.left) / to, y: at.y - (py - d.room.top) / to }, smooth);
    },
    pan(dx, dy) {
      const now = seen();
      if (d.compact && !showing) return;
      change({ x: now.x - dx / now.zoom, y: now.y - dy / now.zoom });
    },
    /** Moves until a place is in sight. `full`: at 100% if it is small now. */
    toPlace(place, { smooth = true, full = true } = {}) {
      if (d.compact) return;
      if (full && current.zoom < 0.75) {
        current = { ...current, zoom: 1 };
        const space = d.space();
        const shift = { x: space.x - current.x, y: space.y - current.y };
        const by = { x: Math.max(GAP, (space.width - place.width) / 2), y: Math.max(GAP, (space.height - place.height) / 2) };
        current = round({ zoom: 1, x: place.x - by.x - shift.x, y: place.y - by.y - shift.y });
      } else {
        const by = slideTo(place, d.space());
        if (!by.x && !by.y) return;
        current = round({ ...current, x: current.x + by.x, y: current.y + by.y });
      }
      keep();
      apply(smooth);
    },
    /** To 100%, around the middle of what is seen, if it is small now. */
    ready() {
      if (showing) view.end({ smooth: false });
      if (!d.compact && current.zoom < 0.75) view.zoom(1);
    },
    showAll() {
      // Sizes are those of the desktop itself, also when Show all is on already, as when the tab changes. A maximised
      // window is shown as large as it is on the screen at 100%, so that all go by one zoom.
      const all = d.windows.shown().map((one) => ({ id: one.id, ...(one.size === 'maximised' && !d.compact
        ? { x: current.x, y: current.y, width: d.room.width, height: d.room.height, scale: 1 } : d.windows.standing(one)) }));
      if (!all.length) return void view.end();
      const places = new Map(all.map((one) => [one.id, one]));
      let view_ = viewOf(all, d.room);
      if (anyOverlap(all) || view_.zoom < LOW) {
        for (const { id, x, y } of tidy(all, { ...d.room, x: current.x, y: current.y })) places.set(id, { ...places.get(id), x, y });
        view_ = viewOf([...places.values()], d.room);
      }
      // Never smaller than one can zoom. What is then out of sight is reached by moving the desktop.
      if (view_.zoom < LOW) view_ = viewOf([...places.values()], d.room, 40, LOW);
      showing = { view: view_, places };
      apply(true);
    },
    end({ smooth = true } = {}) {
      if (!showing) return false;
      showing = null;
      apply(smooth);
      return true;
    },
  };
  return view;
}
