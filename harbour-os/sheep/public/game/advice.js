// Which whistle would help now, and what the first field says about it.
// Built from canon/harbour-os/apps/sheep.md: "the first field teaches one whistle at a time, when it is first useful".
import { AWAY, COME_BYE, GRASS, groupOf, WALK_UP } from './round.js';
import { middleOf } from './groups.js';

/** How far the dog is from being right behind the group, as seen from the gate. Above 0 is clockwise. */
export function offLine(round) {
  const group = groupOf(round);
  if (!group.length) return 0;
  const middle = middleOf(group);
  const behind = Math.atan2(middle.y - round.field.gate, middle.x - (GRASS.right + 4));
  const now = Math.atan2(round.dog.y - middle.y, round.dog.x - middle.x);
  return Math.atan2(Math.sin(behind - now), Math.cos(behind - now));
}

/** @param {string|null} held the whistle that is held now: it stays right a little longer, to avoid dithering */
export function advise(round, held = null) {
  const off = offLine(round);
  const enough = held === WALK_UP ? 0.75 : held ? 0.22 : 0.5;
  if (Math.abs(off) < enough) return WALK_UP;
  // Nearly opposite, both ways are as good, so carry on.
  if (Math.abs(off) > 2.4 && (held === COME_BYE || held === AWAY)) return held;
  return off > 0 ? COME_BYE : AWAY;
}

const words = {
  [COME_BYE]: 'Hold Come-bye. The dog runs round the sheep clockwise, to get behind them.',
  [AWAY]: 'Hold Away to me. The dog runs round the sheep the other way, anticlockwise.',
  [WALK_UP]: 'The dog is behind them now. Hold Walk up, and it drives them to the gate.',
};
const letGo = 'Let go now. The dog lies down and watches.';

/** The lessons of the first field. Each is given once, the first time it helps. */
export function createLessons() {
  const learnt = new Set();
  let current = null;
  let used = 0;
  return {
    /** @returns {{ text: string, whistle: string|null } | null} */
    next(round, held, dt) {
      if (round.state !== 'ready' && round.state !== 'going') return null;
      const right = advise(round, held);
      if (held && current === held) used += dt;
      if (held && held !== WALK_UP && right === WALK_UP) {
        learnt.add(held);
        if (!learnt.has('let-go')) current = 'let-go';
        else current = learnt.has(WALK_UP) ? null : WALK_UP;
        used = 0;
      } else if (current === 'let-go') {
        if (held) return { text: letGo, whistle: null };
        learnt.add('let-go');
        current = null;
      }
      if (current && current !== 'let-go' && used > 1.6 && !held) {
        learnt.add(current);
        current = null;
      }
      if (!held && (!current || current !== right)) {
        current = learnt.has(right) ? null : right;
        used = 0;
      }
      if (!current) return null;
      return current === 'let-go' ? { text: letGo, whistle: null } : { text: words[current], whistle: current };
    },
  };
}
