// Built from canon/harbour-os/settings/ais.md: every AI there could be here and how it stands, from what Apps,
// Assistant and Outside say, and `ais.json` with the same for programs. Looking costs nothing: no AI is asked.
//
// An AI whose state none of them can say has `state: null`. It is shown so, and left out of the file.

export const FOLDER = '/home/me/.harbour-os';
export const FILE = `${FOLDER}/ais.json`;
const ASK = "'Say the one word: ready'";

/** Those of our list that the page names, with the command that asks each for one answer. */
const CODERS = [['Claude Code', 'claude', `claude -p ${ASK}`], ['Pi', 'pi', `pi -p ${ASK}`], ['Kimi Code', 'kimi', `kimi -p ${ASK}`]];
const CODING = ['files', 'jobs', 'checking'];
export const GOOD_FOR = { desktop: 'using the desktop', files: 'changing files', jobs: 'taking on jobs', checking: 'checking somebody else’s work' };
export const STATES = { cannot: 'Can’t run here', missing: 'Not installed', signed_out: 'Not signed in', in_use: 'In use', ready: 'Ready' };

const sentence = (text) => {
  const said = String(text ?? '').trim();
  return !said || /[.!?]$/.test(said) ? said : `${said}.`;
};
/** The reason that was found, and that nothing can be done about it here, in one sentence. */
function cannot(why, instead) {
  const first = String(why ?? '').split(/(?<=[.!?])\s/)[0].trim().replace(/[.!?]+$/, '') || 'It can’t run in this browser';
  const other = String(instead ?? '').trim().replace(/[.!?]+$/, '');
  return `${first}, so nothing here can change that${other ? ` (instead: ${other})` : ''}.`;
}
const alive = (program) => !['stopped', 'crashed'].includes(program.state);

/** `signed_in` says by which settings or files one sees it. A name with a slash is a file. */
export function signs(signedIn) {
  const all = Array.isArray(signedIn) ? signedIn : [...(signedIn?.settings ?? []), ...(signedIn?.files ?? [])];
  const names = all.filter((one) => typeof one === 'string');
  return { settings: names.filter((one) => !one.includes('/')), files: names.filter((one) => one.includes('/')) };
}

/** Why the small one can't run, where the Assistant has no `ready()`. `undefined` when nothing speaks against it. */
async function noGraphics() {
  const gpu = globalThis.navigator?.gpu;
  if (!gpu) return 'This browser has no WebGPU.';
  const adapter = await gpu.requestAdapter().catch(() => null);
  return adapter ? undefined : 'This browser has WebGPU and finds no graphics card.';
}

export function createAis(os) {
  const listeners = new Set();
  let known = null;
  let written = null;
  let looking = null;
  let again = false;
  let soon = null;

  /** Whether a file is there. It is never read. */
  async function there(path) {
    const full = path.replace(/^~/, '/home/me');
    const at = full.lastIndexOf('/');
    try {
      return (await os.runtime.files.list(full.slice(0, at))).some((one) => one.name === full.slice(at + 1));
    } catch {
      return false;
    }
  }

  async function assistants() {
    // `ready()` gives `service` and `small` each as one of the words of `ais.json`, and `why` with the small one.
    const said = os.assistant?.ready ? await os.assistant.ready() : null;
    const own = { key: 'assistant', name: 'Assistant', command: null, good_for: ['desktop'] };
    const unset = { why: 'No service and key are filled in for it.', step: 'Fill in a key' };
    // What **Try it** hands to `ask(which)`. An Assistant that has no `ask` can't be tried.
    const can = (which) => (typeof os.assistant?.ask === 'function' ? { ask: which } : {});
    // Without `ready()` a kept key says too little: it isn't known which service and model go with it.
    const rows = [said
      ? { ...own, ...can('service'), state: said.service, ...(said.service === 'signed_out' ? unset : {}) }
      : { ...own, state: null, why: 'Whether it is set up can’t be told here. Its form below says.' }];
    // `limit` is for the screen: `ais.json` keeps to its four fields.
    const small = { key: 'small', name: 'Small AI in this browser', command: null, good_for: ['desktop'], limit: 'one or two steps at a time', ...can('small') };
    const state = said ? said.small : null;
    const why = said ? said.why : await noGraphics();
    if (state === 'cannot' || (!said && why)) rows.push({ ...small, state: 'cannot', why: cannot(why) });
    else if (state === 'missing') rows.push({ ...small, state, why: sentence(why || 'It hasn’t been downloaded yet'), step: 'Install' });
    else if (state) rows.push({ ...small, state });
    else rows.push({ ...small, state: null, why: 'Whether it has been downloaded can’t be told here.' });
    return rows;
  }

  async function coders() {
    const list = (await os.apps?.list?.()) ?? [];
    const tried = (await os.apps?.tried?.()) ?? [];
    const apps = os.records.all('apps');
    const programs = os.records.all('programs') ?? [];
    return Promise.all(CODERS.map(async ([name, command, ask]) => {
      const entry = list.find((one) => one.name === name);
      const trial = tried.find((one) => one.name === name);
      const source = entry?.source ?? trial?.source;
      const app = apps.find((one) => (source && one.source === source) || one.name === name);
      const row = { key: command, name, command, good_for: entry?.good_for ?? CODING, ask, source, app: app?.id };
      if (trial && (trial.starts === false || trial.does === false)) {
        return { ...row, state: 'cannot', why: cannot(trial.why || 'It was tried here and didn’t work', trial.instead) };
      }
      if (!app) return { ...row, state: 'missing', why: 'It isn’t installed in this workspace.', step: 'Install' };
      const by = signs(entry?.signed_in ?? (app.wants ?? []).filter((want) => want.secret).map((want) => want.name));
      const signed = by.settings.some((setting) => app.settings?.[setting]) || (await Promise.all(by.files.map(there))).includes(true);
      if (!signed) return { ...row, state: 'signed_out', why: 'No key is filled in for it, and nothing shows that somebody has signed in.', step: 'Sign in' };
      return { ...row, state: programs.some((one) => one.app === app.id && alive(one)) ? 'in_use' : 'ready' };
    }));
  }

  async function outside() {
    const row = { key: 'outside', name: 'An AI on your own computer', command: null, good_for: ['desktop'] };
    if (!os.outside?.who) return { ...row, state: null, why: 'Whether one is connected can’t be told here.' };
    if (await os.outside.who()) return { ...row, state: 'in_use' };
    return { ...row, state: 'signed_out', why: 'None is connected.', step: 'Connect' };
  }

  async function write(rows) {
    // The folder is there only while the runtime is, and is made afresh at every start.
    if (!os.runtime?.files || !os.starting.state()?.ready) {
      written = null;
      return;
    }
    const text = JSON.stringify(rows.filter((row) => row.state).map(({ name, command, state, good_for: goodFor }) => ({ name, command, state, good_for: goodFor })));
    if (text === written) return;
    try {
      await os.runtime.files.makeFolder(FOLDER).catch(() => {});
      await os.runtime.files.write(FILE, new TextEncoder().encode(text));
      written = text;
    } catch (error) {
      console.warn('Settings: ais.json could not be written:', error.message);
    }
  }

  async function once() {
    const rows = [...await assistants(), ...await coders(), await outside()];
    await write(rows);
    if (JSON.stringify(rows) === JSON.stringify(known)) return;
    known = rows;
    for (const fn of [...listeners]) fn(rows);
  }

  /** Looks again. One look at a time, and another afterwards if asked during it. */
  function look() {
    if (looking) {
      again = true;
      return looking;
    }
    looking = (async () => {
      try {
        do {
          again = false;
          await once();
        } while (again);
      } finally {
        looking = null;
      }
    })();
    return looking;
  }
  const later = () => {
    clearTimeout(soon);
    soon = setTimeout(() => look().catch((error) => console.warn('Settings:', error.message)), 200);
    soon.unref?.();
  };

  return {
    look,
    later,
    now: () => known,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    begin() {
      os.records.on(({ kind }) => { if (kind === 'apps' || kind === 'programs') later(); });
      os.starting.on(() => {
        if (!os.starting.state()?.ready) written = null;
        later();
      });
      // A key, a sign-in's file, the small AI and who is connected change without anybody saying so.
      setInterval(later, 5000).unref?.();
      later();
    },
  };
}
