// Puts the game together: the round, the drawing, the sound and the panels. Built from canon/harbour-os/apps/sheep.md.
import { advise, createLessons } from './game/advice.js';
import { placeFor, showTime } from './game/best.js';
import { dogById, dogs } from './game/dogs.js';
import { fieldById, fields } from './game/fields.js';
import { createRound, GRASS, groupOf, homeCount, step, STEP } from './game/round.js';
import { createKept } from './kept.js';
import { createOrders } from './orders.js';
import { createEnd, createMenu, paintDog } from './panels.js';
import { createScene } from './view/scene.js';
import { createSound } from './view/sound.js';

const $ = (id) => document.getElementById(id);
const canvas = $('field');
const hint = $('hint');
const menuDialog = $('menu');
const endDialog = $('end');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const night = matchMedia('(prefers-color-scheme: dark)');

function tell(sentence) {
  $('notice').querySelector('span').textContent = sentence;
  // Above an open panel too.
  $('notice').hidePopover();
  $('notice').showPopover();
}
$('notice').querySelector('button').addEventListener('click', () => { $('notice').hidePopover(); });

const kept = await createKept(tell);
const scene = createScene(canvas);
const sound = createSound();
sound.set(kept.remembered.sound);

let field = kept.remembered.field ? fieldById(kept.remembered.field) : fields[kept.remembered.reached - 1];
let round;
let lessons = null;
let sinceEnd = 0;
let whistleTime = 0;
let endShown = false;

const mode = () => kept.remembered.mode;
const busy = () => menuDialog.open || endDialog.open;

const orders = createOrders({
  buttons: $('whistles'),
  canvas,
  scene,
  mode,
  busy,
  onWhistle(name) {
    whistleTime = 0;
    if (round.state === 'ready' || round.state === 'going') sound.whistle(name);
  },
});

const menu = createMenu(menuDialog, {
  state: () => ({ dog: round.kind.id, mode: mode(), field, reached: kept.remembered.reached, best: kept.best, begun: round.state === 'going' }),
  onDog: chooseDog,
  onMode(name) {
    kept.remember({ mode: name });
    start(field);
  },
  onField: start,
  onAgain: () => start(field),
});

const end = createEnd(endDialog, {
  onAgain: () => start(field),
  onNext: () => start(fields[fields.indexOf(field) + 1]),
  onMenu() {
    start(field);
    openMenu();
  },
  async onKeep(letters) {
    kept.remember({ letters });
    const now = new Date();
    const on = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((one) => String(one).padStart(2, '0')).join('-');
    const place = await kept.addBest(mode(), field.id, { letters, dog: round.wonWith, seconds: round.time, on });
    return { place, list: kept.best[mode()][field.id] || [] };
  },
});

function start(next) {
  if (next.id !== kept.remembered.field) kept.remember({ field: next.id });
  field = next;
  if (endDialog.open) endDialog.close();
  round = createRound({ field, dog: dogById(kept.remembered.dog) });
  lessons = field === fields[0] && kept.remembered.reached === 1 && mode() === 'whistle' ? createLessons() : null;
  sinceEnd = 0;
  endShown = false;
  scene.clear();
  orders.reset();
  $('whistles').hidden = mode() !== 'whistle';
  hint.hidden = !lessons && mode() === 'whistle';
  if (mode() === 'lead') hint.textContent = 'Press on the field to call the dog there. It follows the mouse or your finger, or the arrow keys.';
  $('field-name').textContent = field.name;
  $('sun').classList.toggle('never', !Number.isFinite(field.dark));
  told = '';
  scene.resize();
  showNumbers();
  showDog();
  wake();
}

function chooseDog(id) {
  round.kind = dogById(id);
  kept.remember({ dog: id });
  showDog();
  wake();
}

function showDog() {
  paintDog($('dog-picture'), round.kind.id, 38, 30, 2.05);
  const next = dogs[(dogs.indexOf(round.kind) + 1) % dogs.length];
  $('dog-button').setAttribute('aria-label', `Dog: ${round.kind.name}. Change to ${next.name}`);
  $('dog-button').title = `${round.kind.name}. Press for the ${next.name}`;
}

function showSound() {
  const { sound: on } = kept.remembered;
  $('sound-button').classList.toggle('silent', !on);
  $('sound-button').setAttribute('aria-pressed', String(on));
  $('sound-button').title = on ? 'Turn the sound off' : 'Turn the sound on';
}

function write(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

function showNumbers() {
  write('home-count', `${homeCount(round)} of ${round.sheep.length} home`);
  write('clock', round.state === 'won' ? showTime(round.time) : `${Math.floor(round.time / 60)}:${String(Math.floor(round.time) % 60).padStart(2, '0')}`);
  if (Number.isFinite(field.dark)) $('sun').style.setProperty('--gone', (round.time / field.dark).toFixed(3));
}

const names = { 'come-bye': 'Come-bye', 'away-to-me': 'Away to me', 'walk-up': 'Walk up' };
let told = '';
let sinceWords = 1;

/** The field in words, for somebody who can't see it, or an AI. */
function showWords() {
  const group = groupOf(round);
  const words = {
    won: 'Every sheep is home.',
    dark: 'It is dark. The sheep sleep where they are.',
  }[round.state] || `The dog works on ${group.length} sheep. ${advise(round) === 'walk-up' ? 'It is behind them, as seen from the gate' : 'It is not behind them yet, as seen from the gate'}, so ${names[advise(round)]} helps now.`;
  write('in-words', words);
}

function showLesson(seconds) {
  if (!lessons) return;
  const lesson = lessons.next(round, orders.current(), seconds);
  const text = lesson?.text || (round.state === 'going' ? 'Bring them all through the gate before it gets dark.' : '');
  if (text !== told) hint.textContent = told = text;
  for (const button of $('whistles').children) button.classList.toggle('next', button.dataset.whistle === lesson?.whistle);
}

function happened(event) {
  if (event === 'home') {
    const count = homeCount(round);
    if (count < round.sheep.length) sound.home(count);
    scene.say(count === round.sheep.length ? 'All home' : `${count}`, GRASS.right + 15, field.gate);
  }
  if (event === 'won') {
    sound.home(0);
    sound.won();
    orders.stop();
    // The day is this dog's, also if another one is chosen before it is written down.
    round.wonWith = round.kind.id;
    const index = fields.indexOf(field);
    before = kept.remembered.reached;
    if (index >= 0 && index + 2 > before && index + 1 < fields.length) kept.remember({ reached: index + 2 });
  }
  if (event === 'dark') {
    sound.dark();
    orders.stop();
  }
}
let before = 1;

function showEnd() {
  endShown = true;
  if (menuDialog.open) menuDialog.close();
  if (round.state === 'dark') return end.dark({ home: homeCount(round), all: round.sheep.length });
  const index = fields.indexOf(field);
  end.won({
    seconds: round.time,
    place: placeFor(kept.best, mode(), field.id, round.time),
    letters: kept.remembered.letters,
    list: kept.best[mode()][field.id] || [],
    next: index >= 0 ? fields[index + 1] || null : null,
    fresh: index + 2 > before,
    last: index === fields.length - 1,
  });
}

// ---- the clock ----

let onScreen = true;
let frame = 0;
let last = 0;
let owed = 0;
const seen = () => onScreen && document.visibilityState === 'visible';

function tick(now) {
  frame = 0;
  // After a pause, and on a very slow computer, the round waits and doesn't jump.
  const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  owed += seconds;
  whistleTime += seconds;
  while (owed >= STEP) {
    owed -= STEP;
    step(round, orders.now());
    for (const event of round.events.splice(0)) happened(event);
  }
  const over = round.state === 'won' || round.state === 'dark';
  if (over) sinceEnd += seconds;
  showNumbers();
  showLesson(seconds);
  sinceWords += seconds;
  if (sinceWords > 0.5) {
    sinceWords = 0;
    showWords();
  }
  paint(seconds);
  if (over && !endShown && sinceEnd > (round.state === 'won' ? 1.7 : 2.6)) showEnd();
  if (!busy() && seen()) frame = requestAnimationFrame(tick);
}

function paint(seconds) {
  const now = orders.now();
  scene.setLook(night.matches ? 'dark' : 'light');
  scene.draw(round, {
    seconds,
    whistle: now.whistle || null,
    whistleTime,
    night: round.state === 'dark' ? Math.min(1, sinceEnd / 2) : 0,
    showRing: mode() === 'whistle',
    target: now.way ? null : now.to,
    still: still.matches,
  });
}

/** Goes on if somebody can see it and no panel is open. Otherwise only one picture is made. */
function wake() {
  cancelAnimationFrame(frame);
  frame = 0;
  if (!seen()) return;
  if (busy()) return paint(0);
  last = performance.now();
  frame = requestAnimationFrame(tick);
}

function rest() {
  if (seen()) return wake();
  orders.stop();
  sound.rest();
  cancelAnimationFrame(frame);
  frame = 0;
}

document.addEventListener('visibilitychange', rest);
new IntersectionObserver((entries) => {
  onScreen = entries.at(-1).isIntersecting;
  rest();
}).observe(canvas);
new ResizeObserver(() => {
  if (!canvas.clientWidth || !canvas.clientHeight) return;
  scene.resize();
  paint(0);
}).observe(canvas);
night.addEventListener('change', () => paint(0));

// ---- buttons and keys ----

function openMenu() {
  orders.stop();
  menu.show();
  wake();
}
for (const dialog of [menuDialog, endDialog]) dialog.addEventListener('close', wake);
$('menu-button').addEventListener('click', openMenu);
$('dog-button').addEventListener('click', () => chooseDog(dogs[(dogs.indexOf(round.kind) + 1) % dogs.length].id));
$('sound-button').addEventListener('click', () => {
  const on = !kept.remembered.sound;
  kept.remember({ sound: on });
  sound.set(on);
  if (on) sound.home(1);
  showSound();
});
window.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.target.matches?.('input')) return;
  if (event.key.toLowerCase() === 'r') {
    if (endDialog.open) return void end.again();
    if (menuDialog.open) menuDialog.close();
    start(field);
  } else if (event.key === 'Escape' && !busy()) {
    event.preventDefault();
    openMenu();
  }
});

showSound();
start(field);
