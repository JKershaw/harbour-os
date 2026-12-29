// Built from canon/harbour-os/starting.md and canon/parts.md: from opening the page to a working desktop.
// It keeps nothing of a workspace in the browser. The page itself counts in `sessionStorage`, as
// `harbour-os-3-reloads`, how often it reloaded to get away from an old service worker. The server's page at
// `/auth/github/callback` hands Permissions its answer in `sessionStorage`, as `harbour-os-3-github`.
import { createSequence } from './sequence.js';
import { ROOT, putCommands } from './commands.js';
import { wouldLose, TELL_TYPED, TYPED_FOR } from './losing.js';
import { describeFailure } from './failure.js';
import { showLine, showFailure } from './screen.js';
import { registerWelcome } from './welcome.js';
import { startShip } from './ship.js';
import { watchVersion } from './version.js';

export function create(os) {
  const page = typeof document === 'undefined' ? null : document;
  const version = page?.querySelector('meta[name="harbour-version"]')?.content || 'dev';
  const listeners = new Set();
  let stage = 'Starting up';
  let ready = false;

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
  const state = () => ({ version, stage, ready, blocked: card ?? inFiles() });
  const tell = () => {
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
      const said = describeFailure({ ...failure, chromium: Boolean(globalThis.navigator?.userAgentData?.brands.some((b) => b.brand === 'Chromium')) });
      card = { why: said.title, choices: ['Reload the page'] };
      if (page) showFailure(page, said);
      tell();
    },
  });

  /** Puts up the line and the card, the Welcome screen, and everything that waits for the person or the browser. */
  function begin() {
    if (!page) return;
    on(() => showLine(page, ready ? null : stage));
    // Files says when its card comes and goes, and whoever asks here hears of it.
    let waiting = null;
    os.files.on?.(() => {
      const now = inFiles()?.why ?? null;
      if (now === waiting) return;
      waiting = now;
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
