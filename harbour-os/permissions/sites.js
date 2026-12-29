// Built from canon/harbour-os/settings.md ("Sites"), permissions.md, starting.md ("The relay") and canon/parts.md
// (`sites`): which sites that refuse web pages may be reached through our server, the question for one, and the word
// that opens the relay.
//
// Kept for the whole browser in `localStorage["harbour-os-3-sites"]`:
//   { "choice": "none" | "only" | "except" | "all",
//     "added":  [{ "host": HOST, "apps": [NAME] }],   on the first list, typed in or allowed
//     "off":    [HOST],                               taken off the first list, on which they were from the start
//     "except": [HOST] }                              the second list
import { failure } from './errors.js';
import { hasEnded } from './questions.js';

export const KEY = 'harbour-os-3-sites';
const CHOICES = ['none', 'only', 'except', 'all'];
const PREFIX = 'site:';
/** How long a no counts for what asks without a program: long enough for what tries again at once. */
const A_WHILE = 60_000;

/** The name of a site as it is compared, or nothing if it isn't one. */
function nameOf(text) {
  const name = String(text ?? '').trim().toLowerCase().replace(/\.$/, '');
  const labels = name.split('.');
  return name.length <= 253 && labels.every((one) => /^[a-z0-9_-]{1,63}$/.test(one)) && !/^\d+$/.test(labels.at(-1)) ? name : null;
}
function checked(text) {
  const name = nameOf(text);
  if (!name) throw failure('bad_input', 'A site is written as its name, such as `api.example.com`.');
  return name;
}
const refusal = (message) => failure('ERR_HARBOUR_SITE', message);

export function createSites(os, { questions, account, storage = globalThis.localStorage, page = globalThis }) {
  const listeners = new Set();
  /** What the server's relay names for everybody. `null` until it has said. */
  let server = null;
  /** Whether the server says that the connected account is its owner's. `null`: it hasn't said. */
  let owner = null;
  /** Whose account that was said of. `null`: nobody is connected. */
  let person;
  /** host -> the apps of ours that need it */
  let ours = new Map();
  let loading = null;
  /** The word for the relay, and the token it was asked for with. */
  let kept = null;
  let fetching = null;
  /** host -> the question that is up for it */
  const asking = new Map();
  /** "program host" that was told no -> until when that counts */
  const refused = new Map();

  function read() {
    let found = {};
    try { found = JSON.parse(storage?.getItem(KEY)) ?? {}; } catch { /* broken: as good as new */ }
    return {
      choice: CHOICES.includes(found.choice) ? found.choice : 'only',
      added: found.added ?? [],
      off: found.off ?? [],
      except: found.except ?? [],
    };
  }

  /** host -> what needs it, for what is on the first list from the start: our own apps' sites, and the server's own. */
  function first() {
    const others = (server ?? []).filter((host) => !ours.has(host));
    return new Map([...ours, ...others.map((host) => [host, host === 'github.com' ? ['git'] : []])]);
  }

  function only({ added, off } = read()) {
    const list = new Map([...first()].filter(([host]) => !off.includes(host)).map(([host, apps]) => [host, [...apps]]));
    for (const { host, apps } of added) list.set(host, [...new Set([...(list.get(host) ?? []), ...(apps ?? [])])]);
    return [...list].map(([host, apps]) => ({ host, apps }));
  }

  function state() {
    const now = read();
    return {
      choice: now.choice, only: only(now), except: [...now.except], server: [...(server ?? [])],
      owner: account.connected() && owner === true,
    };
  }

  function tell() {
    for (const fn of [...listeners]) try { fn(state()); } catch (error) { console.error(error); }
  }

  // --- What the server and Apps say

  async function serverHosts() {
    const found = os.starting?.relay
      ? await os.starting.relay()
      : (await (await page.fetch('/relay/', { cache: 'no-store', signal: AbortSignal.timeout(5000) })).json()).hosts;
    return found.map(nameOf).filter(Boolean);
  }

  async function ownSites() {
    const found = new Map();
    for (const app of (await os.apps?.list?.()) ?? []) {
      for (const site of app.sites ?? []) {
        const host = site?.relay === true && nameOf(site.host);
        if (host) found.set(host, [...new Set([...(found.get(host) ?? []), app.name])]);
      }
    }
    return found;
  }

  /** Asks once. What couldn't be had is asked for again the next time. */
  function load() {
    loading ??= Promise.allSettled([serverHosts(), ownSites()]).then(([hosts, apps]) => {
      if (hosts.status === 'fulfilled') server = hosts.value;
      if (apps.status === 'fulfilled') ours = apps.value;
      if (hosts.status === 'rejected' || apps.status === 'rejected') loading = null;
      tell();
    });
    return loading;
  }

  // --- What is allowed

  /** Whether the server would not take it anywhere, and why. */
  function beyond(host) {
    if (server && !server.length) return `This server passes nothing on, so \`${host}\` can’t be reached from here.`;
    if (server && !server.includes(host) && !(account.connected() && owner !== false)) {
      return `This server lets only its owner reach other sites, and \`${host}\` isn’t on its list. Connect GitHub if that is you.`;
    }
    return null;
  }

  /** `true` without a question, `false`, or `null` if one has to be asked. */
  function verdict(host) {
    const now = read();
    if (beyond(host) || now.choice === 'none') return false;
    if (now.choice === 'all') return true;
    if (now.choice === 'except') return !now.except.includes(host);
    return only(now).some((one) => one.host === host) ? true : null;
  }

  async function hosts() {
    await load();
    const all = [...new Set([...(server ?? []), ...ours.keys(), ...only().map((one) => one.host)])];
    return all.filter((host) => verdict(host) === true);
  }

  // --- The lists

  function write(next) {
    try {
      storage.setItem(KEY, JSON.stringify(next));
    } catch {
      throw failure('failed', 'The browser would not keep it. Its storage for this site may be full or switched off.');
    }
    changed();
  }

  /** After any change: waiting questions that it answers are answered. */
  function changed() {
    prune();
    for (const [host, question] of asking) {
      const now = verdict(host);
      if (now !== null) questions.settle(question.id, now);
    }
    tell();
  }

  /** What the Store shows as allowed goes when the site has gone from the list, here or in another workspace. */
  function prune() {
    const { added } = read();
    for (const app of os.records.all('apps')) {
      const left = (app.allowed ?? []).filter((one) => !one.id.startsWith(PREFIX) || added.some((site) => PREFIX + site.host === one.id));
      if (left.length !== (app.allowed ?? []).length) os.records.change('apps', app.id, { allowed: left });
    }
  }

  /** Puts a site on the first list, for the app that wanted it. */
  function add(host, app) {
    const now = read();
    const name = app?.name;
    const before = now.added.find((one) => one.host === host);
    const apps = [...new Set([...(before?.apps ?? []), ...(name ? [name] : [])])];
    write({ ...now, added: [...now.added.filter((one) => one.host !== host), { host, apps }], off: now.off.filter((one) => one !== host) });
    if (!app) return;
    const record = os.records.get('apps', app.id);
    if (!record) return;
    const others = (record.allowed ?? []).filter((one) => one.id !== PREFIX + host);
    os.records.change('apps', app.id, { allowed: [...others, { id: PREFIX + host, text: `Reach ${host} through our server` }] });
  }

  /** Takes a site off the first list, which is how what was allowed for an app is taken back. */
  function remove(host) {
    const now = read();
    write({ ...now, added: now.added.filter((one) => one.host !== host), off: [...new Set([...now.off, host])] });
  }

  async function set({ choice, only: listed, except } = {}) {
    if (choice !== undefined && !CHOICES.includes(choice)) throw failure('bad_input', `\`choice\` is one of ${CHOICES.join(', ')}.`);
    const names = listed?.map((one) => checked(typeof one === 'string' ? one : one?.host));
    const without = except?.map(checked);
    await load();
    const next = read();
    if (choice !== undefined) next.choice = choice;
    if (without) next.except = [...new Set(without)];
    if (names) {
      const before = only(next);
      const start = first();
      next.added = [...new Set(names)]
        .filter((host) => !start.has(host) || next.added.some((one) => one.host === host))
        .map((host) => ({ host, apps: next.added.find((one) => one.host === host)?.apps ?? [] }));
      const gone = before.map((one) => one.host).filter((host) => !names.includes(host));
      next.off = [...new Set([...next.off, ...gone])].filter((host) => !names.includes(host));
    }
    write(next);
  }

  // --- The question

  function raise(host, program, instead) {
    const record = program === undefined ? undefined : os.records.get('programs', program);
    const app = os.records.get('apps', record?.app);
    const question = { program, waiting: instead?.waiting.splice(0) ?? [] };
    asking.set(host, question);
    if (instead) questions.settle(instead.id, false); // nobody waits for it any more
    let pressed = false;
    const before = new Set(questions.which(() => true));
    const answer = questions.ask({
      app: app?.id ?? 'terminal',
      for: program,
      text: `Let ${app?.name ?? 'a program'} reach ${host} through our server? That site refuses web pages. Our server passes everything on encrypted and can’t read it. Whether the site allows it is between you and them. “Allow” counts for every program in this browser.`,
    }, {
      onAnswer(yes) {
        pressed = true;
        try {
          if (yes) add(host, app);
        } catch (error) {
          os.desktop.notice({ text: error.message, bad: true }); // the yes still counts, this once
        }
      },
    });
    question.id = questions.which(() => true).find((id) => !before.has(id));
    answer.then(({ allow }) => {
      if (asking.get(host) === question) asking.delete(host);
      // Nobody pressed anything: its program ended, and that is no answer for the others.
      const ended = !pressed && !allow && program !== undefined && hasEnded(os.records.get('programs', program));
      for (const one of question.waiting) {
        if (ended && one.program !== program) { wait(host, one.program).then(one.resolve); continue; }
        // With no program there is no next start to wait for, so the no must run out by itself.
        if (pressed && !allow) refused.set(`${one.program} ${host}`, one.program === undefined ? Date.now() + A_WHILE : Infinity);
        one.resolve(allow);
      }
    }, () => question.waiting.forEach((one) => one.resolve(false)));
    return question;
  }

  /** Waits for the one question about this host. */
  function wait(host, program) {
    const now = verdict(host);
    if (now !== null) return Promise.resolve(now);
    if (Date.now() < refused.get(`${program} ${host}`)) return Promise.resolve(false);
    if (program !== undefined) {
      const record = os.records.get('programs', program);
      if (record && hasEnded(record)) return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      let question = asking.get(host);
      // One that was asked for no program marks nobody as waiting. So it is asked again, for the first program that waits.
      if (!question || (question.program === undefined && program !== undefined)) question = raise(host, program, question);
      question.waiting.push({ program, resolve });
    });
  }

  async function may({ host, program } = {}) {
    const name = nameOf(host);
    if (!name) return false;
    await load();
    return wait(name, program ?? undefined);
  }

  // --- The word

  async function askWord(token) {
    const asked = person;
    const response = await page.fetch('/relay/word', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(token ? { token } : {}), signal: AbortSignal.timeout(20_000),
    });
    const answer = response.ok ? await response.json() : null;
    if (!answer?.word) throw new Error(`status ${response.status}`);
    // An answer that comes after somebody else has connected says nothing about them.
    if (typeof answer.owner === 'boolean' && answer.owner !== owner && asked === person) { owner = answer.owner; tell(); }
    const ends = typeof answer.ends === 'number' ? answer.ends * (answer.ends < 1e12 ? 1000 : 1) : Date.parse(answer.ends);
    return { word: answer.word, ends: ends || Date.now() + 60_000, token };
  }

  async function word({ host, old } = {}) {
    const name = nameOf(host);
    if (!name) throw refusal('That isn’t the name of a site.');
    await load();
    const check = () => {
      if (verdict(name) === true) return;
      throw refusal(beyond(name) ?? (read().choice === 'none'
        ? `Reaching sites through our server is switched off here, so \`${name}\` can’t be reached. Settings changes that, under Sites.`
        : `\`${name}\` isn’t allowed through our server. Settings changes that, under Sites.`));
    };
    check();
    const token = (account.connected() && (await account.fresh())) || undefined;
    if (!kept || kept.word === old || kept.token !== token || kept.ends - Date.now() < 60_000) {
      if (!fetching || fetching.token !== token) {
        const mine = { token };
        mine.promise = askWord(token).finally(() => { if (fetching === mine) fetching = null; });
        fetching = mine;
      }
      try {
        kept = await fetching.promise;
      } catch {
        throw refusal(`Our server can’t be asked for the way to \`${name}\` just now. Try again in a little while.`);
      }
    }
    // It may have been taken off the list, or the server may have said whose it is, meanwhile.
    check();
    return kept.word;
  }

  return {
    state,
    set,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    hosts,
    may,
    word,
    remove: (host) => remove(checked(host)),
    add: (host, app) => add(checked(host), app),
    prune,
    /** Everything is erased. */
    clear() {
      storage?.removeItem(KEY);
      kept = null;
      refused.clear();
      changed();
    },
    begin() {
      // Whose the server is, is only said together with a word.
      const learn = () => {
        // By name: somebody else may connect without a Disconnect in between, and a renewed token is the same person's.
        const now = account.connected() ? account.state().account : null;
        if (now === person) return;
        person = now;
        owner = null;
        kept = null;
        changed();
        if (now !== null) load().then(async () => {
          if (server?.length) kept = await askWord(await account.fresh());
        }).catch(() => {});
      };
      account.on(learn);
      page.addEventListener?.('storage', ({ key }) => { if (key === null || key === KEY) changed(); });
      // Only when every part has begun may Apps and Starting be asked.
      queueMicrotask(() => { load(); learn(); });
    },
  };
}
