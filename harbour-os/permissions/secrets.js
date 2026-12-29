// Built from canon/harbour-os/permissions.md and settings.md ("Where secrets are").
//
// Kept in the browser's own storage, `localStorage["harbour-os-3-permissions"]`, which no program can reach:
//   { "browser":    { "github": TEXT, "github-renew": TEXT, "ai": TEXT },   the same in every workspace
//     "account":    { "account": NAME, "by": "app" or "token", "ends": TIME or null, "known": whether it was ever connected
//                     on GitHub's page, "over": whether GitHub has ended it },   about `github`, and nothing secret
//     "mark":       TEXT,                                            this browser's own, see grants.js
//     "workspaces": { ID: { "app:APP:SETTING": TEXT } },            an app's own secrets
//     "revoked":    { ID: ["github"] },                             removed while that workspace was closed
//     "press":      { "id": TEXT, "by": "app", "token" or "off" } }  the newest thing done about the GitHub account
// It is localStorage, and not IndexedDB, so that `hide` can answer at once.
import { failure } from './errors.js';

const KEY = 'harbour-os-3-permissions';
const BROWSER_WIDE = ['github', 'github-renew', 'ai'];
const APP_SECRET = /^app:[^:]+:.+$/;
/** A shorter "secret" isn't covered: hiding every `1` on the screen would help nobody. */
const SHORTEST = 6;

/** First four, some dots, last four. A short one is all dots, or most of it would show. */
const mask = (secret) => (secret.length < 12 ? '••••••••' : `${secret.slice(0, 4)}••••••••${secret.slice(-4)}`);

/** `ai` may be kept as a record of a service: then its key is the secret, and not the whole of it. */
function partsOf(text) {
  if (!text.startsWith('{')) return [text];
  try {
    const found = Object.entries(JSON.parse(text)).filter(([name, value]) => /key|token|secret/i.test(name) && typeof value === 'string');
    return found.length ? found.map(([, value]) => value) : [text];
  } catch {
    return [text];
  }
}

/** @param {() => string} workspace gives the id of the open workspace */
export function createStore(workspace, storage = globalThis.localStorage) {
  let raw;
  let state;
  let covers;
  /** GitHub's tokens change several times a day, and a program may still print one that it was given before. */
  const past = new Set();

  function read() {
    const now = storage?.getItem(KEY) ?? null;
    if (state && now === raw) return state;
    for (const name of ['github', 'github-renew']) if (state?.browser[name]) past.add(state.browser[name]);
    raw = now;
    covers = null;
    let kept = {};
    try { kept = JSON.parse(now) ?? {}; } catch { /* broken: as good as empty */ }
    state = { browser: kept.browser ?? {}, account: kept.account ?? {}, mark: kept.mark, workspaces: kept.workspaces ?? {}, revoked: kept.revoked ?? {}, press: kept.press };
    return state;
  }

  function write(change) {
    const next = structuredClone(read());
    change(next);
    try {
      storage.setItem(KEY, JSON.stringify(next));
    } catch {
      // The browser's own message could quote what was being written.
      throw failure('failed', 'The browser would not keep it. Its storage for this site may be full or switched off.');
    }
  }

  const shelf = (kept, name) => (BROWSER_WIDE.includes(name) ? kept.browser : kept.workspaces[workspace()]);

  function check(name) {
    if (!BROWSER_WIDE.includes(name) && !APP_SECRET.test(name)) {
      throw failure('bad_input', 'A secret is called `github`, `github-renew`, `ai` or `app:ID:SETTING`.');
    }
  }

  let passing = []; // what is secret for some minutes: `{ seen, until }`

  const pressed = (by) => ({ id: crypto.randomUUID(), by });

  return {
    KEY,
    /** The newest thing done about the GitHub account, in any tab. An answer to an older one counts for nothing. */
    press: () => read().press,
    /** @param {'app' | 'token' | 'off'} by @returns {string} its id */
    newPress(by) {
      const press = pressed(by);
      write((kept) => { kept.press = press; });
      return press.id;
    },
    get: (name) => shelf(read(), name)?.[name],

    set(name, text) {
      check(name);
      if (typeof text !== 'string' || !text.trim()) throw failure('bad_input', 'There is nothing to keep: the key is empty.');
      write((kept) => {
        // What was known was about another token.
        if (name === 'github') {
          delete kept.browser['github-renew'];
          kept.account = { known: kept.account?.known };
          kept.press = pressed('token');
        }
        if (BROWSER_WIDE.includes(name)) kept.browser[name] = text.trim();
        else (kept.workspaces[workspace()] ??= {})[name] = text.trim();
      });
    },

    remove(name) {
      check(name);
      write((kept) => { delete shelf(kept, name)?.[name]; });
    },

    /** A word that no file from elsewhere can know. Gives nothing until one was made. */
    mark({ make = false } = {}) {
      if (!read().mark && make) write((kept) => { kept.mark = crypto.randomUUID(); });
      return read().mark;
    },

    /** What is known about the GitHub account, at once and without its tokens. */
    about: () => read().account,

    /** Changes the account in one step, so that no other tab sees half of it. `null` takes a token away. */
    setGithub({ token, renew, about }) {
      write((kept) => {
        for (const [name, text] of [['github', token], ['github-renew', renew]]) {
          if (text === null) delete kept.browser[name];
          else if (text !== undefined) kept.browser[name] = text;
        }
        if (about) kept.account = about;
      });
    },

    names: () => [...Object.keys(read().browser), ...Object.keys(read().workspaces[workspace()] ?? {})],

    drop(id) {
      write((kept) => {
        delete kept.workspaces[id];
        delete kept.revoked[id];
      });
    },

    clear() {
      storage?.removeItem(KEY);
    },

    /** Marks a permission as taken back in workspaces that aren't open, to be applied when they are. */
    revoke(name, ids) {
      write((kept) => { for (const id of ids) kept.revoked[id] = [...new Set([...(kept.revoked[id] ?? []), name])]; });
    },

    revoked: () => read().revoked[workspace()] ?? [],
    forgetRevoked: () => write((kept) => { delete kept.revoked[workspace()]; }),

    /** Covers something that is secret for some minutes only, such as the code of a sign-in. It is kept nowhere else. */
    hideForNow(secret, ms = 15 * 60_000) {
      if (String(secret ?? '').length < SHORTEST) return;
      // A terminal breaks it over several lines, with a frame around them.
      const seen = [...String(secret)].map((letter) => letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(?:[ \\t]*[\u2500-\u257f|]?[ \\t]*\\r?\\n[ \\t]*[\u2500-\u257f|]?[ \\t]*)?');
      passing.push({ seen: new RegExp(seen, 'g'), until: Date.now() + ms });
    },

    hide(text) {
      if (typeof text !== 'string' || !text) return text;
      if (passing.length) {
        passing = passing.filter(({ until }) => until > Date.now());
        text = passing.reduce((all, { seen }) => all.replace(seen, () => '•'.repeat(8)), text);
      }
      const kept = read();
      covers ??= [...past, ...Object.values(kept.browser), ...Object.values(kept.workspaces).flatMap((one) => Object.values(one))]
        .flatMap(partsOf)
        .filter((secret) => secret.length >= SHORTEST)
        // Also as it looks inside an address.
        .flatMap((secret) => [...new Set([secret, encodeURIComponent(secret)])].map((seen) => [seen, mask(secret)]))
        // The longest first, so that a secret that holds another one is covered whole.
        .sort((a, b) => b[0].length - a[0].length);
      return covers.reduce((all, [secret, covered]) => all.replaceAll(secret, () => covered), text);
    },
  };
}
