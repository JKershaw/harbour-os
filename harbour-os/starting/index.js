// Built from canon/harbour-os/starting.md and canon/parts.md: from opening the page to a working desktop.
// It keeps nothing of a workspace in the browser. The page itself counts in `sessionStorage`, as
// `harbour-os-3-reloads`, how often it reloaded to get away from an old service worker. The server's page at
// `/auth/github/callback` hands Permissions its answer in `sessionStorage`, as `harbour-os-3-github`.
import { createSequence } from './sequence.js';
import { ROOT, putCommands } from './commands.js';
import { wouldLose, TELL_TYPED, TYPED_FOR } from './losing.js';
import { describeFailure, isFull } from './failure.js';
import { createStall, howFar, waitingFor } from './slow.js';
import { showLine, showFailure } from './screen.js';
import { registerWelcome } from './welcome.js';
import { startShip } from './ship.js';
import { watchVersion } from './version.js';

export function create(os) {
  const page = typeof document === 'undefined' ? null : document;
  const version = page?.querySelector('meta[name="harbour-version"]')?.content || 'dev';
  const listeners = new Set();
  let stage = 'Getting ready';
  let ready = false;
  /** The step of `sequence.js` that is under way. */
  let phase = 'lock';

  // At `/stack` the server's page lies over the desktop, which starts without a word behind it.
  const atStack = page !== null && globalThis.location?.pathname === '/stack';
  /** What the card says, once a start has failed. Files has its own, while it waits for the person. */
  let card = null;
  const inFiles = () => {
    try {
      return os.files.state().blocked ?? null;
    } catch {
      return null; // It can't say yet.
    }
  };
  const inProgress = () => {
    try {
      return os.files.state().progress ?? null;
    } catch {
      return null;
    }
  };
  /** Whether loading the page now would lose something. A first start has changed nothing that is saved. */
  const unsaved = () => {
    if (!sequence.atRisk()) return false;
    try {
      const { saved } = os.files.state();
      return saved !== 'saved' && saved !== 'without packages';
    } catch {
      return true;
    }
  };
  const stall = createStall(() => tell());
  /** What the screen says while it starts, or `null` once the desktop can be used. */
  const now = () => {
    if (ready) return null;
    const sentence = howFar(stage, inProgress());
    if (!stall.level) return { sentence };
    return { sentence, second: waitingFor(phase, unsaved()), offer: stall.level > 1 };
  };
  /** What `status` says as `stage`: the same, in one piece, and since when nothing has moved. */
  const said = () => {
    const shown = now();
    if (!shown) return stage;
    if (!shown.second) return shown.sentence;
    return `${shown.sentence.replace(/[.…]+$/, '')}. Nothing has moved for ${stall.seconds} seconds. ${shown.second}`;
  };
  const state = () => ({ version, stage: said(), ready, blocked: card ?? inFiles() });
  const tell = () => {
    // Waiting for the person, or for a button on a card, isn't taking long.
    stall.at(ready || card || inFiles() ? null : JSON.stringify([phase, stage, inProgress()?.done ?? null]));
    for (const fn of [...listeners]) {
      try {
        fn(state());
      } catch (error) {
        console.error(error);
      }
    }
  };
  const on = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  // The browser's offer to install. The page caught it, because it can come before this.
  let offer = null;
  const takeOffer = () => {
    const event = window.harbourInstall ?? null;
    if (event === offer) return;
    offer = event;
    // An offer can be used once.
    event?.userChoice?.then(() => {
      if (offer !== event) return;
      offer = window.harbourInstall = null;
      tell();
    });
    tell();
  };
  if (page) {
    takeOffer();
    addEventListener('harbour-install', takeOffer);
    addEventListener('appinstalled', () => {
      window.harbourInstall = null;
      takeOffer();
    });
  }

  // Fetched once and kept, so that a restart works when a newer version is on the server.
  let pack = null;
  const commands = () => {
    pack ??= fetch(page.querySelector('meta[name="harbour-commands"]').content)
      .then((response) => {
        if (!response.ok) throw new Error(`The commands couldn’t be fetched (${response.status}).`);
        return response.json();
      })
      .catch((error) => {
        pack = null;
        throw error;
      });
    return pack;
  };

  // ---- The relay. Page: canon/harbour-os/starting.md, "The relay"

  const RELAY = '/relay/';
  const SETTINGS = `${ROOT}/relay.json`;
  let known = '';

  /** The hosts that the server's relay reaches. Asked each time, because the server may have started again since. */
  async function relay() {
    let hosts = [];
    try {
      const response = await fetch(RELAY, { cache: 'no-store' });
      const said = response.ok ? await response.json() : {};
      if (Array.isArray(said.hosts)) hosts = said.hosts;
    } catch { /* then there is none */ }
    const text = JSON.stringify({ hosts });
    if (text !== known) {
      known = text;
      await os.runtime.files.write(SETTINGS, new TextEncoder().encode(text)).catch((error) => { known = ''; console.warn('Relay:', error.message); });
    }
    return hosts;
  }

  const sequence = createSequence(os, {
    atStack,
    step(name) {
      phase = name;
    },
    say(sentence) {
      stage = sentence;
      tell();
    },
    ready(value) {
      ready = value;
      if (value) stage = 'Ready';
      tell();
    },
    putCommands: async () => {
      await putCommands(os.runtime, await commands());
      // Nobody waits for the server: without it, everything but this works.
      known = '';
      relay();
    },
    fail(failure) {
      console.error(failure.error);
      const told = describeFailure({ ...failure, chromium: Boolean(globalThis.navigator?.userAgentData?.brands.some((b) => b.brand === 'Chromium')) });
      // Only when there is no room (files/room.md), and only where the work has been read.
      const copy = isFull(failure.error) ? failure.copy : null;
      card = { why: told.title, choices: ['Reload the page', ...(copy ? ['Take a copy'] : [])] };
      if (page) showFailure(page, told, copy);
      tell();
    },
  });

  /** Puts up the line and the card, the Welcome screen, and everything that waits for the person or the browser. */
  function begin() {
    if (!page) return;
    on(() => {
      // From here on the desktop is shown. A restart doesn't take it away again.
      if (ready) page.documentElement.classList.remove('starting-up');
      showLine(page, now());
    });
    // Files says when its card comes and goes, and whoever asks here hears of it.
    let waiting = JSON.stringify([null, null]);
    os.files.on?.(() => {
      const next = JSON.stringify([inFiles()?.why ?? null, ready ? null : inProgress()?.done ?? null]);
      if (next === waiting) return;
      waiting = next;
      tell();
    });
    registerWelcome(os, () => ready);
    // What is typed into a program's page is only in that page until the program has written it down, which nothing
    // here can see. So each page says when somebody types, and for a moment after it the browser asks.
    let typedAt = -Infinity;
    addEventListener('message', (event) => {
      if (event.data?.harbourStarting === 'typed') typedAt = performance.now();
    });
    os.runtime.addToPages(TELL_TYPED).catch((error) => console.warn('Pages:', error.message));
    addEventListener('beforeunload', (event) => {
      if (!sequence.atRisk()) return;
      let lose = true;
      try {
        const { saved, typed } = os.files.state();
        lose = performance.now() - typedAt < TYPED_FOR || wouldLose({ saved, typed, programs: ready ? os.records.all('programs') : [], textOf: (id) => os.programs.text(id) });
      } catch (error) {
        console.error(error);
      }
      if (!lose) return;
      event.preventDefault();
      event.returnValue = '';
    });
  }

  async function launch() {
    if (page) {
      const ship = startShip(os, { atStack });
      on((now) => ship.update(now));
    }
    tell();
    // Started now, so that it is there when the runtime is.
    commands().catch(() => {});
    if (await sequence.start()) watchVersion(os, version);
  }

  return { state, on, installer: () => offer, restart: (options) => sequence.restart(options), relay, begin, launch };
}
