// Built from canon/harbour-os/apps/doom.md: starting the engine as it is, its clock, and what we read and set in it.
// The engine is not changed. We reach it through the browser's clock and sound, and through its memory.

const realNow = performance.now.bind(performance);
const realDate = Date.now.bind(Date);
const realFrame = window.requestAnimationFrame.bind(window);
const realTimeout = window.setTimeout.bind(window);

// --- The clock -------------------------------------------------------------------------------------------------------
// The engine's time stands while `still`, and never leaps: a computer that can't keep up gets a slower game, and one
// that was away carries on from where it was. No step is longer than two of the game's 35 pictures.
const LONGEST = 57;
let still = false;
let last = realNow();
let virtual = last;
const startDate = realDate() - last;
const waiting = [];
function now() {
  const real = realNow();
  if (!still) virtual += Math.min(real - last, LONGEST);
  last = real;
  return virtual;
}
performance.now = now;
Date.now = () => Math.floor(startDate + now());
window.requestAnimationFrame = (fn) => realFrame(() => (still ? waiting.push(() => fn(now())) : fn(now())));
window.setTimeout = (fn, ms, ...rest) => realTimeout(() => (still ? waiting.push(() => fn(...rest)) : fn(...rest)), ms);
/** For our own waiting, which goes on while the game stands. */
export const later = (fn, ms) => realTimeout(fn, ms);

// --- Sound -----------------------------------------------------------------------------------------------------------
const sounds = [];
let muted = false;
const Context = window.AudioContext;
if (Context) {
  window.AudioContext = window.webkitAudioContext = class extends Context {
    constructor(...args) {
      super(...args);
      const gain = this.createGain();
      const meter = this.createAnalyser();
      gain.connect(meter);
      meter.connect(super.destination);
      Object.defineProperty(this, 'destination', { value: gain });
      sounds.push({ context: this, gain, meter });
      gain.gain.value = muted ? 0 : 1;
    }
    resume() {
      return still ? Promise.resolve() : super.resume();
    }
  };
}
export function mute(yes) {
  muted = yes;
  for (const { gain } of sounds) gain.gain.value = yes ? 0 : 1;
}
/** From a press: browsers don't let sound begin without one. */
export function wake() {
  for (const { context } of sounds) if (context.state === 'suspended') context.resume().catch(() => {});
}

export function setStill(yes) {
  if (yes === still) return;
  now();
  still = yes;
  for (const { context } of sounds) (yes ? context.suspend() : context.resume()).catch(() => {});
  if (!yes) for (const run of waiting.splice(0)) realFrame(run);
}

// --- What the engine knows -------------------------------------------------------------------------------------------
// Addresses in the memory of this one build, tizendoom 0.1.6, whose version never changes here.
const AT = {
  gamestate: 944308, gameaction: 945580, demoplayback: 945844, playerstate: 944420, health: 944456, mousex: 944340,
  savegameslot: 944356, savedescription: 945856, skill: 946512, episode: 946516, map: 946520,
  showMessages: 406228, message: 944640, menuactive: 948600, question: 948604, currentMenu: 948576, naming: 948616,
};
let running = false;
const get = (address) => window.HEAP32[address >> 2];
const set = (address, value) => (window.HEAP32[address >> 2] = value);

export const engine = {
  get running() { return running; },
  /** `title`, `level`, `between` (a level's end, or the episode's) or `starting`. */
  get where() {
    if (!running) return 'starting';
    if (get(AT.gamestate) === 3 || get(AT.demoplayback)) return 'title';
    return get(AT.gamestate) === 0 ? 'level' : 'between';
  },
  get menu() { return running && get(AT.menuactive) !== 0; },
  /** Whether the menu shows a question or a message, which going back a step doesn't take away. */
  get asking() { return this.menu && get(AT.question) !== 0; },
  /** Whether a name for a saved game is being typed. */
  get naming() { return this.menu && get(AT.naming) !== 0; },
  /** Whether the menu that is open has one before it. */
  get deeper() { return running && get(get(AT.currentMenu) + 4) !== 0; },
  get alive() { return get(AT.playerstate) === 0 && get(AT.health) > 0; },
  get health() { return get(AT.health); },
  get busy() { return get(AT.gameaction) !== 0; },
  turn(amount) {
    if (this.where === 'level' && !this.menu) set(AT.mousex, get(AT.mousex) + Math.round(amount));
  },
  /** A new game on the first level, as the menu's own choice starts it. */
  newGame() {
    set(AT.skill, 2);
    set(AT.episode, 1);
    set(AT.map, 1);
    set(AT.gameaction, 2);
  },
  /** Has the game save itself into a place that its menu doesn't show, without saying so on the picture. */
  saveAside(slot) {
    window.HEAPU8.set(new TextEncoder().encode('ON ITS OWN\0'), AT.savedescription);
    set(AT.savegameslot, slot);
    set(AT.gameaction, 4);
    // Its "game saved" waits while messages are off, and is taken away before they are on again.
    const shown = get(AT.showMessages);
    set(AT.showMessages, 0);
    const after = () => {
      if (get(AT.gameaction) === 4) return void realTimeout(after, 5);
      set(AT.message, 0);
      set(AT.showMessages, shown);
    };
    realTimeout(after, 5);
  },
};

/** Where this build keeps saved games. */
export const SAVES = '/libsdl/doom-ws-wasm/savegames/doom.wad';

async function bytes(path) {
  const answer = await fetch(path);
  if (!answer.ok) throw new Error(`${path} couldn’t be fetched (${answer.status})`);
  return new Uint8Array(await answer.arrayBuffer());
}

/** Resolves once the engine runs. `files` are saved games to put where it looks, `args` what it is started with. */
export async function start({ canvas, files, args, onStop }) {
  if (!window.WebAssembly) throw new Error('this browser has no WebAssembly, which it needs');
  const [wasm, wad, cfg, extra] = await Promise.all(['engine/websockets-doom.wasm', 'engine/doom1.wad', 'doom.cfg', 'extra.cfg'].map(bytes));
  const said = [];
  await new Promise((resolve, reject) => {
    let failed = false;
    const stop = (why) => {
      if (failed) return;
      failed = true;
      const reason = said.at(-1) ?? String(why?.message ?? why);
      if (running) onStop(reason);
      else reject(new Error(reason));
      running = false;
    };
    window.Module = {
      canvas,
      wasmBinary: wasm,
      noInitialRun: true,
      print: () => {},
      printErr: (text) => {
        if (/error|fail|not |can.t|couldn|unable/i.test(text)) said.push(String(text));
        console.warn(text);
      },
      onAbort: stop,
      quit: (status, error) => {
        // Quit, from the game's own menu: it starts over, and comes back to where one was.
        if (running && status === 0) {
          running = false;
          failed = true;
          location.reload();
          throw error;
        }
        stop(`it ended with code ${status}`);
        throw error;
      },
      onRuntimeInitialized: () => {
        try {
          const { FS } = window.Module;
          FS.writeFile('/doom1.wad', wad);
          FS.writeFile('/doom.cfg', cfg);
          FS.writeFile('/extra.cfg', extra);
          FS.mkdirTree(SAVES);
          for (const [name, data] of Object.entries(files)) FS.writeFile(`${SAVES}/${name}`, data);
          running = true;
          window.callMain(['-iwad', 'doom1.wad', '-window', '-nogui', '-nomusic', '-config', 'doom.cfg', '-extraconfig', 'extra.cfg', ...args]);
          if (!failed) resolve();
        } catch (error) {
          stop(error);
        }
      },
    };
    window.addEventListener('error', (event) => {
      if (/websockets-doom|wasm|unreachable|abort/i.test(`${event.filename} ${event.message}`)) stop(event.message);
    });
    const script = document.createElement('script');
    script.src = 'engine/websockets-doom.js';
    script.onerror = () => stop('it couldn’t be fetched');
    document.body.append(script);
  });
}

/** Loudness now, for trying it out. */
export function loudness() {
  return sounds.map(({ meter, context, gain }) => {
    const wave = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(wave);
    return { state: context.state, gain: gain.gain.value, peak: Math.max(...wave.map(Math.abs)) };
  });
}
