// Built from canon/harbour-os/apps/doom.md: puts the page together.

import { engine, later, loudness, mute, setStill, start, wake } from './engine.js';
import { hidePointerFromEngine, keyboard, press, release, releaseAll } from './input.js';
import { layout } from './layout.js';
import { ASIDE, fetchSaved, keeper, savePrefs } from './saves.js';
import { touch } from './touch.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const note = $('note');
const PADS = ['fire', 'open', 'weapon', 'map', 'menu'];
/** What has a name that is shown until it was used. */
const NAMED = ['stick', 'turn', 'open', 'weapon', 'map', 'menu'];

let prefs = { muted: false, used: [] };
let saver;
/** Come back to a game: it stands still until the first press. */
let held = false;
let seen = true;
let trouble = false;
let thumbs = !matchMedia('(any-pointer: fine)').matches;

function say() {
  const text = trouble ? 'This can’t be saved at the moment. Trying again.' : held ? `You are where you left off. ${thumbs ? 'Touch' : 'Press a key or click'} to go on.` : '';
  note.textContent = text;
  note.hidden = !text;
}

function used(name) {
  const key = { forward: 'stick', back: 'stick', stepLeft: 'stick', stepRight: 'stick' }[name] ?? name;
  if (!thumbs || !NAMED.includes(key) || prefs.used.includes(key)) return;
  prefs.used.push(key);
  names();
  savePrefs(prefs);
}
function names() {
  for (const one of document.querySelectorAll('.name')) one.hidden = prefs.used.includes(one.dataset.name);
}

/** Whether this press did something of its own, and isn't for the engine. */
function starts(code, starting = true) {
  if (held) {
    held = false;
    stand();
    wake();
    say();
    return true;
  }
  if (starting && engine.where === 'title' && !engine.menu && !engine.busy) {
    engine.newGame();
    return true;
  }
  return false;
}

function place() {
  const box = layout(innerWidth, innerHeight, thumbs);
  const set = (element, { x, y, width, height }) => Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
  for (const [name, value] of Object.entries(box.picture)) canvas.style.setProperty({ x: 'left', y: 'top', width: 'width', height: 'height' }[name], `${value}px`, 'important');
  note.style.top = `${box.picture.y + box.picture.height / 2}px`;
  $('controls').hidden = !thumbs;
  if (thumbs) {
    set($('left'), box.left);
    set($('right'), box.right);
    // Fire under the right thumb, the others round about it. Narrow room puts them two by two above it.
    const room = box.right;
    // Where they lie over the picture, they stay above its bar of figures, which has to be seen.
    const picture = box.picture;
    const over = box.shape === 'sideways' && room.x < picture.x + picture.width - 8;
    const bottom = over ? Math.min(room.y + room.height, picture.y + Math.floor(picture.height * 0.84) + 14) : room.y + room.height;
    const right = room.x + room.width;
    const spots = room.width >= 156
      ? { fire: [right - 58, bottom - 62], open: [right - 130, bottom - 38], weapon: [right - 128, bottom - 100], map: [right - 92, bottom - 148], menu: [right - 34, bottom - 148] }
      : { fire: [right - 54, bottom - 52], open: [right - 82, bottom - 124], weapon: [right - 28, bottom - 124], map: [right - 82, bottom - 176], menu: [right - 28, bottom - 176] };
    for (const [name, [x, y]] of Object.entries(spots)) Object.assign($(name).style, { left: `${x - (name === 'fire' ? 44 : 24)}px`, top: `${y - (name === 'fire' ? 44 : 24)}px` });
  }
  const sound = $('sound').style;
  // Upright, the sound button is below the picture with the other controls.
  sound.top = box.shape === 'upright' ? `${box.picture.height + 4}px` : '4px';
  sound.right = box.shape === 'upright' ? '4px' : '4px';
  quietSoon();
}

let quiet;
/** With a mouse the sound button stays out of the picture's way until the pointer moves. */
function quietSoon() {
  $('sound').classList.remove('quiet');
  clearTimeout(quiet);
  if (!thumbs) quiet = later(() => $('sound').classList.add('quiet'), 3000);
}

function stand() {
  setStill(!seen || document.hidden || held);
}
function visibility() {
  if (!seen || document.hidden) {
    pads.letGo();
    // One more picture, so that the game can save before it stands still.
    if (!held && saver?.now()) return void later(() => saver.carry().then(stand), 150);
  }
  stand();
}

function fail(error) {
  $('why').textContent = `The game’s engine couldn’t start: ${String(error.message ?? error).replace(/[.\s]*$/, '')}.`;
  $('failed').hidden = false;
  note.hidden = true;
  $('controls').hidden = true;
  $('again').focus();
}
$('again').addEventListener('click', () => location.reload());

hidePointerFromEngine();
keyboard({ starts, used });
const pads = touch({ left: $('left'), right: $('right'), stick: $('stick'), knob: $('knob'), buttons: Object.fromEntries(PADS.map((name) => [name, $(name)])) }, { starts, used });

canvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  canvas.focus();
  window.focus();
  wake();
  if (starts('click')) return;
  if (event.pointerType !== 'mouse') return;
  if (document.pointerLockElement !== canvas) {
    // The click that takes the mouse doesn't fire.
    canvas.requestPointerLock()?.catch?.(() => {});
    return;
  }
  if (event.button === 0) press('mouse', engine.menu ? 'enter' : 'fire');
});
addEventListener('pointerup', (event) => event.pointerType === 'mouse' && release('mouse'));
// Before hidePointerFromEngine's listener would stop it, so by the pointer's own event.
addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  if (document.pointerLockElement === canvas) engine.turn(event.movementX * 2);
  else quietSoon();
}, true);
document.addEventListener('pointerlockchange', () => release('mouse'));
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener('pointerdown', (event) => {
  // A finger on a computer that also has a mouse gets the controls too.
  if (event.pointerType === 'touch' && !thumbs) {
    thumbs = true;
    place();
  }
}, true);

function showSound() {
  mute(prefs.muted);
  $('sound').classList.toggle('muted', prefs.muted);
  $('sound').setAttribute('aria-pressed', String(prefs.muted));
}
$('sound').addEventListener('click', (event) => {
  prefs.muted = !prefs.muted;
  showSound();
  wake();
  savePrefs(prefs);
  event.currentTarget.blur();
  quietSoon();
});

addEventListener('blur', () => pads.letGo());
addEventListener('resize', () => {
  pads.letGo();
  place();
});
document.addEventListener('visibilitychange', visibility);
addEventListener('pagehide', () => saver?.carry());
new IntersectionObserver((entries) => {
  seen = entries.at(-1).isIntersecting;
  visibility();
}).observe(canvas);

async function begin() {
  place();
  const { files, prefs: kept } = await fetchSaved();
  prefs = { muted: kept.muted === true, used: Array.isArray(kept.used) ? kept.used : [] };
  showSound();
  names();
  const back = `doomsav${ASIDE}.dsg` in files;
  await start({ canvas, files, args: back ? ['-loadgame', String(ASIDE)] : [], onStop: fail });
  saver = keeper(files, (yes) => {
    if (yes !== trouble) {
      trouble = yes;
      say();
    }
  });
  canvas.focus();
  place();
  setInterval(() => !held && engine.running && saver.watch(), 250);
  if (back) {
    // A moment for the level to be drawn, and then it waits for the person.
    later(() => {
      held = true;
      stand();
      say();
    }, 1800);
  }
}
begin().catch(fail);

/** For whoever tries the page out. */
window.doom = { engine, loudness, state: () => ({ held, thumbs, prefs, where: engine.where, menu: engine.menu }) };
