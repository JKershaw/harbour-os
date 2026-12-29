// Built from canon/harbour-os/apps/doom.md, "Playing": which key of the person's does what. These keys are firm.
// Nothing here is on Ctrl or Alt. What comes out is the key that doom.cfg and extra.cfg give the engine.

/** What the engine is told, as a browser would name the key. */
export const ENGINE_KEYS = {
  forward: { code: 'KeyW', key: 'w', keyCode: 87 },
  back: { code: 'KeyS', key: 's', keyCode: 83 },
  stepLeft: { code: 'KeyA', key: 'a', keyCode: 65 },
  stepRight: { code: 'KeyD', key: 'd', keyCode: 68 },
  turnLeft: { code: 'ArrowLeft', key: 'ArrowLeft', keyCode: 37 },
  turnRight: { code: 'ArrowRight', key: 'ArrowRight', keyCode: 39 },
  up: { code: 'ArrowUp', key: 'ArrowUp', keyCode: 38 },
  down: { code: 'ArrowDown', key: 'ArrowDown', keyCode: 40 },
  fire: { code: 'Space', key: ' ', keyCode: 32 },
  open: { code: 'KeyE', key: 'e', keyCode: 69 },
  run: { code: 'ShiftLeft', key: 'Shift', keyCode: 16, location: 1 },
  map: { code: 'Tab', key: 'Tab', keyCode: 9 },
  menu: { code: 'Escape', key: 'Escape', keyCode: 27 },
  enter: { code: 'Enter', key: 'Enter', keyCode: 13 },
  backspace: { code: 'Backspace', key: 'Backspace', keyCode: 8 },
  weapon: { code: 'BracketRight', key: ']', keyCode: 221 },
  no: { code: 'KeyN', key: 'n', keyCode: 78 },
};
for (let n = 1; n <= 7; n++) ENGINE_KEYS[`weapon${n}`] = { code: `Digit${n}`, key: String(n), keyCode: 48 + n };

const GAME = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'stepLeft', KeyD: 'stepRight',
  ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', Space: 'fire', KeyE: 'open', Enter: 'open', NumpadEnter: 'open',
  ShiftLeft: 'run', ShiftRight: 'run', Tab: 'map', Escape: 'menu',
};
for (let n = 1; n <= 7; n++) GAME[`Digit${n}`] = `weapon${n}`;

const MENU = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'turnLeft', ArrowLeft: 'turnLeft', KeyD: 'turnRight',
  ArrowRight: 'turnRight', Space: 'enter', KeyE: 'enter', Enter: 'enter', NumpadEnter: 'enter', KeyY: 'enter', KeyN: 'no',
  Backspace: 'backspace', Escape: 'menu',
};

/** The engine's name for a key pressed while the game is `mode`: `game` or `menu`. */
export const translate = (code, mode) => (mode === 'menu' ? MENU : GAME)[code] ?? null;

/** On the title, these start a game at once. */
export const STARTS = new Set(['Space', 'Enter', 'NumpadEnter', 'KeyE']);
