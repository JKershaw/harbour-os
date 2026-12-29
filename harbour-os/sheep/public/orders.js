// What the person tells the dog, by key, mouse or finger. Built from canon/harbour-os/apps/sheep.md, "The whistles".
import { AWAY, COME_BYE, WALK_UP } from './game/round.js';

const keys = { q: COME_BYE, 1: COME_BYE, w: AWAY, 2: AWAY, e: WALK_UP, 3: WALK_UP };
// Digits need Shift on some keyboards, so those go by the key's place.
const places = { Digit1: COME_BYE, Digit2: AWAY, Digit3: WALK_UP, Numpad1: COME_BYE, Numpad2: AWAY, Numpad3: WALK_UP };
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** A press without an end, from a script or a screen reader, counts as a whistle this long. */
const SHORT = 1000;

/**
 * @param {{ buttons: HTMLElement, canvas: HTMLElement, scene: object, mode: () => string, busy: () => boolean, onWhistle: (name: string) => void }} given
 */
export function createOrders({ buttons, canvas, scene, mode, busy, onWhistle }) {
  /** Everything that is held, oldest first. The newest one counts. */
  let holds = [];
  const pressed = new Set();
  let to = null;
  const all = [...buttons.querySelectorAll('button')];

  const current = () => holds.at(-1)?.whistle ?? null;

  function light() {
    const now = current();
    for (const button of all) button.classList.toggle('held', button.dataset.whistle === now);
  }

  function hold(by, whistle) {
    if (busy() || mode() !== 'whistle' || holds.some((one) => one.by === by)) return;
    holds.push({ by, whistle });
    light();
    onWhistle(whistle);
  }

  function letGo(by) {
    holds = holds.filter((one) => one.by !== by);
    light();
  }

  function shortly(whistle) {
    const by = `short ${whistle}`;
    hold(by, whistle);
    setTimeout(() => letGo(by), SHORT);
  }

  for (const button of all) {
    const { whistle } = button.dataset;
    button.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      button.setPointerCapture(event.pointerId);
      hold(`pointer ${event.pointerId}`, whistle);
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(end, (event) => letGo(`pointer ${event.pointerId}`));
    }
    button.addEventListener('keydown', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) hold(`key ${event.code}`, whistle);
    });
    button.addEventListener('click', (event) => {
      // A mouse or a finger counts its presses in `detail`. A script has none.
      if (!event.detail) shortly(whistle);
    });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  window.addEventListener('keydown', (event) => {
    if (busy() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (arrows[event.key] && mode() === 'lead') {
      event.preventDefault();
      pressed.add(event.key);
      if (!event.isTrusted) setTimeout(() => pressed.delete(event.key), SHORT);
      to = null;
      return;
    }
    const whistle = keys[event.key.toLowerCase()] || places[event.code];
    if (!whistle || event.repeat) return;
    // The desktop passes a key on as a single moment, for an AI that presses it.
    if (event.isTrusted) hold(`key ${event.code}`, whistle);
    else shortly(whistle);
  });
  window.addEventListener('keyup', (event) => {
    letGo(`key ${event.code}`);
    if (event.isTrusted) pressed.delete(event.key);
  });

  // Leading. A finger leads while it is down. A mouse leads from the first press on, until it leaves the field.
  let mouseLeads = false;
  const point = (event) => {
    const box = canvas.getBoundingClientRect();
    to = scene.toField(event.clientX - box.left, event.clientY - box.top);
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (busy() || mode() !== 'lead' || event.button) return;
    if (event.pointerType === 'mouse') mouseLeads = true;
    else canvas.setPointerCapture(event.pointerId);
    point(event);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (busy() || mode() !== 'lead') return;
    if (event.pointerType === 'mouse' ? mouseLeads : canvas.hasPointerCapture(event.pointerId)) point(event);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
    canvas.addEventListener(end, (event) => {
      if (event.pointerType !== 'mouse' || end === 'pointerleave') to = null;
    });
  }
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function stop() {
    holds = [];
    pressed.clear();
    to = null;
    light();
  }
  window.addEventListener('blur', stop);

  return {
    stop,
    /** For a new round, where the mouse has to call the dog again. */
    reset() {
      mouseLeads = false;
      stop();
    },
    current,
    /** What the round should do now. */
    now() {
      if (mode() === 'whistle') return { whistle: current() };
      let x = 0;
      let y = 0;
      for (const key of pressed) {
        x += arrows[key][0];
        y += arrows[key][1];
      }
      return { way: x || y ? scene.wayToField(x, y) : null, to };
    },
  };
}
