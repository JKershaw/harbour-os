import test from 'node:test';
import assert from 'node:assert/strict';
import { fitSize, freePlace, newPlace, beside, tidy, anyOverlap, viewOf, covered, inOrder, overlap , inSight, inView, shows } from '../place.js';
import { words } from '../dom.js';
import { made } from '../icons.js';

const area = { x: 0, y: 0, width: 1280, height: 744 };
const size = { width: 640, height: 480 };

test('a first window stands in the middle, and fits with 20px to spare', () => {
  assert.deepEqual(freePlace(size, area, []), { x: 320, y: 132, ...size });
  assert.deepEqual(fitSize({ width: 3000, height: 3000 }, area), { width: 1240, height: 704 });
});
test('a window goes where there is room, as near to the middle as it can', () => {
  const other = { id: 'a', x: 20, y: 20, width: 500, height: 480 };
  const place = freePlace(size, area, [other]);
  assert.equal(overlap(place, other), 0);
  assert.ok(place.x < 560);
});
test('one that is covered slides 30px away, so that an edge stays in sight', () => {
  for (let i = 0; i < 200; i++) {
    const other = { id: 'a', x: 320, y: 132, ...size };
    const { place, moves } = newPlace(size, area, [other]);
    assert.equal(moves.length, 1);
    const [to] = moves;
    assert.ok(Math.abs(Math.hypot(to.x - 320, to.y - 132) - 30) < 1.5);
    assert.ok(to.y < 132, 'upwards while there is room');
    assert.ok(covered(place, { ...other, ...to }) < 1);
  }
});
test('beside the Assistant, the title bar of the lower one stays in sight', () => {
  const small = { x: 0, y: 0, width: 880, height: 744 };
  const { place, moves } = newPlace(size, small, [{ id: 'a', x: 120, y: 132, ...size }], { titles: true });
  const lower = moves.find((move) => move.id === 'a')?.y ?? 132;
  assert.ok(place.y >= lower + 32, `${place.y} ${lower}`);
  assert.ok(place.y + place.height <= 744);
});
test('an extra page stands beside its main window on a laptop, narrower if need be', () => {
  const main = { x: 320, y: 132, ...size };
  const { place, slide } = beside(main, size, area, []);
  assert.equal(overlap(place, main), 0);
  assert.ok(place.width >= 480 && place.width <= 640);
  const seen = { ...area, x: slide.x, y: slide.y };
  for (const one of [main, place]) assert.ok(one.x >= seen.x && one.x + one.width <= seen.x + seen.width);
  assert.equal(beside(main, size, { ...area, width: 1000 }, []), null);
});
test('tidy up: nothing covers another, and the order stays', () => {
  const windows = Array.from({ length: 7 }, (_, i) => ({ id: `w${i}`, x: 40 * i, y: 300 * (i % 2), width: 400 + 60 * i, height: 300 + 20 * i }));
  const places = tidy(windows, area).map((one) => ({ ...windows.find((win) => win.id === one.id), ...one }));
  assert.equal(anyOverlap(places), false);
  assert.deepEqual(places.map((one) => one.id), inOrder(windows).map((one) => one.id));
  const view = viewOf(places, area);
  assert.ok(view.zoom <= 1);
  for (const one of places) assert.ok((one.x - view.x) * view.zoom >= 39.9 && (one.x + one.width - view.x) * view.zoom <= 1240.1);
});
test('words are split as a shell does', () => assert.deepEqual(words('--port 80 "two words" a\\ b \'c d\' ""'), ['--port', '80', 'two words', 'a b', 'c d', '']));
test('no two made icons are the same', () => {
  const all = [...made(Array.from({ length: 200 }, (_, i) => ({ id: `app${i}`, name: 'Same name' }))).values()].map((one) => JSON.stringify(one));
  assert.equal(new Set(all).size, 200);
});

test('with many windows over one another, each keeps an edge in sight as long as there is room', () => {
  const area = { x: 0, y: 0, width: 1280, height: 744 };
  for (let run = 0; run < 20; run++) {
    let at = []; // from the top one down
    for (let i = 0; i < 16; i++) {
      const { place, moves } = newPlace({ width: 640, height: 480 }, area, at);
      const was = inView(at, area);
      for (const move of moves) Object.assign(at.find((one) => one.id === move.id), { x: move.x, y: move.y });
      for (const move of inSight(place, at, area, was)) Object.assign(at.find((one) => one.id === move.id), { x: move.x, y: move.y });
      at = [{ id: i, ...place }, ...at];
      at.forEach((one, n) => assert.ok(shows(one, at.slice(0, n), area), `run ${run}: window ${one.id} of ${i + 1} is hidden`));
    }
  }
});
