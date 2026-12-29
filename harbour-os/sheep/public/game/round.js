// One round: where the sheep and the dog are, and what they do next. It knows nothing about the screen.
// Built from canon/harbour-os/apps/sheep.md. Distances are in a view 280 by 210, speeds are per second.
import { choose, groupsOf, middleOf } from './groups.js';

export const VIEW = { width: 280, height: 210 };
export const GRASS = { left: 8, top: 16, right: 234, bottom: 200 };
export const PEN = { depth: 38, half: 30 };
export const GATE_HALF = 18;
export const STREAM_HALF = 9;
export const FORD_HALF = 20;
export const REST = 1.5;
export const STEP = 1 / 60;

export const COME_BYE = 'come-bye';
export const AWAY = 'away-to-me';
export const WALK_UP = 'walk-up';

/** The middle of the stream at a height, because it bends a little. */
export const streamAt = (stream, y) => stream.x + 7 * Math.sin(y / 34 + 1);

/** A pretend chance that gives the same numbers for the same seed. */
export function chance(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {{ field: import('./fields.js').Field, dog: object, random?: () => number }} given
 * `state` is `ready` until the dog first moves, then `going`, then `won` or `dark`.
 */
export function createRound({ field, dog, random = Math.random }) {
  const sheep = [];
  for (const flock of field.flocks) {
    for (let i = 0; i < flock.count; i += 1) {
      const angle = i * 2.4 + random();
      const away = 9 * Math.sqrt(i + 0.3);
      sheep.push({
        id: sheep.length,
        x: flock.x + Math.cos(angle) * away,
        y: flock.y + Math.sin(angle) * away,
        vx: 0,
        vy: 0,
        stubborn: i < (flock.stubborn || 0),
        home: false,
        fear: 0,
        stare: 0,
        heading: random() * Math.PI * 2,
        until: random() * 3,
        walks: false,
        grazes: random() < 0.6,
        spot: null,
      });
    }
  }
  const round = {
    field,
    kind: dog,
    random,
    sheep,
    dog: { x: field.dog.x, y: field.dog.y, vx: 0, vy: 0, lies: true, rested: REST },
    state: 'ready',
    time: 0,
    clock: 0,
    gust: 0,
    group: new Set(),
    ring: null,
    events: [],
  };
  chooseGroup(round);
  return round;
}

export const out = (round) => round.sheep.filter((one) => !one.home);
export const homeCount = (round) => round.sheep.length - out(round).length;

/** The dog takes the largest group that isn't home yet. */
function chooseGroup(round) {
  round.group = new Set(choose(groupsOf(out(round)), round.dog).map((one) => one.id));
}

/** While it works it stays with the same sheep, and with whoever joins them. */
function followGroup(round) {
  const groups = groupsOf(out(round));
  const known = (group) => group.filter((one) => round.group.has(one.id)).length;
  const now = groups.sort((a, b) => known(b) - known(a))[0];
  if (now && known(now)) round.group = new Set(now.map((one) => one.id));
  else chooseGroup(round);
}

export const groupOf = (round) => round.sheep.filter((one) => !one.home && round.group.has(one.id));

/**
 * Moves everything on by a sixtieth of a second.
 * @param {{ whistle?: string|null, to?: {x: number, y: number}|null, way?: {x: number, y: number}|null }} order
 *   a whistle that is held, or, when the dog is led, a place to go to or a direction to run in
 */
export function step(round, order, dt = STEP) {
  round.clock += dt;
  const over = round.state === 'won' || round.state === 'dark';
  const wish = over ? null : wishOf(round, order);
  if (round.state === 'ready' && wish) round.state = 'going';
  if (round.state === 'going') round.time += dt;

  const wind = round.field.wind;
  round.gust = wind && !over ? Math.max(0, Math.sin(round.clock * 0.55 - 1.2)) ** 0.7 : 0;

  moveDog(round, wish, dt);
  for (const one of round.sheep) moveSheep(round, one, dt);
  spread(round);
  for (const one of round.sheep) keepIn(round, one);

  if (!over) followGroup(round);
  round.ring = ringOf(round);
  if (round.state !== 'going') return;
  if (!out(round).length) {
    round.state = 'won';
    round.events.push('won');
  } else if (round.time >= round.field.dark) {
    round.time = round.field.dark;
    round.state = 'dark';
    round.events.push('dark');
  }
}

/** Where the dog wants to be going: a direction with a speed, or null to lie down. */
function wishOf(round, { whistle, to, way }) {
  const { dog, kind } = round;
  if (way && (way.x || way.y)) {
    const long = Math.hypot(way.x, way.y);
    return { x: (way.x / long) * kind.runs, y: (way.y / long) * kind.runs };
  }
  if (to) {
    const goal = inside(to.x, to.y);
    const far = Math.hypot(goal.x - dog.x, goal.y - dog.y);
    return far < 4 ? null : towards(dog, goal, Math.min(kind.runs, 14 + far * 5));
  }
  const group = groupOf(round);
  if (!whistle || !group.length) return null;
  const middle = middleOf(group);

  if (whistle === WALK_UP) {
    const nearest = Math.min(...group.map((one) => Math.hypot(one.x - dog.x, one.y - dog.y)));
    const left = nearest - kind.walksTo;
    // It stands and waits while they are that close, but is still at work.
    if (left <= 0) return { x: 0, y: 0 };
    return towards(dog, middle, Math.min(kind.runs * 0.62, 6 + left * 2.4));
  }

  const size = Math.max(...group.map((one) => Math.hypot(one.x - middle.x, one.y - middle.y)));
  const radius = Math.max(kind.circles, size + kind.circles * 0.62);
  const turn = whistle === COME_BYE ? 1 : -1;
  const angle = Math.atan2(dog.y - middle.y, dog.x - middle.x);
  // A little ahead on the circle. The fence cuts off part of it, so look further round until there is somewhere to go.
  let goal;
  for (let ahead = 0.5; ahead < 3; ahead += 0.25) {
    goal = inside(middle.x + Math.cos(angle + ahead * turn) * radius, middle.y + Math.sin(angle + ahead * turn) * radius);
    if (Math.hypot(goal.x - dog.x, goal.y - dog.y) > 14) break;
  }
  return towards(dog, goal, kind.runs);
}

function towards(from, to, speed) {
  const far = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: ((to.x - from.x) / far) * speed, y: ((to.y - from.y) / far) * speed };
}

/** The nearest place where the dog may be. The pen is outside, so it can never run in there. */
function inside(x, y) {
  return {
    x: Math.min(GRASS.right - 5, Math.max(GRASS.left + 5, x)),
    y: Math.min(GRASS.bottom - 3, Math.max(GRASS.top + 5, y)),
  };
}

function moveDog(round, wish, dt) {
  const { dog, kind, field } = round;
  const rate = 1 - Math.exp(-(wish ? kind.grip : kind.brakes) * dt);
  const slow = inWater(field, dog) ? 0.65 : 1;
  dog.vx += ((wish ? wish.x * slow : 0) - dog.vx) * rate;
  dog.vy += ((wish ? wish.y * slow : 0) - dog.vy) * rate;
  const next = inside(dog.x + dog.vx * dt, dog.y + dog.vy * dt);
  if (next.x !== dog.x + dog.vx * dt) dog.vx *= 0.5;
  if (next.y !== dog.y + dog.vy * dt) dog.vy *= 0.5;
  dog.x = next.x;
  dog.y = next.y;
  dog.lies = !wish && Math.hypot(dog.vx, dog.vy) < 6;
  const before = dog.rested;
  dog.rested = wish ? 0 : dog.rested + dt;
  if (before < REST && dog.rested >= REST && round.state !== 'won' && round.state !== 'dark') chooseGroup(round);
}

export function inWater(field, { x, y }) {
  const { stream } = field;
  return Boolean(stream) && Math.abs(x - streamAt(stream, y)) < STREAM_HALF && Math.abs(y - stream.ford) > FORD_HALF;
}

function moveSheep(round, one, dt) {
  const { field, dog, kind, random } = round;
  if (round.state === 'dark' && !one.home) {
    one.vx *= 0.9;
    one.vy *= 0.9;
    one.fear = 0;
    return void moveBy(one, dt);
  }
  if (one.home) return void restInPen(round, one, dt);

  let x = 0;
  let y = 0;

  // The dog. One that lies down is much less frightening.
  const reach = kind.scares * (dog.lies ? 0.55 : 1) * (one.stubborn ? 0.62 : 1);
  const dx = one.x - dog.x;
  const dy = one.y - dog.y;
  const far = Math.hypot(dx, dy) || 0.01;
  const press = Math.max(0, 1 - far / reach);
  one.fear += (press - one.fear) * Math.min(1, dt * (press > one.fear ? 9 : 1.6));
  if (one.stubborn && press > 0 && one.stare < 1.6) {
    // It has a good look first.
    one.stare += dt * (press > 0.6 ? 4 : 1);
    one.heading = Math.atan2(-dy, -dx);
    one.vx *= 0.9;
    one.vy *= 0.9;
    one.grazes = false;
    return;
  }
  if (press === 0) one.stare = Math.max(0, one.stare - dt * 0.4);
  if (press > 0) {
    const speed = (5 + 30 * press) * kind.fright * (one.stubborn ? 0.8 : 1);
    x += (dx / far) * speed;
    y += (dy / far) * speed;
  }

  // Each other. The more frightened, the closer together.
  const friends = round.sheep.filter((other) => other !== one && !other.home && Math.hypot(other.x - one.x, other.y - one.y) < 62);
  if (friends.length) {
    const middle = middleOf(friends);
    const apart = Math.hypot(middle.x - one.x, middle.y - one.y) || 1;
    const loose = 9 + 3 * Math.sqrt(friends.length);
    if (apart > loose) {
      const pull = Math.min(1, (apart - loose) / 20) * (one.fear > 0.03 ? 9 / kind.fright : 3) * (one.stubborn ? 0.35 : 1);
      x += ((middle.x - one.x) / apart) * pull;
      y += ((middle.y - one.y) / apart) * pull;
    }
    if (one.fear > 0.03) {
      x += (friends.reduce((sum, other) => sum + other.vx, 0) / friends.length) * 0.22;
      y += (friends.reduce((sum, other) => sum + other.vy, 0) / friends.length) * 0.22;
    }
  }

  // Nothing much to do.
  one.until -= dt;
  if (one.until <= 0) {
    one.walks = !one.walks && random() < 0.7;
    one.grazes = !one.walks && random() < 0.75;
    one.until = one.walks ? 1 + random() * 2 : 2 + random() * 4;
    if (one.walks) one.heading = random() * Math.PI * 2;
  }
  if (one.fear < 0.03 && one.walks) {
    x += Math.cos(one.heading) * 6;
    y += Math.sin(one.heading) * 6;
  }

  // The gate looks inviting to a sheep that is on the move.
  const toGate = { x: GRASS.right + 10 - one.x, y: field.gate - one.y };
  const gateFar = Math.hypot(toGate.x, toGate.y);
  if (one.fear > 0.03 && gateFar < 40 && round.state === 'going') {
    const pull = 9 * (1 - gateFar / 70);
    x += (toGate.x / gateFar) * pull;
    y += (toGate.y / gateFar) * pull;
  }

  // Fences are for turning back from, though not in front of the open gate.
  const near = 15;
  const shy = 1.5;
  const atGate = Math.abs(one.y - field.gate) < GATE_HALF && round.state === 'going';
  x += Math.max(0, GRASS.left + near - one.x) * shy;
  if (!atGate) x -= Math.max(0, one.x - (GRASS.right - near)) * shy;
  y += Math.max(0, GRASS.top + near - one.y) * shy;
  y -= Math.max(0, one.y - (GRASS.bottom - near)) * shy;

  if (round.gust) {
    x += field.wind.x * round.gust;
    y += field.wind.y * round.gust;
  }

  if (field.stream) {
    const side = one.x - streamAt(field.stream, one.y);
    const dry = Math.abs(one.y - field.stream.ford) < FORD_HALF;
    if (inWater(field, one)) {
      // Out again, on whichever side is nearer to where it was going.
      x = x * 0.6 + (Math.sign(x) || 1) * 5;
      y *= 0.5;
    } else if (!dry && Math.abs(side) < STREAM_HALF + 10 && Math.sign(x) === -Math.sign(side)) {
      if (one.fear < 0.4) {
        x = Math.sign(side) * 3;
        // It looks for the stones, if they aren't far.
        const over = field.stream.ford - one.y;
        if (one.fear > 0.03 && Math.abs(over) < 80) y += Math.sign(over) * 12;
      } else x *= 0.5;
    }
  }

  const speed = Math.hypot(x, y);
  const most = one.stubborn ? 22 : 32;
  if (speed > most) {
    x *= most / speed;
    y *= most / speed;
  }
  const rate = Math.min(1, dt * 5);
  one.vx += (x - one.vx) * rate;
  one.vy += (y - one.vy) * rate;
  if (speed > 7) one.grazes = false;
  moveBy(one, dt);
}

function moveBy(one, dt) {
  one.x += one.vx * dt;
  one.y += one.vy * dt;
}

/** At home they find themselves a place and stay there. */
function restInPen(round, one, dt) {
  const far = Math.hypot(one.spot.x - one.x, one.spot.y - one.y);
  const speed = far > 3 ? Math.min(22, far * 2.5) : 0;
  one.vx += ((far > 3 ? ((one.spot.x - one.x) / far) * speed : 0) - one.vx) * Math.min(1, dt * 5);
  one.vy += ((far > 3 ? ((one.spot.y - one.y) / far) * speed : 0) - one.vy) * Math.min(1, dt * 5);
  one.fear = 0;
  one.grazes = far <= 3 && Math.sin(round.clock * 0.5 + one.id * 2) > 0;
  moveBy(one, dt);
}

/** Nobody stands in anybody else. */
function spread(round) {
  const { sheep } = round;
  for (let i = 0; i < sheep.length; i += 1) {
    for (let j = i + 1; j < sheep.length; j += 1) {
      const a = sheep[i];
      const b = sheep[j];
      if (a.home !== b.home) continue;
      const room = a.home ? 9 : 11;
      const dx = b.x - a.x || 0.01;
      const dy = b.y - a.y || 0.01;
      const far = Math.hypot(dx, dy);
      if (far >= room) continue;
      const push = ((room - far) / far) * 0.12;
      a.x -= dx * push;
      a.y -= dy * push;
      b.x += dx * push;
      b.y += dy * push;
    }
  }
}

function keepIn(round, one) {
  const { gate } = round.field;
  if (one.home) {
    one.x = Math.min(GRASS.right + PEN.depth - 6, Math.max(GRASS.right + 6, one.x));
    one.y = Math.min(gate + PEN.half - 3, Math.max(gate - PEN.half + 7, one.y));
    return;
  }
  const atGate = Math.abs(one.y - gate) < GATE_HALF - 2;
  if (atGate && round.state === 'going' && one.x > GRASS.right + 3) {
    one.home = true;
    const place = homeCount(round) - 1;
    // The back of the pen fills first, so that the gate stays free.
    const row = place % 5;
    one.spot = {
      x: GRASS.right + PEN.depth - 7 - Math.floor(place / 5) * 11,
      y: gate + [0, -11, 11, -21, 22][row],
    };
    round.events.push('home');
    return;
  }
  one.x = Math.min(GRASS.right + (atGate && round.state === 'going' ? 6 : -4), Math.max(GRASS.left + 5, one.x));
  one.y = Math.min(GRASS.bottom - 3, Math.max(GRASS.top + 6, one.y));
}

/** The faint ring round the sheep the dog works on. */
function ringOf(round) {
  const group = groupOf(round);
  if (!group.length || round.state === 'dark') return null;
  const middle = middleOf(group);
  const size = Math.max(...group.map((one) => Math.hypot(one.x - middle.x, one.y - middle.y))) + 13;
  const last = round.ring;
  if (!last) return { ...middle, size };
  // It glides, so that a change of group can be followed with the eyes.
  return { x: last.x + (middle.x - last.x) * 0.14, y: last.y + (middle.y - last.y) * 0.14, size: last.size + (size - last.size) * 0.14 };
}
