// Built from harbour-os/runtime.md and parts.md, on Node in a tab, whose calls are the same. What is here is only what
// Harbour OS wants besides: listeners that outlive a restart, and what commands/desktop.md says that every program gets.
// It keeps nothing in the browser. How a save looks is the business of Node in a tab (its NOTES.md, "Saving").
import { inPlace, own } from './commands.js';
import { fromWebContainers } from './older.js';

const ENGINE = '/node-in-a-tab/node-in-a-tab.js';
/** Made afresh at every start, so it is in no save. */
const SYSTEM = '.harbour-os';
const GONE = () => Object.assign(new Error('The runtime isn’t running.'), { code: 'ESRCH' });

const unreachable = (why) => Object.assign(new Error(`${why} Check your network, then reload the page.`), { code: 'ENETUNREACH' });

/** The runtime's own files. When they don't come, that is told in a sentence. */
async function load() {
  try {
    return await Promise.all([import(/* the server has it */ ENGINE), fetch('/node-in-a-tab/pages.json').then((answer) => answer.json())]);
  } catch (error) {
    console.error(error);
    throw unreachable('The runtime’s files couldn’t be loaded.');
  }
}

/** The sites that go through the relay without a question. If Permissions hasn't said after 2 seconds, there is no list. */
async function listed(sites) {
  let timer;
  const late = new Promise((done) => { timer = setTimeout(done, 2000, []); });
  try {
    const hosts = await Promise.race([sites.hosts(), late]);
    return Array.isArray(hosts) ? hosts : [];
  } catch (error) {
    console.error(error);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * What Node in a tab is given for the relay. Which sites it may reach is for Permissions, and nothing of it is kept here:
 * `refused` when a site that isn't on the list refuses web pages, and `answer` before each connection, with what Starting's page's side asks.
 * `recordOf` gives the `id` of a program's record, because Permissions asks in its name.
 */
async function relayed(sites, recordOf) {
  if (!sites) return null;
  return {
    hosts: await listed(sites),
    module: new URL('/relay/connect.js', location.href).href,
    answer: ({ host, old } = {}) => sites.word({ host, old }),
    refused: async ({ host, program = null }) => {
      try {
        return (await sites.may({ host, program: recordOf(program) })) === true;
      } catch (error) {
        console.error(error);
        return false;
      }
    },
  };
}

const refuse = (code, message) => Object.assign(new Error(message), { code });

/**
 * A full path as Node in a tab wants it, below the home folder. What can't be left out is an error and never ignored,
 * because then somebody's work could seem saved and not be.
 */
function below(home, folder) {
  const name = typeof folder === 'string' && folder.startsWith(`${home}/`) ? folder.slice(home.length + 1).replace(/\/+$/, '') : '';
  const names = name.split('/');
  if (names.some((part) => part === '' || part === '.' || part === '..') || names[0] === SYSTEM) throw refuse('EINVAL', `${folder} can’t be saved apart. It has to be the full path of a folder below ${home}.`);
  return name;
}

/** Exits with 3 and prints the first of these that is there and isn't a folder, or is reached through a link. */
const ONLY_FOLDERS = `const fs = require('fs'), [home, ...names] = process.argv.slice(1), real = fs.realpathSync(home);
for (const name of names) {
  try {
    if (fs.realpathSync(home + '/' + name) === real + '/' + name && fs.statSync(home + '/' + name).isDirectory()) continue;
    process.stdout.write(home + '/' + name);
    process.exitCode = 3;
    break;
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  }
}`;

/** Which of these names have something there. Most that were left out of a save are simply missing, and need no program. */
async function thoseThere(files, home, names) {
  const lists = new Map(), there = [];
  const list = (at) => {
    if (!lists.has(at)) lists.set(at, files.list(at).catch((error) => { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []; throw error; }));
    return lists.get(at);
  };
  for (const name of names) {
    let at = home, found = true;
    for (const part of name.split('/')) {
      found = (await list(at)).some((entry) => entry.name === part);
      if (!found) break;
      at = `${at}/${part}`;
    }
    if (found) there.push(name);
  }
  return there;
}

/**
 * The engine leaves a file or a link that is named apart where it is, and says nothing. That is an error here. A real folder
 * that it has no entry for is none: it was made just now, or lies in another that is apart, and its files are in that one.
 * `list` can't tell a link from a folder, so a small program looks.
 */
async function onlyFolders(now, home, names) {
  const there = await thoseThere(now.files, home, names);
  if (!there.length) return;
  const program = await now.run({ command: 'node', args: ['-e', ONLY_FOLDERS, home, ...there], folder: home, env: { HOME: home }, size: { cols: 80, rows: 24 } });
  let said = '';
  program.onOutput((text) => { said += text; });
  const { code } = await program.ended;
  if (code === 3) throw refuse('EINVAL', `${said.trim()} can’t be saved apart, because it is a file or a link, or is reached through one. Nothing was saved.`);
  if (code !== 0) throw refuse('EIO', 'It couldn’t be checked that the folders can be saved apart, so nothing was saved.');
}

export function create(os) {
  let node = null;
  let home = '/home/me';
  /** What was given to us and goes on counting after a restart: how it is given to the one that runs now, and how that ends. */
  const standing = new Set();
  /** What each program's record is called, by what `run` gave. */
  const records = new WeakMap();
  /** The start that no `stop` has been asked after, so that another `start` is this one. */
  let asked = null;
  /** `start` and `stop` take turns: what the next of them waits for, or `null`. */
  let turn = null;

  const engine = () => { if (!node) throw GONE(); return node; };
  function stand(give) {
    const one = { give, end: node ? give(node) : null };
    standing.add(one);
    return () => { standing.delete(one); one.end?.(); one.end = null; };
  }
  /** The next one waits until this is over, but no longer than `longest` from when it began, so that one which hangs doesn't hold up all. */
  function take(work, longest) {
    const before = turn ?? Promise.resolve();
    const done = before.then(work);
    let timer;
    const over = () => new Promise((go) => { timer = setTimeout(go, longest); });
    const mine = before.then(() => Promise.race([done.then(() => {}, () => {}), over()])).then(() => { clearTimeout(timer); if (turn === mine) turn = null; });
    turn = mine;
    return done;
  }
  /** Takes the engine that runs out of use. */
  function detach() {
    const now = node;
    node = null;
    for (const one of standing) one.end = null;
    return now;
  }

  return {
    // One engine at a time: a second `start` while one is under way, or running, is that one, and hears its sentences.
    start({ name, onStage = () => {} }) {
      if (asked) {
        if (asked.name !== name) return Promise.reject(refuse('EBUSY', `The runtime is running for ${asked.name}. Stop it first.`));
        if (!node) {
          asked.said.forEach(onStage);
          asked.hearers.add(onStage);
        }
        return asked.done;
      }
      const one = { name, said: [], hearers: new Set([onStage]) };
      const say = (sentence) => { one.said.push(sentence); one.hearers.forEach((hear) => hear(sentence)); };
      // One limit for all of it: what is left of a stop, the files, and the start of what is in them
      let timer, givenUp = false, why = 'The runtime didn’t stop, so it couldn’t start again within 30 seconds.';
      const late = new Promise((_, failed) => { timer = setTimeout(() => { givenUp = true; failed(unreachable(why)); }, 30_000); });
      const boot = async () => {
        if (givenUp) return late;
        say('Getting ready');
        why = 'The runtime’s files didn’t come within 30 seconds.';
        const coming = (async () => {
          const [[{ start }, { pages }], relay] = await Promise.all([load(), relayed(os?.permissions?.sites, (program) => (program ? records.get(program) : undefined))]);
          if (givenUp) return null;
          why = 'The runtime didn’t start within 30 seconds.';
          // The engine's own sentences are about how it is made, and the person reads those of starting.md
          return start({ name, onStage: () => { if (!givenUp && one.said.at(-1) !== 'Getting ready') say('Getting ready'); }, ...(pages && { pages }), ...(relay && { relay }) });
        })();
        try {
          node = await Promise.race([coming, late]);
        } catch (error) {
          // One that comes after all is shut down, so that it doesn't run beside the next
          if (givenUp) coming.then((tooLate) => tooLate?.stop()).catch((failed) => console.error(failed));
          throw error;
        }
        home = `/home/${name}`;
        for (const standingOne of standing) standingOne.end = standingOne.give(node);
      };
      one.done = Promise.race([take(boot, 30_000), late]).finally(() => clearTimeout(timer));
      one.done.catch(() => { if (asked === one) asked = null; });
      asked = one;
      return one.done;
    },

    async run({ env, record, ...what }) {
      const now = engine();
      const program = await now.run({ ...what, env: own(home, env, await inPlace(now.files, home)) });
      if (record !== undefined) records.set(program, record);
      // "One run of an app, together with anything that run starts by itself." So one that ends well and leaves a server
      // behind goes on until that has ended, too. Canon does this: its command only starts the server, and is done.
      const ended = program.ended.then(async ({ code }) => {
        if (code === 0 && program.serves) await program.empty;
        return { code: Number.isInteger(code) ? code : 1 }; // none at all is a failure
      });
      const itself = program.ended.then(() => {}); // Files, "Coming back": a line that has ended is never run again
      return Object.assign(program, { ended, itself }); // the very object that onPort names
    },

    onPort: (fn) => stand((now) => now.onPort(({ program = null, ...news }) => fn({ ...news, program }))),
    onLink: (fn) => stand((now) => now.onLink(fn)),
    onPageError: (fn) => stand((now) => now.onPageError(fn)),
    // An engine that can't tell of this still starts, and then nothing is told
    onNoAnswer: (fn) => stand((now) => now.onNoAnswer?.(({ program = null, ...news }) => fn({ ...news, program }))),
    // A page keeps a script that was once put into it, so there is nothing to end
    addToPages: (script) => new Promise((done, failed) => {
      stand((now) => { now.addToPages(script).then(done, failed); });
      if (!node) done();
    }),

    files: {
      read: async (path) => engine().files.read(path),
      write: async (path, data) => engine().files.write(path, data),
      list: async (path) => engine().files.list(path),
      makeFolder: async (path) => engine().files.makeFolder(path),
      rename: async (from, to) => engine().files.rename(from, to),
      remove: async (path) => engine().files.remove(path),
      watch: (path, fn) => stand((now) => now.files.watch(path, fn)),
    },

    // The Blobs are the engine's own, so that a piece in which nothing changed is the same object.
    async save({ apart = [] } = {}) {
      const now = engine(), names = apart.map((folder) => below(home, folder));
      const saved = await now.save({ without: [SYSTEM], ...(names.length && { apart: names }) });
      // An engine that doesn't know of `apart` gives one list, with those folders in it
      if (Array.isArray(saved)) {
        if (names.length) throw refuse('ENOTSUP', 'This runtime can’t save folders apart, so nothing was saved.');
        return { pieces: saved, apart: [] };
      }
      const kept = new Set(saved.apart.map(({ folder }) => folder)), left = names.filter((name) => !kept.has(name));
      if (left.length) await onlyFolders(now, home, left);
      return { pieces: saved.pieces, apart: saved.apart.map(({ folder, pieces }) => ({ folder: `${home}/${folder}`, pieces })) };
    },
    // Takes what `save` gives, or the list that was saved before there was `apart`. What was saved while WebContainers were
    // the runtime is such a list too, and is brought back.
    async restore(saved) {
      const now = engine();
      const whole = saved?.pieces !== undefined;
      const pieces = [whole ? saved.pieces : saved].flat();
      const apart = (saved?.apart ?? []).map((one) => ({ folder: below(home, one.folder), pieces: one.pieces }));
      // Node in a tab takes one thing. A list, or anything beside that one thing, is not taken.
      const give = (given) => now.restore({ pieces: given, apart, without: [SYSTEM] });
      if (apart.length) {
        await give(pieces);
        return { older: false };
      }
      try {
        await give(pieces);
      } catch (error) {
        const older = error.code === 'EINVAL' && await fromWebContainers(new Blob(pieces));
        if (!older) throw error;
        await give(older);
        return { older: true };
      }
      return { older: false };
    },

    // What Activity shows. An engine that can't tell of the processes is no reason to say that there are none
    async figures() {
      const now = engine();
      if (!now.figures) throw refuse('ENOSYS', 'This runtime can’t tell what is running in it.');
      const { memory = null, most = null, programs } = await now.figures();
      return { memory, most, programs };
    },

    // What runs now is out of use at once. What is still starting is shut down as soon as it is there
    stop() {
      asked = null;
      const running = detach();
      return take(async () => { await Promise.all([running?.stop(), detach()?.stop()]); }, 10_000);
    },
  };
}
