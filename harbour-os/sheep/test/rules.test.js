// The rules of the game, without a screen. Built from canon/harbour-os/apps/sheep.md.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advise, createLessons } from '../public/game/advice.js';
import { addDay, cleanBest, cleanLetters, cleanRemembered, placeFor, showTime } from '../public/game/best.js';
import { dogs } from '../public/game/dogs.js';
import { allFields, fields, openFields, sheepIn } from '../public/game/fields.js';
import { choose, groupsOf, middleOf } from '../public/game/groups.js';
import { AWAY, chance, COME_BYE, createRound, GRASS, groupOf, homeCount, step, STEP, WALK_UP } from '../public/game/round.js';

const start = (field = fields[0], dog = dogs[0], seed = 1) => createRound({ field, dog, random: chance(seed) });
const go = (round, order, seconds) => { for (let t = 0; t < seconds; t += STEP) step(round, order); };

/** A shepherd who does what helps, and needs a third of a second to see it. */
function play(round, watch = () => {}) {
  let whistle = null;
  for (let i = 0; !['won', 'dark'].includes(round.state) && i < 60 * 400; i += 1) {
    if (i % 18 === 0) {
      const right = advise(round, whistle);
      whistle = whistle && right !== whistle ? null : right;
    }
    step(round, { whistle });
    watch();
  }
  return round;
}

test('every field can be won with every dog, and the dog never runs into the pen', () => {
  for (const field of allFields) {
    for (const dog of dogs) {
      const won = [1, 2, 3, 4].filter((seed) => {
        const round = start(field, dog, seed);
        play(round, () => assert.ok(round.dog.x < GRASS.right && round.dog.x > GRASS.left));
        return round.state === 'won';
      });
      assert.ok(won.length >= 3, `${field.name} with the ${dog.name}: ${won.length} of 4`);
    }
  }
});

test('Come-bye is clockwise on the screen, Away to me the other way', () => {
  for (const [whistle, sign] of [[COME_BYE, 1], [AWAY, -1]]) {
    for (const dog of dogs) {
      const round = start(openFields[0], dog);
      go(round, { whistle }, 0.6);
      let turned = 0;
      let before = null;
      for (let i = 0; i < 90; i += 1) {
        step(round, { whistle });
        const middle = middleOf(groupOf(round));
        const now = Math.atan2(round.dog.y - middle.y, round.dog.x - middle.x);
        if (before !== null) turned += Math.atan2(Math.sin(now - before), Math.cos(now - before));
        before = now;
      }
      assert.ok(turned * sign > 1, `${dog.name}, ${whistle}: ${turned}`);
    }
  }
});

test('Walk up goes towards them, and letting go makes the dog lie down', () => {
  const round = start();
  const far = () => { const m = middleOf(groupOf(round)); return Math.hypot(m.x - round.dog.x, m.y - round.dog.y); };
  const before = far();
  go(round, { whistle: WALK_UP }, 1);
  assert.ok(far() < before - 10);
  assert.equal(round.dog.lies, false);
  go(round, {}, 1.2);
  assert.equal(round.dog.lies, true);
});

test('the Kelpie runs on furthest after letting go', () => {
  const run = dogs.map((dog) => {
    const round = start(openFields[0], dog);
    go(round, { way: { x: -1, y: 0 } }, 0.8);
    const from = round.dog.x;
    go(round, {}, 2);
    return from - round.dog.x;
  });
  assert.ok(run[2] > run[0] * 1.8 && run[0] > run[1], run.join(' '));
});

test('the dog works on the largest group, and chooses again after a second and a half', () => {
  const at = (x, y, id) => ({ x, y, id });
  const groups = groupsOf([at(0, 0), at(20, 0), at(200, 0), at(220, 0), at(240, 0)]);
  assert.deepEqual(groups.map((group) => group.length), [2, 3]);
  assert.equal(choose(groups, { x: 0, y: 0 }).length, 3);

  const round = start(fields[1]);
  go(round, { whistle: WALK_UP }, 0.1);
  // Two are put together far away from the one it is busy with.
  round.sheep.forEach((one, i) => Object.assign(one, i ? { x: 40 + i * 9, y: 170 } : { x: 200, y: 180 }));
  round.group = new Set([0]);
  go(round, {}, 1.3);
  assert.deepEqual([...round.group], [0]);
  go(round, {}, 0.4);
  assert.equal(round.group.has(0), false);
  assert.equal(round.group.size, 4);
});

test('the clock waits for the first whistle, and then it gets dark', () => {
  const round = start();
  go(round, {}, 200);
  assert.equal(round.state, 'ready');
  assert.equal(homeCount(round), 0);
  go(round, { whistle: COME_BYE }, 0.1);
  go(round, {}, 151);
  assert.equal(round.state, 'dark');
  const open = start(openFields[0]);
  go(open, { whistle: COME_BYE }, 0.1);
  go(open, {}, 400);
  assert.notEqual(open.state, 'dark');
});

test('the first field teaches one whistle at a time, each when it helps', () => {
  const round = start();
  const lessons = createLessons();
  const taught = [];
  let held = null;
  for (let i = 0; i < 60 * 60 && round.state !== 'won'; i += 1) {
    const lesson = lessons.next(round, held, STEP);
    if (lesson && taught.at(-1) !== lesson.text) taught.push(lesson.text);
    if (i % 20 === 0) {
      const right = advise(round, held);
      if (!held && lesson?.whistle) assert.equal(lesson.whistle, right);
      held = held && right !== held ? null : right;
    }
    step(round, { whistle: held });
  }
  assert.match(taught[0], /Come-bye/);
  assert.match(taught[1], /Let go/);
  assert.match(taught[2], /Walk up/);
  assert.equal(new Set(taught).size, taught.length, `each only once: ${taught.join(' | ')}`);
});

test('the open field has 5, 7, 10 or 15 sheep', () => {
  assert.deepEqual(openFields.map(sheepIn), [5, 7, 10, 15]);
});

test('five days are kept, the fastest first, and an equal one goes behind', () => {
  let best = cleanBest(null);
  const day = (letters, seconds) => ({ letters, seconds, dog: 'corgi', on: '' });
  for (const [letters, seconds] of [['AAA', 30], ['BBB', 20], ['CCC', 40], ['DDD', 20], ['EEE', 50]]) ({ best } = addDay(best, 'whistle', 'first-field', day(letters, seconds)));
  assert.deepEqual(best.whistle['first-field'].map((one) => one.letters), ['BBB', 'DDD', 'AAA', 'CCC', 'EEE']);
  assert.equal(placeFor(best, 'whistle', 'first-field', 60), 0);
  assert.equal(placeFor(best, 'lead', 'first-field', 60), 1);
  assert.equal(addDay(best, 'whistle', 'first-field', day('FFF', 10)).best.whistle['first-field'].length, 5);
  assert.throws(() => addDay(best, 'whistle', '__proto__', day('FFF', 10)));
});

test('what comes from a file or a page is cleaned', () => {
  assert.equal(cleanLetters('jöe'), 'JÖE');
  assert.equal(cleanLetters('ab'), '');
  assert.equal(cleanLetters('<b>x'), '');
  assert.deepEqual(cleanBest({ whistle: { 'first-field': [{ letters: 'ABC', dog: 'cat', seconds: 3 }, null], other: [1] } }), { whistle: { 'first-field': [] }, lead: {} });
  assert.deepEqual(cleanRemembered({ reached: 99, dog: 'wolf', sound: false }), { sound: false, dog: 'collie', mode: 'whistle', letters: '', field: '', reached: fields.length });
  assert.equal(showTime(72.34), '1:12.3');
  assert.equal(showTime(59.96), '1:00.0');
});

test('the style uses only colours that have a name', () => {
  const style = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const names = new Set([...style.matchAll(/^\s+(--[\w-]+):/gm)].map(([, name]) => name).concat('--gone'));
  for (const [, name] of style.matchAll(/var\((--[\w-]+)/g)) assert.ok(names.has(name), name);
});

test('every file says which page it was built from', () => {
  const root = new URL('../', import.meta.url);
  const all = ['', 'public/', 'public/game/', 'public/view/'].flatMap((folder) => readdirSync(new URL(folder, root)).filter((name) => /\.(js|css)$/.test(name)).map((name) => folder + name));
  for (const name of all) assert.match(readFileSync(new URL(name, root), 'utf8').slice(0, 500), /canon\/harbour-os/, name);
});
