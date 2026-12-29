// Where windows go. Only sums, so that it can be tried without a browser. Page: desktop/windows.md and desktop/around.md.
// A place is { x, y, width, height }, in the desktop's own measure.

export const GAP = 20;
export const SMALLEST = { width: 200, height: 150 };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export const overlap = (a, b) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
/** How much of `under` is hidden by `over`, from 0 to 1. */
export const covered = (over, under) => overlap(over, under) / (under.width * under.height || 1);
const within = (a, area) => a.x >= area.x - 0.5 && a.y >= area.y - 0.5
  && a.x + a.width <= area.x + area.width + 0.5 && a.y + a.height <= area.y + area.height + 0.5;
export const shrink = (area, by) => ({ x: area.x + by, y: area.y + by, width: area.width - 2 * by, height: area.height - 2 * by });

/** The size that was asked for, made to fit the area with 20px to spare. */
export function fitSize(size, area) {
  return {
    width: Math.round(Math.max(SMALLEST.width, Math.min(size.width, area.width - 2 * GAP))),
    height: Math.round(Math.max(SMALLEST.height, Math.min(size.height, area.height - 2 * GAP))),
  };
}

export const middle = (size, area) => ({
  x: Math.round(area.x + (area.width - size.width) / 2),
  y: Math.round(area.y + (area.height - size.height) / 2),
  ...size,
});

/** The free place nearest to the middle of the area, or null if there is none. */
export function freePlace(size, area, others, gap = GAP) {
  const room = shrink(area, Math.min(gap, (area.width - size.width) / 2, (area.height - size.height) / 2));
  const best = middle(size, area);
  const near = 12;
  const xs = [best.x, room.x, room.x + room.width - size.width];
  const ys = [best.y, room.y, room.y + room.height - size.height];
  for (const other of others) {
    xs.push(other.x + other.width + near, other.x - near - size.width);
    ys.push(other.y + other.height + near, other.y - near - size.height);
  }
  let found = null, distance = Infinity;
  for (const x of xs) for (const y of ys) {
    const place = { x: Math.round(x), y: Math.round(y), ...size };
    const far = Math.hypot(x - best.x, y - best.y);
    if (far < distance && within(place, room) && !others.some((other) => overlap(place, other) > 0)) [found, distance] = [place, far];
  }
  return found;
}

/**
 * A place for a new window. `titles`: keep the title bar of what lies under it in sight, as beside the Assistant.
 * @returns {{ place, moves: { id, x, y }[] }} `moves` are the windows that make room, so that an edge of them stays in sight
 */
export function newPlace(size, area, others, { titles = false, random = Math.random } = {}) {
  const free = freePlace(size, area, others);
  if (free) return { place: free, moves: [] };
  const place = middle(size, area);
  const moves = [];
  if (titles) {
    const under = others.filter((other) => overlap(place, other) > 0).sort((a, b) => b.y - a.y);
    for (const other of under) {
      const hides = place.y < other.y + 36 && place.y + place.height > other.y;
      if (!hides) continue;
      const lower = other.y + 36;
      if (lower + place.height <= area.y + area.height) place.y = lower;
      else moves.push({ id: other.id, x: other.x, y: Math.max(area.y, place.y - 36) });
    }
    if (moves.some((move) => move.y + 36 > place.y)) place.y = Math.min(area.y + area.height - place.height, area.y + 36);
  }
  for (const other of others) {
    if (moves.some((move) => move.id === other.id)) continue;
    if (covered(place, other) >= 0.6) moves.push({ id: other.id, ...aside(other, place, area, random) });
  }
  return { place, moves };
}

/** 30px away in a random upward direction, or another way if there is no room. An edge has to stay in sight. */
export function aside(under, over, area, random = Math.random) {
  const step = (angle) => ({ x: Math.round(under.x + 30 * Math.cos(angle)), y: Math.round(under.y - 30 * Math.sin(angle)) });
  const good = (to) => {
    const place = { ...under, ...to };
    const edge = Math.max(over.x - place.x, over.y - place.y, place.x + place.width - over.x - over.width, place.y + place.height - over.y - over.height);
    return edge >= 12 && place.x >= area.x && place.y >= area.y && place.x + place.width <= area.x + area.width && place.y + place.height <= area.y + area.height;
  };
  for (let i = 0; i < 12; i++) {
    const to = step(Math.PI * (0.15 + 0.7 * random()));
    if (good(to)) return to;
  }
  for (let i = 0; i < 24; i++) {
    const to = step((Math.PI * i) / 12);
    if (good(to)) return to;
  }
  return step(Math.PI * (0.25 + 0.5 * random()));
}

const EDGE = 12, LONG = 30; // what counts as an edge in sight

/** What is left of a place when another one lies on it, as places. */
const without = (a, b) => {
  if (overlap(a, b) <= 0) return [a];
  const top = Math.max(a.y, b.y), bottom = Math.min(a.y + a.height, b.y + b.height);
  return [
    { x: a.x, y: a.y, width: a.width, height: b.y - a.y },
    { x: a.x, y: b.y + b.height, width: a.width, height: a.y + a.height - b.y - b.height },
    { x: a.x, y: top, width: b.x - a.x, height: bottom - top },
    { x: b.x + b.width, y: top, width: a.x + a.width - b.x - b.width, height: bottom - top },
  ].filter((one) => one.width > 0 && one.height > 0);
};
/** What is left of these pieces when a place lies on them. */
const cut = (pieces, over) => pieces.flatMap((piece) => without(piece, over));
/** The pieces that lie both in `a` and in one of `pieces`. */
const within_ = (pieces, a) => {
  const found = [];
  for (const b of pieces) {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const width = Math.min(a.x + a.width, b.x + b.width) - x, height = Math.min(a.y + a.height, b.y + b.height) - y;
    if (width > 0 && height > 0) found.push({ x, y, width, height });
  }
  return found;
};
const isEdge = (one) => Math.min(one.width, one.height) >= EDGE && Math.max(one.width, one.height) >= LONG;
/** Whether a piece of this place can be seen on the screen `area` under all that lies on it. */
export const shows = (place, over, area) => over.reduce(cut, within_([area], place)).some(isEdge);
/** The `id`s of those that can be seen, of windows listed from the top one down. */
export function inView(stack, area) {
  let free = [area];
  const found = new Set();
  for (const one of stack) {
    if (within_(free, one).some(isEdge)) found.add(one.id);
    free = cut(free, one);
  }
  return found;
}

/**
 * A new window comes at `place` over `under`, listed from the top one down. Those that could be seen before, `was`, and now
 * couldn't, by it and by each other, move to where an edge of them shows. Of the places for that it is one that takes
 * little of what is still free, so that there is room for those below, and near where it was. Gives { id, x, y } for each
 * that moves. Where there is no room, it stays.
 */
export function inSight(place, under, area, was = inView(under, area)) {
  let free = cut([area], place);
  const moves = [];
  for (const one of under) {
    let now = one;
    if (was.has(one.id) && !within_(free, one).some(isEdge)) {
      // Where an edge of it can begin: at the sides of what is free, and at the sides of the screen.
      const places = (from, size, start, length) => {
        const all = new Set();
        for (const piece of free) for (const at of [piece[from], piece[from] + EDGE - one[size], piece[from] + piece[size] - EDGE, piece[from] + piece[size] - one[size]]) {
          all.add(Math.round(Math.max(start, Math.min(at, start + length - one[size]))));
        }
        return all;
      };
      let best = Infinity;
      const ys = places('y', 'height', area.y, area.height);
      for (const x of places('x', 'width', area.x, area.width)) for (const y of ys) {
        const there = { ...one, x, y };
        const far = 20 * Math.hypot(x - one.x, y - one.y);
        if (far >= best) continue;
        const seen = within_(free, there);
        if (!seen.some(isEdge)) continue;
        const cost = far + seen.reduce((sum, piece) => sum + piece.width * piece.height, 0);
        if (cost < best) [now, best] = [there, cost];
      }
      if (now !== one) moves.push({ id: one.id, x: now.x, y: now.y });
    }
    free = cut(free, now);
  }
  return moves;
}

/**
 * A place beside a program's main window. The desktop may slide to make both fit, so this also says which part should be seen.
 * @returns {{ place, slide: { x, y } } | null} null if there is no room for two side by side
 */
export function beside(main, want, area, others, gap = 12) {
  const left = area.width - 2 * GAP - gap - main.width;
  const width = Math.min(want.width, left);
  if (width < Math.min(480, want.width)) return null;
  const size = { width: Math.round(width), height: Math.round(Math.min(want.height, area.height - 2 * GAP)) };
  const choices = [];
  for (const x of [main.x + main.width + gap, main.x - gap - size.width]) {
    const y = main.y;
    const place = { x: Math.round(x), y: Math.round(y), ...size };
    const both = { x: Math.min(main.x, place.x), y: Math.min(main.y, y) };
    both.width = Math.max(main.x + main.width, place.x + size.width) - both.x;
    both.height = Math.max(main.y + main.height, y + size.height) - both.y;
    const slide = slideTo(both, area);
    const over = others.reduce((sum, other) => sum + overlap(place, other), 0);
    choices.push({ place, slide, cost: over / 100 + Math.hypot(slide.x, slide.y) });
  }
  choices.sort((a, b) => a.cost - b.cost);
  return choices[0];
}

/** How far the view has to move so that a place is inside it, with room to spare if there is any. */
export function slideTo(place, area, spare = GAP) {
  const one = (start, length, from, size) => {
    const by = clamp((size - length) / 2, 0, spare);
    if (length > size) return start - from;
    if (start < from + by) return start - from - by;
    if (start + length > from + size - by) return start + length - from - size + by;
    return 0;
  };
  return { x: one(place.x, place.width, area.x, area.width), y: one(place.y, place.height, area.y, area.height) };
}

/** The order in which windows stand: rows from the top down, and in a row from the left to the right. */
export function inOrder(windows) {
  const left = [...windows].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  while (left.length) {
    const first = left[0];
    const row = left.filter((one) => one.y < first.y + first.height / 2);
    rows.push(row.sort((a, b) => a.x - b.x || a.y - b.y));
    for (const one of row) left.splice(left.indexOf(one), 1);
  }
  return rows.flat();
}

/** Side by side in rows, none covering another, each with its size. Gives { id, x, y } for each. */
export function tidy(windows, area, gap = 24) {
  const all = inOrder(windows);
  if (!all.length) return [];
  let best = null;
  const widest = Math.max(...all.map((one) => one.width));
  const limits = new Set();
  for (let i = 0; i < all.length; i++) for (let j = i, sum = -gap; j < all.length; j++) { sum += all[j].width + gap; if (sum >= widest) limits.add(sum); }
  for (const limit of limits) {
    const rows = [[]];
    let used = 0;
    for (const one of all) {
      if (used && used + one.width > limit) { rows.push([]); used = 0; }
      rows.at(-1).push(one);
      used += one.width + gap;
    }
    const width = Math.max(...rows.map((row) => row.reduce((sum, one) => sum + one.width + gap, -gap)));
    const height = rows.reduce((sum, row) => sum + Math.max(...row.map((one) => one.height)) + gap, -gap);
    const zoom = Math.min((area.width - 80) / width, (area.height - 80) / height, 1);
    if (!best || zoom > best.zoom + 0.001) best = { zoom, rows, width, height };
  }
  const x0 = Math.round(area.x + (area.width - best.width) / 2);
  let y = Math.round(area.y + (area.height - best.height) / 2);
  const places = [];
  for (const row of best.rows) {
    let x = x0;
    for (const one of row) { places.push({ id: one.id, x: Math.round(x), y }); x += one.width + gap; }
    y += Math.round(Math.max(...row.map((one) => one.height))) + gap;
  }
  return places;
}

export const anyOverlap = (all) => all.some((a, i) => all.slice(i + 1).some((b) => overlap(a, b) > 1));

/** The view that shows all these places, with 40px to spare and never larger than 100%. `size` is of the screen. */
export function viewOf(places, size, spare = 40, least = 0) {
  if (!places.length) return null;
  const x = Math.min(...places.map((one) => one.x)), y = Math.min(...places.map((one) => one.y));
  const width = Math.max(...places.map((one) => one.x + one.width)) - x, height = Math.max(...places.map((one) => one.y + one.height)) - y;
  const zoom = Math.max(least, Math.min(1, (size.width - 2 * spare) / width, (size.height - 2 * spare) / height));
  return { x: x - (size.width / zoom - width) / 2, y: y - (size.height / zoom - height) / 2, zoom };
}

/** What the pointer is near while a window is dragged: 'left', 'right', 'maximised' or null. */
export function edgeAt(x, y, size) {
  if (y <= 3) return 'maximised';
  if (x <= 3) return 'left';
  if (x >= size.width - 4) return 'right';
  return null;
}
