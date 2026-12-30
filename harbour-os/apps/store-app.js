// Built from canon/harbour-os/apps.md, "The store": "Each app's page". Also permissions.md, for what it may do and what is said about pages.

import { bytes, h, masked, part, rich, said } from './dom.js';
import { sentence } from './errors.js';
import { given, hostsOf, missing } from './facts.js';
import { alivePrograms, folderOf } from './folder.js';
import { notKept } from './kept-here.js';
import { BUILT_IN } from './install.js';
import { appCalled, jobCalled } from './line.js';
import { doom, entryFor } from './list.js';
import { DROPPED, HOME, readSource, webPage, whence } from './source.js';
import { asText, typedWords } from './words.js';

const GITHUB = 'GITHUB_TOKEN';
const outside = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text);

/** @returns {() => void} ends it */
export function drawApp({ os, installer, roomOf, change, act, go, icons, tell, commands }, root, id, toSettings) {
  const { records, permissions } = os;
  const { secrets } = permissions;
  const app = () => records.get('apps', id);
  // Somebody may have had an app of their own by one of these names before ours came.
  const builtIn = BUILT_IN.includes(id) && app().source === 'built-in';
  const source = builtIn ? null : readSource(app().source);
  const isDoom = builtIn && id === doom.id;
  const entry = isDoom ? doom : source && entryFor(source);
  const stays = Boolean(source?.version && /^\d/.test(source.version));
  let ended = false;

  // What this page finds out, and what the person has open on it.
  const state = { scripts: null, hosts: null, size: null, newest: undefined, asking: false, failed: null, saved: null, restart: [], says: null };

  const parts = {};
  const place = (name) => { const at = h('section', { 'data-part': name }); parts[name] = part(at); return at; };
  const press = async (name, input) => {
    state.says = null;
    const answer = await act(name, input);
    if (!answer.ok && !['waiting', 'timed_out', 'ended', 'not_allowed'].includes(answer.code)) state.says = answer.message;
    const { name: called } = app() ?? {};
    if (answer.ok && name === 'open' && answer.program !== null) tell(`${called} is opened.`);
    if (answer.ok && name === 'start_again') tell(`${called} is started again.`, 'restart');
    draw();
    return answer;
  };
  const alone = { 'data-person': '' };

  const size = () => roomOf(id).then((found) => { state.size = found; draw(); }, () => { state.size = { unknown: true }; draw(); });
  const lookForNewer = async () => {
    state.asking = true;
    state.failed = null;
    draw();
    try { state.newest = await installer.newest(app()); } catch (error) { state.failed = sentence(error); }
    state.asking = false;
    draw();
    if (ended || state.failed) return;
    tell(state.newest === null ? 'GitHub doesn’t say whether there is a newer version.' : state.newest === app()?.version ? 'This is the newest version.' : `There is a newer one: ${state.newest}.`, 'newer');
  };

  if ([...entry?.before ?? [], ...entry?.notes ?? []].some((note) => note.relay || note.noRelay)) Promise.resolve(os.starting?.relay?.()).catch(() => null).then((hosts) => { state.hosts = hosts ?? []; draw(); });

  const scripts = () => installer.scriptsOf(id).then((found) => { state.scripts = found; draw(); }, () => {});

  function update() {
    installer.dismiss(source.key);
    press('install', { source: app().source }).then(() => { state.newest = undefined; if (source.kind !== 'file' && !ended) lookForNewer(); size(); scripts(); });
  }

  function draw() {
    const now = app();
    if (ended) return;
    // Uninstalled, from here or from elsewhere: there is nothing left to show but the others.
    if (!now) return void setTimeout(() => { if (!ended && !app()) go(); });
    const alive = alivePrograms(os, id);
    const lacks = missing(now);
    const job = source ? installer.get(source.key) : isDoom ? installer.get(doom.source) : null;

    const newer = source && source.kind !== 'file' && !stays && job?.state !== 'working' && state.newest && state.newest !== now.version ? state.newest : null;
    parts.head([now.name, now.about, now.icon, alive.length, lacks.length, newer], () => h('div.apps-top', {},
      icons.of(now),
      h('div.apps-words', {}, h('h1', {}, now.name), now.about && h('p.muted', {}, now.about), alive.length ? h('span.apps-running', {}, alive.length > 1 ? `${alive.length} running` : 'Running') : null),
      h('div.apps-buttons.apps-do', {},
        lacks.length ? null : h('button.primary', { type: 'button', 'aria-label': `Open ${appCalled(os, now)}`, onclick: () => press('open', { app: id }) }, 'Open'),
        newer && h('button', { type: 'button', onclick: update }, `Update to ${newer}`),
        id !== 'terminal' && h('button', { type: 'button', onclick: (event) => { const box = event.currentTarget.getBoundingClientRect(); os.desktop.askUninstall(id, { x: box.left, y: box.bottom, below: true }); tell(`The question about uninstalling ${now.name} is asked.`); } }, 'Uninstall…'))));

    const without = notKept(os, id);
    parts.says([state.says, lacks.map((want) => want.name), without], () => [
      without && h('p.muted', { role: 'status' }, without),
      state.says && h('p.apps-message', { role: 'alert' }, state.says),
      lacks.length > 0 && h('div.apps-card.apps-needs', { role: 'status' }, h('strong', {}, `${now.name} can’t start yet. `), `It needs ${new Intl.ListFormat('en').format(lacks.map((want) => want.name))}. Fill it in below.`),
    ]);

    parts.job([job && [job.state, job.stage, job.error?.message], newer, alive.length > 0], () => {
      if (job?.state === 'working') return h('div.apps-below', {}, h('span.apps-busy', { 'aria-hidden': 'true' }), h('span.apps-grow', {}, job.stage), h('button', { type: 'button', 'aria-label': `Cancel updating ${jobCalled(installer, job)}`, onclick: job.cancel }, 'Cancel'));
      if (job?.state === 'failed') return h('p.apps-message', {}, `It couldn’t be updated, and the version you have still works. ${sentence(job.error)}`);
      return newer && alive.length ? h('p.muted', {}, 'It is running. Updating it starts it again.') : null;
    });

    // Each opens a terminal of its own with the program's own command for signing in already started.
    parts.signIn([Boolean(entry)], () => entry?.signIns && [h('h2', {}, 'Sign in'), h('div.apps-buttons', {},
      entry.signIns.map(({ label, args }) => h('button', { type: 'button', onclick: () => press('open', { app: id, args, new: true }) }, label)))]);

    parts.notes([Boolean(entry), state.hosts], () => entry?.notes && [h('h2', {}, 'Good to know'), said([...entry.before ?? [], ...entry.notes], state.hosts).map((note) =>
      h('p', {}, rich(note.text), note.link && [' ', outside(note.url, note.link), '.']))]);

    parts.which([Boolean(entry)], () => entry?.good_for?.length > 0 && h('p.muted', {},
      h('button.apps-link', { type: 'button', 'aria-label': `Which AI, in Settings: ${now.name}`, onclick: () => press('open', { screen: 'settings', about: 'ais' }) }, 'Which AI'),
      ' in Settings says whether it can be used now.'));

    parts.script([state.scripts], () => state.scripts && script(state.scripts));
    parts.settings([now.wants, now.settings, now.extraArgs, now.start, now.wants?.some((want) => want.name === GITHUB) && [now.allowed, permissions.github.state()]], () => settings(now));
    parts.saved([state.saved, state.restart.filter((one) => alive.some((program) => program.id === one))], () => saved(alive));

    parts.allowed([now.allowed, now.sites, now.serves, builtIn], () => [
      h('h2', {}, 'What it may do'),
      h('p', {}, builtIn && id !== 'terminal'
        ? 'It can read everything in this workspace and use the internet, as every program here can. It can’t touch your real computer.'
        : id === 'terminal' ? 'What you run in it can read everything in this workspace and use the internet. It can’t touch your real computer.'
          : 'It can read everything in this workspace, change it, and use the internet, as every program here can. It can’t touch your real computer.'),
      now.allowed?.length > 0 && h('ul.apps-lines', {}, now.allowed.map((one) => h('li', {}, h('span.apps-grow', {}, `You allowed: ${one.text}`),
        h('button', { type: 'button', 'aria-label': `Take back: ${one.text}`, ...alone, onclick: async () => { await permissions.allow(id, one.id, false); tell(`Taken back: ${one.text}.`); } }, 'Take back')))),
      !builtIn && (now.sites?.length
        ? h('p', {}, `Its maker says that it uses ${new Intl.ListFormat('en').format(hostsOf(now.sites))}. Nobody checks this.`)
        : h('p.muted', {}, 'Its maker doesn’t say which sites it uses.')),
      !builtIn && now.serves && h('p.muted', {}, 'Some pages forbid being shown inside another page. That rule is taken out here, because there is no other way to show them. It leaves the page a little less guarded than its maker meant.'),
    ]);

    const mine = commands.list().filter((one) => one.app === id || one.others.includes(id));
    parts.commands([mine, mine.map((one) => records.get('apps', one.app)?.name)], () => mine.length > 0 && [
      h('h2', {}, 'Commands'),
      h('p.muted', {}, 'Type one in a Terminal.'),
      h('ul.apps-lines', {}, mine.map((one) => h('li', {}, one.app === id
        ? h('span.apps-grow', {}, h('code', {}, one.name))
        : [h('span.apps-grow', {}, h('code', {}, one.name), ` starts ${records.get('apps', one.app)?.name ?? one.app}`),
          h('button', { type: 'button', 'aria-label': `Make it start ${now.name}: ${one.name}`, onclick: async () => { await commands.prefer(one.name, id); tell(`${one.name} starts ${now.name} now.`); } }, `Make it start ${now.name}`)]))),
    ]);

    parts.crash([now.again], () => id !== 'terminal' && h('label.apps-switch', {},
      h('input', { type: 'checkbox', role: 'switch', checked: Boolean(now.again), onchange: (event) => { records.change('apps', id, { again: event.target.checked }); tell(event.target.checked ? 'It starts again after a crash now.' : 'It no longer starts again after a crash.', 'crash'); } }),
      ' Start again after a crash'));

    parts.hands([now.hands_out], () => id !== 'terminal' && handsOut(now.hands_out ?? 'device'));

    parts.about([now.version, now.source, state.size, state.newest, state.asking, state.failed, alive.length > 0, job && [job.state, job.stage, job.error?.message]], () => about(now, alive, job));
  }

  /** For one that doesn't say how it is started: which of its scripts does. */
  function script({ now, all }) {
    const pick = h('select', {
      'aria-label': 'Script that starts it',
      onchange: async () => {
        state.says = null;
        try {
          await installer.useScript(id, pick.value);
          tell(`It starts with its script ${pick.value} from now on.`, 'script');
        } catch (error) { state.says = sentence(error); }
        await scripts();
        draw();
      },
    }, all.map((name) => h('option', { value: name }, name)));
    pick.value = now;
    return [h('h2', {}, 'How it starts'), h('p.muted', {}, 'It doesn’t say how it is started, so one of its scripts does it.'), h('div.apps-keyline', {}, pick)];
  }

  /** Where the files go that its page hands out: `device`, `ask` or the path of a folder. */
  function handsOut(where) {
    const inFolder = where !== 'device' && where !== 'ask';
    const save = (value) => {
      records.change('apps', id, { hands_out: value });
      tell(value === 'device' ? 'Its files go to this device.' : value === 'ask' ? 'It asks each time where a file goes.' : `Its files go into ${value}.`, 'hands');
    };
    const folder = h('input.apps-mono', { type: 'text', 'aria-label': 'Folder for its files', value: inFolder ? where : `${HOME}/Downloads`, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' });
    const wrong = h('p.apps-message', { role: 'alert', hidden: true }, `The folder has to be inside ${HOME}.`);
    const keepFolder = () => {
      const path = folder.value.trim().replace(/^~(?=\/|$)/, HOME).replace(/\/+$/, '');
      const good = path.startsWith(`${HOME}/`) && !path.split('/').includes('..');
      wrong.hidden = good;
      if (good) save(path);
    };
    folder.addEventListener('change', keepFolder);
    const choice = h('select', { 'aria-label': 'What it hands out', onchange: (event) => { const { value } = event.target; if (value === 'folder') keepFolder(); else save(value); } },
      h('option', { value: 'device' }, 'To this device'), h('option', { value: 'folder' }, 'Into a folder here'), h('option', { value: 'ask' }, 'Ask each time'));
    choice.value = inFolder ? 'folder' : where;
    return [h('h2', {}, 'What it hands out'), h('p.muted', {}, 'Where a file goes that you download from its page.'), h('div.apps-keyline', {}, choice, inFolder && folder), wrong];
  }

  // --- Settings ---------------------------------------------------------------------------------------------------
  function settings(now) {
    const wants = [...(now.wants ?? [])];
    for (const name of Object.keys(now.settings ?? {})) if (!wants.some((want) => want.name === name)) wants.push({ name, about: name in (entry?.given ?? {}) ? 'Set by Harbour OS, because the app needs it here.' : '', secret: Boolean(now.settings[name]?.secret), optional: true });
    const fields = [];
    const withSecrets = wants.some((want) => want.secret && want.name !== GITHUB);
    const lines = wants.map((want) => {
      if (want.name === GITHUB) return github(want, now);
      const value = now.settings?.[want.name];
      const field = h('input', {
        type: want.secret ? 'password' : 'text', id: `apps-${id}-${want.name}`, autocomplete: want.secret ? 'new-password' : 'off', spellcheck: 'false', autocapitalize: 'off',
        value: want.secret ? '' : value ?? '', placeholder: want.secret ? (given(value) ? 'Paste another one to replace it' : 'Paste it here') : '', ...(want.secret ? alone : {}),
      });
      fields.push({ want, field });
      const shown = want.secret && given(value) ? h('span.apps-key', {}, '••••••••') : null;
      if (shown) Promise.resolve(secrets.get(`app:${id}:${want.name}`)).then((key) => { shown.textContent = key ? masked(key) : 'It isn’t there any more'; });
      return h('div.apps-setting', {},
        h('label', { for: field.id }, h('code', {}, want.name), h('span.muted', {}, want.optional ? ' optional' : ' needed')),
        want.about && h('p.muted', {}, want.about),
        shown && h('div.apps-keyline', {}, shown, h('button', { type: 'button', 'aria-label': `Remove ${want.name}`, ...alone, onclick: () => keep({ settings: { [want.name]: null } }, 'Removed.') }, 'Remove')),
        field);
    });
    const words = id === 'terminal' ? null : h('input.apps-mono', { type: 'text', id: `apps-${id}-words`, value: asText(now.extraArgs ?? []), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' });
    if (!lines.length && !words) return null;
    const command = [now.start.command, ...now.start.args].map((one) => one.split('/').at(-1)).join(' ');
    return [h('h2', {}, 'Settings'), h('form.apps-form', {
      onsubmit: (event) => {
        event.preventDefault();
        const next = {};
        for (const { want, field } of fields) {
          const text = field.value.trim();
          if (want.secret ? text : text !== (now.settings?.[want.name] ?? '')) next[want.name] = text || null;
        }
        const extraArgs = words && typedWords(words.value);
        const more = {};
        if (Object.keys(next).length) more.settings = next;
        if (words && JSON.stringify(extraArgs) !== JSON.stringify(now.extraArgs ?? [])) more.extraArgs = extraArgs;
        keep(more, 'Saved.');
      },
    }, lines,
    words && h('div.apps-setting', {}, h('label', { for: words.id }, 'Words after the command'), h('p.muted', {}, 'It starts with ', h('code', {}, command), ', and what you write here comes after that.'), words),
    h('div.apps-buttons', {}, h('button', { type: 'submit', 'aria-label': `Save: settings of ${appCalled(os, now)}`, ...(withSecrets ? alone : {}) }, 'Save')),
    withSecrets && h('p.muted', {}, 'Keys are kept in this browser, apart from the workspace’s files. The app gets them when it starts, and can then do with them what it likes.'))];
  }

  /** The one setting that is an account of the person's, and not something to fill in. */
  function github(want, now) {
    const allowed = now.allowed?.some((one) => one.id === 'github');
    const line = h('p.muted', {}, 'It wants to use your GitHub account.');
    const buttons = h('div.apps-buttons', {});
    Promise.resolve(permissions.github.state()).then(({ account, app: canConnect }) => {
      if (allowed && account !== null) line.textContent = 'It uses your GitHub account. You can take that back below.';
      else if (account !== null) {
        line.textContent = 'It wants to use your GitHub account, and asks you when it starts. You can also allow it now.';
        buttons.append(h('button', { type: 'button', 'aria-label': `Allow: ${now.name} to use your GitHub account`, ...alone, onclick: async () => { await permissions.allow(id, 'github', true); tell(`${now.name} may use your GitHub account.`); } }, 'Allow'));
      } else {
        line.textContent = 'It wants to use your GitHub account, and none is connected yet. GitHub refuses web pages, so git reaches it through the server of this Harbour OS, encrypted from this tab to GitHub, so the server can’t read it.';
        const connect = () => {
          if (!canConnect) return void press('open', { screen: 'settings', about: 'github' });
          permissions.github.connect().catch((error) => { if (error.code !== 'ended') { state.says = error.message; draw(); } });
        };
        buttons.append(h('button', { type: 'button', ...alone, onclick: connect }, 'Connect GitHub'));
      }
    });
    return h('div.apps-setting', {}, h('label', {}, h('code', {}, want.name), h('span.muted', {}, want.optional ? ' optional' : ' needed')), want.about && h('p.muted', {}, want.about), line, buttons);
  }

  /** Keys go straight to where they are kept: no action may carry one. Everything else goes through the Controls. */
  async function keep(more, said) {
    state.saved = null;
    state.says = null;
    const now = app();
    const isSecret = (name) => now.wants?.some((want) => want.name === name && want.secret) || typeof now.settings?.[name] === 'object';
    const secret = Object.entries(more.settings ?? {}).filter(([name]) => isSecret(name));
    const open = Object.entries(more.settings ?? {}).filter(([name]) => !isSecret(name));
    const restart = new Set();
    try {
      if (secret.length) for (const one of await change(id, { settings: Object.fromEntries(secret) })) restart.add(one);
      if (open.length || more.extraArgs) {
        const answer = await act('change', { app: id, ...(open.length ? { settings: Object.fromEntries(open) } : {}), ...(more.extraArgs ? { extraArgs: more.extraArgs } : {}) });
        if (!answer.ok) throw answer;
        for (const one of answer.restart ?? []) restart.add(typeof one === 'string' ? one : one.id);
      }
      state.saved = said;
      state.restart = [...restart];
    } catch (error) { state.says = sentence(error); }
    draw();
    const running = alivePrograms(os, id).some((program) => state.restart.includes(program.id));
    if (state.saved) tell(`${state.saved}${running ? ' It is still running with what it had before. Start again is below the settings.' : ''}`, 'saved');
  }

  function saved(alive) {
    if (!state.saved) return null;
    const old = state.restart.filter((one) => alive.some((program) => program.id === one));
    return h('div.apps-keyline', {}, h('span.apps-grow', {}, state.saved, old.length ? ' It is still running with what it had before.' : ''),
      old.length > 0 && h('button', { type: 'button', 'aria-label': `Start again: ${appCalled(os, app())}`, onclick: async () => { for (const program of old) await press('start_again', { program }); state.restart = []; draw(); } }, 'Start again'));
  }

  // --- Version, room, updating and uninstalling -------------------------------------------------------------------
  function about(now, alive, job) {
    const page = webPage(now.source);
    const { size: room } = state;
    const elsewhere = room?.places?.length ? h('p.muted', {}, 'Its data also lies in ', room.places.flatMap((path, n) => [n ? ', ' : '', h('code', {}, path)]), '.') : null;
    const dropped = source?.path?.startsWith(`${DROPPED}/`);
    let newer = null;
    if (job?.state === 'working') {
      newer = null; // said at the top
    } else if (source) {
      const again_ = (label) => h('button', { type: 'button', onclick: update }, label);
      const again = alive.length ? h('span.muted', {}, 'It is running. Updating it starts it again.') : null;
      let line;
      if (dropped) line = h('p.muted', {}, 'To update it, drop it into the Store again.');
      else if (stays) line = h('p.muted', {}, entry?.stays ?? `It stays at ${source.version}, because you asked for that version.`);
      else if (source.kind === 'file') line = [again_('Update from there'), h('span.muted', {}, 'Takes the files from where they are now.'), again];
      else if (state.asking || state.newest === undefined && !state.failed) line = h('p.muted', {}, 'Looking for a newer version.');
      else if (state.failed) line = [h('span', { role: 'alert' }, state.failed), h('button', { type: 'button', 'aria-label': 'Try again: looking for a newer version', onclick: () => { tell('Looking for a newer version.', 'newer'); lookForNewer(); } }, 'Try again')];
      else if (state.newest === null) line = [h('span.muted', {}, 'GitHub doesn’t say whether there is a newer version.'), again_('Update'), again];
      else if (state.newest === now.version) line = h('p.muted', {}, 'This is the newest version.');
      else line = h('p.muted', {}, `There is a newer one: ${state.newest}.`);
      newer = h('div.apps-keyline', {}, line);
    }
    return [h('h2', {}, 'Version and room'), h('dl.apps-facts-list', {},
      now.version && [h('dt', {}, 'Version'), h('dd', {}, now.version)],
      h('dt', {}, 'From'), h('dd', {}, isDoom ? 'Harbour OS, with its package from npm' : page ? outside(page, whence(now.source)) : whence(now.source)),
      h('dt', {}, 'Folder'), h('dd', {}, h('code', {}, folderOf(id))),
      h('dt', {}, 'Room'), h('dd', {}, !room ? 'Counting…' : room.unknown ? 'Couldn’t be counted' : `${bytes(room.code + room.data)}${room.data ? `, of which ${bytes(room.data)} is its data` : ''}`)), newer, elsewhere];
  }

  root.append(h('div.apps-page.apps-single', {}, h('button.apps-link.apps-back', { type: 'button', onclick: () => go() }, '‹ All apps'),
    ['head', 'job', 'says', 'which', 'signIn', 'notes', 'script', 'settings', 'saved', 'commands', 'crash', 'hands', 'allowed', 'about'].map(place)));
  draw();
  scripts();
  toSettings?.(root.querySelector('[data-part="settings"]'));
  size();
  if (source && source.kind !== 'file' && !stays) lookForNewer();
  let waiting = 0;
  const ends = [installer.on(draw), os.files?.on?.(draw) ?? (() => {}), permissions.github.on(draw), commands.on(draw), records.on(({ kind, id: which }) => {
    if ((kind !== 'apps' || which !== id) && kind !== 'programs') return;
    clearTimeout(waiting);
    waiting = setTimeout(draw, 30);
  })];
  return () => { ended = true; clearTimeout(waiting); for (const end of ends) end(); };
}
