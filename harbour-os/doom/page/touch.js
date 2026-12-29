// Built from canon/harbour-os/apps/doom.md, "With two thumbs": a stick under the left thumb, turning with the right,
// and the buttons round about Fire.

import { engine, later, wake } from './engine.js';
import { press, release, releaseAll, tap, type } from './input.js';

/** How far a thumb moves before the stick counts it, in CSS pixels. */
const DEAD = 14;
/** Mouse counts for one pixel of the right thumb. */
const TURN = 5;

export function touch({ left, right, stick, knob, buttons }, hooks) {
  /** By pointer: what that finger is doing. */
  const fingers = new Map();

  function letGo() {
    fingers.clear();
    releaseAll();
    stick.hidden = true;
    for (const button of Object.values(buttons)) button.classList.remove('down');
  }

  function end(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    fingers.delete(event.pointerId);
    if (finger.kind === 'stick') {
      release('stick-ud');
      release('stick-lr');
      stick.hidden = true;
    }
    if (finger.kind === 'button') {
      release(finger.source);
      finger.button.classList.remove('down');
    }
  }

  function begin(event, finger) {
    event.preventDefault();
    event.stopPropagation();
    wake();
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, last: event.clientX, ...finger });
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  left.addEventListener('pointerdown', (event) => {
    if (hooks.starts() || [...fingers.values()].some((one) => one.kind === 'stick')) return event.preventDefault();
    begin(event, { kind: 'stick' });
    stick.style.left = `${event.clientX}px`;
    stick.style.top = `${event.clientY}px`;
    knob.style.transform = '';
    stick.hidden = false;
  });
  right.addEventListener('pointerdown', (event) => {
    if (hooks.starts()) return event.preventDefault();
    begin(event, { kind: 'turn' });
  });
  for (const [name, button] of Object.entries(buttons)) {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // Only Fire starts a game from the title. The menu button opens the menu there.
      if (hooks.starts(name === 'fire' ? 'Space' : name, name === 'fire')) return;
      const source = `button-${name}`;
      begin(event, { kind: 'button', button, name, source });
      button.classList.add('down');
      hooks.used(name);
      if (engine.naming) {
        // Somebody without keys can't type a name, so an empty place gets one.
        if (name === 'fire') {
          type('123');
          later(() => tap('enter'), 150);
        } else if (name === 'menu') tap('menu');
      } else if (engine.menu) {
        if (name === 'fire' || name === 'open') press(source, 'enter');
        if (name === 'menu') press(source, engine.deeper && !engine.asking ? 'backspace' : 'menu');
      } else press(source, name);
    });
  }

  function move(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    if (finger.kind === 'stick') {
      const dx = event.clientX - finger.x;
      const dy = event.clientY - finger.y;
      const reach = Math.min(1, 40 / (Math.hypot(dx, dy) || 1));
      knob.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
      const menu = engine.menu;
      // In a menu only the larger of the two counts, so that a slanted thumb doesn't do both.
      const ud = Math.abs(dy) > DEAD && (!menu || Math.abs(dy) >= Math.abs(dx)) ? (dy < 0 ? (menu ? 'up' : 'forward') : menu ? 'down' : 'back') : null;
      const lr = Math.abs(dx) > DEAD && (!menu || Math.abs(dx) > Math.abs(dy)) ? (dx < 0 ? (menu ? 'turnLeft' : 'stepLeft') : menu ? 'turnRight' : 'stepRight') : null;
      if (ud) press('stick-ud', ud);
      else release('stick-ud');
      if (lr) press('stick-lr', lr);
      else release('stick-lr');
      if (ud || lr) hooks.used('stick');
      return;
    }
    // Fire goes on firing while its thumb slides about to turn. The small ones are left by sliding off.
    if (finger.kind === 'button' && finger.name !== 'fire') {
      const box = finger.button.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) letGo();
      return;
    }
    const dx = event.clientX - finger.last;
    finger.last = event.clientX;
    if (dx && !engine.menu) {
      engine.turn(dx * TURN);
      if (Math.abs(event.clientX - finger.x) > DEAD) hooks.used('turn');
    }
  }

  for (const area of [left, right, ...Object.values(buttons)]) {
    area.addEventListener('pointermove', move);
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', letGo);
    area.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  return { letGo };
}
