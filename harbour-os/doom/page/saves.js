// Built from canon/harbour-os/apps/doom.md, "Going on where one left it": carrying saved games between the engine,
// which keeps them in memory, and the app's folder.

import { engine, SAVES } from './engine.js';

/** The place that the menu doesn't show, for what goes on by itself. Its file is resume.dsg in the folder. */
export const ASIDE = 7;
/** How often it saves by itself. The page promises at most a minute. */
export const EVERY = 15_000;

const local = (name) => (name === 'resume.dsg' ? `doomsav${ASIDE}.dsg` : name);
const NAMES = ['resume.dsg', ...[0, 1, 2, 3, 4, 5].map((n) => `doomsav${n}.dsg`)];
const url = (name) => `saved/${name}`;

export async function fetchSaved() {
  const answer = await fetch('saved');
  if (!answer.ok) throw new Error(`what was saved couldn’t be read (${answer.status})`);
  const files = {};
  let prefs = {};
  for (const name of await answer.json()) {
    const one = await fetch(url(name));
    if (!one.ok) throw new Error(`${name} couldn’t be read (${one.status})`);
    if (name === 'prefs.json') prefs = await one.json().catch(() => ({}));
    else files[local(name)] = new Uint8Array(await one.arrayBuffer());
  }
  return { files, prefs };
}

export const savePrefs = (prefs) => fetch(url('prefs.json'), { method: 'PUT', body: JSON.stringify(prefs), keepalive: true }).catch(() => {});

export function keeper(files, onTrouble) {
  const seen = new Map();
  const stamp = (name) => {
    try {
      const { size, mtime } = window.Module.FS.stat(`${SAVES}/${local(name)}`);
      return `${size} ${mtime.getTime()}`;
    } catch {
      return null;
    }
  };
  for (const name of NAMES) if (local(name) in files) seen.set(name, stamp(name));
  let sending = Promise.resolve();
  let due = Infinity;
  let was = 'title';

  async function send(name) {
    const mark = stamp(name);
    if (!mark || seen.get(name) === mark) return;
    const answer = await fetch(url(name), { method: 'PUT', body: window.Module.FS.readFile(`${SAVES}/${local(name)}`) });
    if (!answer.ok) throw new Error(`${answer.status}`);
    seen.set(name, mark);
  }

  return {
    /** Takes to the folder whatever the engine has written. */
    carry() {
      sending = sending.then(async () => {
        for (const name of NAMES) await send(name);
        onTrouble(false);
      }).catch(() => onTrouble(true));
      return sending;
    },
    /** Has the game save now, if somebody alive is in a level and nothing else is going on. */
    now() {
      if (engine.where !== 'level' || !engine.alive || engine.menu || engine.busy) return false;
      engine.saveAside(ASIDE);
      due = performance.now() + EVERY;
      return true;
    },
    /** Called several times a second. The engine's clock counts, so a game that stands still saves no more. */
    watch() {
      const where = engine.where;
      if (where === 'level' && was !== 'level') due = performance.now() + 1500;
      // Somebody who ended their game and went back to the title doesn't want it back.
      if (where === 'title' && was !== 'title') {
        try {
          window.Module.FS.unlink(`${SAVES}/${local('resume.dsg')}`);
        } catch {}
        seen.delete('resume.dsg');
        sending = sending.then(() => fetch(url('resume.dsg'), { method: 'DELETE' })).catch(() => onTrouble(true));
      }
      was = where;
      if (performance.now() >= due) this.now();
      this.carry();
    },
  };
}
