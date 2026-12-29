// Built from canon/harbour-os/files.md ("One tab at a time"). Who has a workspace: a lock of the browser's
// own (Web Locks) named harbour-os-3-files-ID, and a channel on which tabs ask each other to let go.

import { hideCard, showCard } from './card.js';

const PREFIX = 'harbour-os-3-files-';
const SILENCE = 5000;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Asks for the lock. @returns {Promise<{ release: () => void, lost: Promise<void> } | null>} */
function grab(id, options = {}) {
  return new Promise((done, fail) => {
    let lose;
    let got = false;
    const lost = new Promise((fn) => { lose = fn; });
    navigator.locks.request(PREFIX + id, options, (lock) => {
      if (!lock) { done(null); return undefined; }
      return new Promise((release) => { got = true; done({ release, lost }); });
    }).catch((error) => { if (got) lose(); else fail(error); });
  });
}

/** The ids of the workspaces that are open in some tab. */
export async function heldIds() {
  const { held } = await navigator.locks.query();
  return new Set(held.filter((one) => one.name.startsWith(PREFIX)).map((one) => one.name.slice(PREFIX.length)));
}

/** Runs `fn` with the workspace held, or gives false when it is open somewhere. */
export async function whileFree(id, fn) {
  // A tab that was closed just now needs a moment until it has let go.
  const lock = await grab(id, { signal: AbortSignal.timeout(700) }).catch(() => null);
  if (!lock) return false;
  try { await fn(); } finally { lock.release(); }
  return true;
}

/**
 * @param {{ letGo: (erase: boolean) => Promise<void>, changed: () => void }} on `letGo` stops, saves and lets go,
 *   and fails with a reason. `changed` is called when another tab changed the list of workspaces.
 */
export function createTabs({ letGo, changed }) {
  const me = Math.random().toString(36).slice(2);
  const channel = new BroadcastChannel('harbour-os-3-files');
  const listeners = new Set();
  let mine = null;
  let stage = '';
  let going = null;

  const send = (message) => channel.postMessage({ ...message, sender: me });
  channel.addEventListener('message', ({ data }) => {
    if (data.type === 'changed') { changed(); return; }
    if (data.type === 'here' || data.type === 'failed') { for (const fn of listeners) fn(data); return; }
    if (!mine || data.id !== mine) return;
    if (data.type === 'let-go' && !going) {
      stage = 'It is stopping its programs.';
      const id = mine;
      going = letGo(!!data.erase).then(() => { mine = null; }, (error) => send({ type: 'failed', id, why: error.message })).finally(() => { going = null; });
    }
    send({ type: 'here', id: data.id, stage });
  });

  /** Asks whoever has it to let go, until it is free. Gives the lock, or null when it was given up. */
  function persuade(id, { erase = false, silent, said, failed }) {
    const stop = new AbortController();
    let heard = Date.now();
    const listen = (data) => {
      if (data.id !== id) return;
      heard = Date.now();
      if (data.type === 'failed') { end(); failed(data.why); } else said?.(data.stage);
    };
    listeners.add(listen);
    const ping = () => { send({ type: 'let-go', id, erase }); if (Date.now() - heard >= SILENCE) silent(); };
    const timer = setInterval(ping, 1000);
    ping();
    const end = () => { clearInterval(timer); listeners.delete(listen); stop.abort(); };
    const lock = grab(id, { signal: stop.signal }).then((got) => { clearInterval(timer); listeners.delete(listen); return got; }, () => null);
    return { lock, end };
  }

  return {
    say(text) { stage = text; },
    tell: () => send({ type: 'changed' }),
    /** Says that this tab has it from now on, and so answers for it. */
    hold(id) { mine = id; going = null; },
    drop() { mine = null; },

    /**
     * Gives the lock, however long it takes. Shows a card while another tab has it.
     * @param {string} id
     * @param {{ name: string, make: () => Promise<any>, others: () => Promise<{ name: string, open: () => void }[]> }} about
     */
    async take(id, about) {
      // A tab that is reloading needs a moment until its old page has let go.
      let answered = false;
      const hear = (data) => { if (data.id === id) answered = true; };
      listeners.add(hear);
      try {
        for (const start = Date.now(); ;) {
          const lock = await grab(id, { ifAvailable: true });
          if (lock) return lock;
          if (answered || Date.now() - start > 1500) break;
          send({ type: 'who', id });
          await wait(80);
        }
      } finally { listeners.delete(hear); }

      const listed = (await about.others()).map((one) => ({ text: `Open ${one.name}`, press: one.open }));
      const title = `${about.name} is open in another tab of this browser`;
      return new Promise((done) => {
        let list = false; // whether the list of the others is shown
        const others = [
          { text: 'Open another workspace', press: () => { list = true; showCard({ title: 'Your workspaces', text: listed.length ? 'Which one do you want to open here?' : 'There is no other one yet.', buttons: [...listed, { text: 'Back', press: () => { list = false; (free ? freed : first)(); } }] }); } },
          { text: 'New workspace', press: () => about.make().catch((error) => showCard({ title, text: error.message, buttons: [{ text: 'Back', press: () => first() }] })) },
        ];
        const got = (lock) => { clearInterval(watching); hideCard(); done(lock); };
        const anyway = { text: 'Take over anyway', main: true, press: async () => got(await grab(id, { steal: true })) };
        const first = () => {
          showCard({ title, text: 'A workspace can be open in one tab at a time, because two would write over each other. If you take over, the other tab stops its programs, saves and lets go. They start again here.',
            buttons: [{ text: 'Take over here', main: true, press: take }, ...others] });
        };
        const freed = () => showCard({ title: `${about.name} is free again`, text: 'The other tab has let go of it.', buttons: [{ text: 'Open it here', main: true, press: take }, ...others] });
        let asking = null;
        let free = false;
        // It may be closed in the meantime. A tab that only reloads takes it again at once, so nothing is grabbed by itself.
        const watching = setInterval(async () => {
          if (asking) return;
          const now = !(await heldIds()).has(id);
          if (asking || now === free) return;
          free = now;
          if (!list) (free ? freed : first)();
        }, 1000);
        const take = () => {
          let quiet = false;
          const say = (stage) => showCard({ title, text: `Taking over. ${stage || 'Asking the other tab to let go.'}`, busy: true, buttons: [] });
          say('');
          const tried = persuade(id, {
            said: (stage) => { quiet = false; say(stage); },
            silent() {
              if (quiet) return;
              quiet = true;
              showCard({ title: 'The other tab doesn\'t answer', text: 'It may be asleep or have stopped working. You can take over anyway. What happened there since it last saved is lost then, and it can\'t save anything any more, even if it wakes up.', buttons: [{ ...anyway, press: () => { tried.end(); anyway.press(); } }] });
            },
            failed(why) {
              asking = null;
              showCard({ title: 'The other tab couldn\'t save', text: `${why} It keeps the workspace for now. If you take over anyway, what happened there since it last saved is lost.`, buttons: [{ text: 'Try again', main: true, press: take }, { ...anyway, main: false }] });
            },
          });
          asking = tried;
          tried.lock.then((lock) => { if (lock) got(lock); });
        };
        first();
      });
    },

    /** Has another tab let go without saving, because everything is erased. After 5 seconds it is taken away. */
    async wrest(id) {
      const lock = await new Promise((done) => {
        const force = () => { tried.end(); done(grab(id, { steal: true })); };
        const tried = persuade(id, { erase: true, silent: force, failed: () => force() });
        tried.lock.then((got) => { if (got) done(got); });
      });
      return lock;
    },
  };
}
