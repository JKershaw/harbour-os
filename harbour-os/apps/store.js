// Built from canon/harbour-os/apps.md, "The store" and "Searching npm": the screen for getting apps.

import { bytes, h, many, part, picture, rich, said } from './dom.js';
import { fromDrop, fromFiles, upload } from './drop.js';
import { sentence } from './errors.js';
import { hostsOf } from './facts.js';
import { alivePrograms, inFolder, readText } from './folder.js';
import { letterIcon } from './icons.js';
import { appCalled, jobCalled, lineFor, sayJobs } from './line.js';
import { cameWithUs, doom, entryFor, groups, list, withWords } from './list.js';
import { drawApp } from './store-app.js';
import { drawProjects } from './store-projects.js';
import { drawWorksHere } from './works-here.js';
import { packageRecord, sizesOf } from './npm.js';
import { insteadOf, NOBODY, triedFor, triedSentence } from './tried.js';
import { DROPPED, HOME, readSource, readTyped } from './source.js';

const PERSON = { by: 'person' };
/** Which group each Store shows, for as long as its window is there. */
const chosen = new WeakMap();

/**
 * @param {object} parts what the screen needs from the rest of Apps
 * @param {HTMLElement} element
 * @param {string} [about] the id of an app, to show its page, or `your-projects`, to show the list from there.
 *   `ID#settings` shows the page of an app from its settings on
 * @returns {() => void} ends it
 */
export function drawStore(parts, element, about) {
  const { os } = parts;
  const ends = [];
  const root = h('div.apps-store');
  const line = lineFor(element);
  for (const child of [...element.childNodes]) if (child !== line.element) child.remove();
  element.prepend(root);
  if (!line.again) element.append(line.element);
  const { say: tell } = line;
  const icons = appIcons(os);
  ends.push(icons.end);

  /** Does something through the Controls, as every button does. */
  const act = async (name, input) => os.controls.do(name, input, PERSON);

  ends.push(sayJobs(parts.installer, tell));
  // What goes away, from here or from elsewhere, and what comes without being installed by a job.
  const names = new Map(os.records.all('apps').map((app) => [app.id, app.name]));
  ends.push(os.records.on(({ kind, id, record }) => {
    if (kind !== 'apps') return;
    if (!record) tell(`${names.get(id) ?? id} was uninstalled.`, `app:${id}`);
    // What a job installs is said by the job.
    else if (!names.has(id) && record.source === 'built-in' && id !== doom.id) tell(`${record.name} is installed.`, `app:${id}`);
    if (record) names.set(id, record.name); else names.delete(id);
  }));
  let account = os.permissions.github.state().account;
  ends.push(os.permissions.github.on(() => {
    const now = os.permissions.github.state().account;
    if (now !== account) tell(now === null ? 'GitHub is not connected.' : `GitHub is connected, as ${now}.`, 'github');
    account = now;
  }));

  /** Shows an app's page in this window, or the list. */
  const go = (id) => act('open', id ? { screen: 'store', about: id } : { screen: 'store' });

  const shared = { ...parts, act, go, icons, tell };
  // `ID#settings` is the page of an app, from its settings on.
  const [id, part] = String(about ?? '').split('#');
  if (id === 'works-here') ends.push(drawWorksHere(shared, root));
  else if (id && os.records.get('apps', id)) ends.push(drawApp(shared, root, id, part === 'settings' ? (section) => stayAt(root, section) : null));
  else {
    const group = { get: () => chosen.get(element) ?? null, set: (name) => chosen.set(element, name) };
    ends.push(drawList(shared, root, about === 'your-projects', group));
  }

  // Somebody pressed their way here from another page of the Store.
  if (line.again) tell(id === 'works-here' ? 'What works here.' : os.records.get('apps', id) ? `The page of ${os.records.get('apps', id).name}.` : about === 'your-projects' ? 'All apps, at your projects.' : 'All apps.', 'page');

  return () => {
    for (const end of ends) end();
    line.end();
    root.remove();
  };
}

/** The pictures of apps. One that is a file has to be read out of the workspace first. */
function appIcons(os) {
  const made = new Map();
  return {
    of(app) {
      const box = h('span.apps-icon', { 'aria-hidden': 'true' });
      const letters = () => picture(letterIcon(app.id, app.name));
      if (!app.icon) box.append(letters());
      else {
        const key = `${app.icon} ${app.version}`;
        if (!made.has(key)) {
          made.set(key, Promise.resolve(os.runtime.files.read(app.icon)).then((data) => {
            const type = /\.svg$/i.test(app.icon) ? 'image/svg+xml' : '';
            return URL.createObjectURL(new Blob([data], { type }));
          }).catch(() => null));
        }
        made.get(key).then((url) => box.replaceChildren(url ? h('img', { src: url, alt: '', draggable: 'false' }) : letters()));
      }
      return box;
    },
    end() { for (const url of made.values()) url.then((one) => one && URL.revokeObjectURL(one)); },
  };
}

function drawList({ os, installer, projects, known, memory, act, go, icons, tell }, root, atProjects, group) {
  const message = h('p.apps-message', { role: 'alert', hidden: true });
  const say = (text) => { message.textContent = text ?? ''; message.hidden = !text; };
  const press = async (name, input) => {
    say();
    const answer = await act(name, input);
    if (!answer.ok) say(answer.message);
    // A screen that was asked for, such as Settings, is for Desktop to say.
    else if (name === 'run') tell(`A terminal is open with: ${input.command}`);
    else if (name === 'open' && input.app && answer.program !== null) tell(`${os.records.get('apps', input.app)?.name ?? input.app} is opened.`);
    else if (name === 'open' && input.screen === 'files') tell('The folder is open in Files.');
    return answer;
  };

  // --- The box, and what is dropped in -----------------------------------------------------------------------------
  const box = h('input', {
    type: 'text', 'aria-label': 'Name of an npm package, address of a GitHub project or of a .tgz file, or words to search for', placeholder: 'markdown slides, cowsay, github.com/owner/project',
    spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', enterkeyhint: 'go', value: memory.typed,
  });
  const button = h('button.primary', { type: 'submit' });
  const kindOf = () => { try { return readTyped(box.value); } catch { return {}; } };
  const nameButton = () => { button.textContent = kindOf().source ? 'Install' : 'Search'; button.disabled = !box.value.trim() || Boolean(memory.results?.asking); };
  box.addEventListener('input', () => { memory.typed = box.value; say(); nameButton(); });

  const form = h('form.apps-box', {
    onsubmit: (event) => {
      event.preventDefault();
      if (!box.value.trim()) return;
      say();
      try {
        const { source, words } = readTyped(box.value);
        if (source) install(source);
        else search(words);
      } catch (error) { say(error.message); }
    },
  }, box, button);

  const pick = (attributes) => h('input', {
    type: 'file', hidden: true, ...attributes,
    onchange: (event) => { take(async () => fromFiles(event.target.files)); event.target.value = ''; },
  });
  const oneFile = pick({ accept: '.html,.htm,.jsx,.tsx,.js,.mjs,.cjs,.ts,.tgz' });
  const oneFolder = pick({ webkitdirectory: true });
  const dropping = h('p.muted.apps-drop', {},
    'Or drop in a folder or a single file, such as .html or .jsx. ',
    h('span', {}, h('button.apps-link', { type: 'button', onclick: () => oneFolder.click() }, 'Choose a folder'), ' ', h('button.apps-link', { type: 'button', onclick: () => oneFile.click() }, 'Choose a file')),
    oneFile, oneFolder);

  let over = 0;
  const holds = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
  const onto = (name, fn) => root.addEventListener(name, (event) => {
    if (!holds(event)) return;
    event.preventDefault();
    event.stopPropagation();
    fn(event);
    root.classList.toggle('apps-over', over > 0);
  });
  onto('dragenter', () => { over += 1; });
  onto('dragleave', () => { over = Math.max(0, over - 1); });
  onto('dragover', (event) => { event.dataTransfer.dropEffect = 'copy'; });
  onto('drop', (event) => { over = 0; const { dataTransfer } = event; take(() => fromDrop(dataTransfer)); });

  /** Copies what was chosen into the workspace, and installs it from there. */
  async function take(get) {
    say();
    try {
      const dropped = await get();
      if (!dropped) return;
      memory.dropped.set(`file:${DROPPED}/${dropped.name}`, dropped);
      await bringIn(dropped);
    } catch (error) { say(sentence(error)); }
  }
  async function bringIn(dropped) {
    memory.copying = dropped.name;
    tell(`Copying ${dropped.name}.`, 'copying');
    draw();
    let source;
    try { source = await upload(os, dropped); } finally {
      memory.copying = null;
      draw();
    }
    await install(source);
  }

  /** What goes wrong while installing shows in the app's own line. Only what never got that far shows here. */
  async function install(source) {
    say();
    const answer = await act('install', { source });
    if (answer.ok) {
      memory.dropped.delete(source);
      if (readTypedSource(memory.typed) === source) { memory.typed = ''; box.value = ''; nameButton(); }
      return;
    }
    if (['waiting', 'timed_out', 'not_allowed', 'ended'].includes(answer.code)) return;
    if (!installer.all().some((job) => job.state === 'failed' && job.key === keyOf(source))) say(answer.message);
  }

  async function search(words) {
    memory.results = { words, asking: true };
    nameButton();
    draw();
    tell('Searching npm.', 'search');
    const answer = await act('find', { words });
    if (memory.results?.words !== words) return;
    memory.results = answer.ok ? { words, items: answer.items } : { words, failed: answer.message };
    nameButton();
    draw();
    const ours = root.querySelectorAll('[data-part="ours"] .apps-row').length;
    tell(answer.ok ? `${ours} on our list. ${answer.items.length ? `${answer.items.length} from npm` : 'npm finds nothing'} for “${words}”.` : answer.message, 'search');
  }

  /** What else can be done with an app, behind three dots. */
  const more = (app) => h('button.apps-more', {
    type: 'button', title: 'More', 'aria-label': `More for ${appCalled(os, app)}`, 'aria-haspopup': 'menu',
    onclick: (event) => { const box = event.currentTarget.getBoundingClientRect(); os.desktop.appMenu(app.id, { x: box.left, y: box.bottom, below: true }); tell(`The menu of ${app.name} is open.`); },
  }, '•••');

  // --- The lines --------------------------------------------------------------------------------------------------
  /** One app, whether it is here, on our list or on npm. */
  const row = ({ icon, name, called, side, about, facts, buttons, onname, below }) => h('li.apps-row', {},
    icon, h('div.apps-words', {},
      h('div.apps-name', {}, onname ? h('button.apps-title', { type: 'button', 'aria-label': called, onclick: onname }, name) : h('strong', {}, name), side && h('span.muted.apps-side', {}, side)),
      about && h('div.muted.apps-about', { title: about }, about), facts && h('div.muted.apps-facts', {}, facts)),
    buttons?.length ? h('div.apps-buttons', {}, buttons) : null, below);

  /** An app that is here. */
  function installedRow(app, jobFor, more_) {
    const job = jobOf(app, jobFor);
    const running = alivePrograms(os, app.id).length;
    return row({
      icon: icons.of(app), name: app.name, called: appCalled(os, app), onname: () => go(app.id), about: app.about, side: running ? h('span.apps-running', {}, running > 1 ? `${running} running` : 'Running') : null,
      buttons: [h('button', { type: 'button', 'aria-label': `Open ${appCalled(os, app)}`, onclick: () => press('open', { app: app.id }) }, 'Open'), more(app)], below: [more_, job && progress(job)],
    });
  }
  // Where the server's relay goes, for what some on our list say before they are installed.
  let relayed = null;
  /** What an entry says before it is installed, if it has anything to say. */
  const before = (entry) => said(entry?.before ?? [], relayed).map((note) => h('div.muted.apps-before', {}, rich(note.text)));

  /** "Download: 1.2 MB, takes 5 MB, and needs no other packages", as far as npm and our list know. Ours goes first. */
  function sizeWords(listed, npm) {
    // What npm says of both is without the packages that are needed. That is said once.
    const both = npm?.more && npm.download && npm.own && !listed?.download && !listed?.room;
    if (both) return `Download: ${bytes(npm.download)}, takes ${bytes(npm.own)}, both without the packages it needs`;
    const download = listed?.download ?? (npm?.download && `${bytes(npm.download)}${npm.more ? ' of its own' : ''}`);
    const room = listed?.room ?? (npm?.own && `${bytes(npm.own)}${npm.more ? ' of its own, and the packages it needs on top' : ', and needs no other packages'}`);
    return [download && `Download: ${download}`, room && `${download ? 'takes' : 'Takes'} ${room}`].filter(Boolean).join(', ');
  }
  /** npm is asked once about each package, however often it is shown. */
  function asked(source) {
    memory.sizes ??= new Map();
    if (!memory.sizes.has(source)) {
      const { name, version } = readSource(source);
      const answer = packageRecord(name, version).then(sizesOf);
      memory.sizes.set(source, answer);
      answer.catch(() => memory.sizes.delete(source));
    }
    return memory.sizes.get(source);
  }
  /**
   * How large something is, in an element of its own. It says what our list knows right away, and the rest is put into it
   * when npm has answered, so that nothing else is drawn again.
   * @param {string | undefined} source an npm package, if it is one
   * @param {{ download?: string, room?: string }} [listed]
   */
  function sizeAt(tag, source, listed, say = (words) => words) {
    const element = h(tag);
    const fill = (npm) => {
      const words = sizeWords(listed, npm);
      element.textContent = words && say(words);
      element.hidden = !words;
    };
    fill();
    if (source?.startsWith('npm:')) asked(source).then(fill, () => {});
    return element;
  }
  /** What has been tried, before it is installed. */
  const trial = (source, ours) => triedSentence(triedFor(source)) ?? (ours ? 'We installed and opened this here. How far it got isn’t written down.' : NOBODY);
  /** Our own that came with Harbour OS are here in a second, so there is nothing to weigh up. */
  const beforeFacts = (entry) => {
    const size = entry.id && entry !== doom ? null : sizeAt('div.muted.apps-before', entry.package ?? entry.source, entry.size);
    const lines = [entry.sites?.length && `Uses ${hostsOf(entry.sites).join(', ')}`, trial(entry.source, true)].filter(Boolean);
    return [size, lines.map((line) => h('div.muted.apps-before', {}, line))];
  };

  /** The way to the one place that says whether an AI can be used. An entry of ours is one if it says what it is good for. */
  const whichAI = (about, more = {}) => h('button.apps-link', { type: 'button', 'aria-label': `Which AI, in Settings: ${about}`, onclick: () => press('open', { screen: 'settings', about: 'ais' }), ...more }, 'Which AI');
  const aiLine = (entry) => entry?.good_for?.length > 0 && h('div.apps-before.muted', {}, whichAI(entry.name), ' in Settings says whether it can be used now.');
  /** The entry for an app that is here, if it is one on our list. */
  const listedFor = (app) => (app.source === 'built-in' ? undefined : entryFor(readSource(app.source)));

  /** One on our list that isn't here. */
  function triedRow(entry, jobFor) {
    const job = jobOf(entry, jobFor);
    const button = h('button', { type: 'button', 'aria-label': `Install ${entry.name}`, onclick: () => { if (entry.id) button.disabled = true; install(entry.source).finally(() => { button.disabled = false; }); } }, 'Install');
    return row({ icon: entry.icon ? h('span.apps-icon', { 'aria-hidden': 'true' }, picture(entry.icon)) : icons.of({ id: entry.id, name: entry.name }), name: entry.name, about: entry.about, buttons: job ? [] : [button], below: [beforeFacts(entry), before(entry), aiLine(entry), job && progress(job)] });
  }
  /** Those that came with Harbour OS are put in at once, and have no job. Doom is downloaded, and has one. */
  const jobOf = ({ id, source }, jobFor) => jobFor(keyOf(source === 'built-in' ? `built-in:${id}` : source));

  /** What is happening with one that is being installed, or why it couldn't be. */
  const progress = (job) => {
    const called = jobCalled(installer, job);
    if (job.state === 'working' && job.choice) return choosing(job, called);
    if (job.state === 'working') {
      return h('div.apps-below', {}, h('span.apps-busy', { 'aria-hidden': 'true' }), h('span.apps-grow', {}, job.stage), h('button', { type: 'button', 'aria-label': `Cancel installing ${called}`, onclick: job.cancel }, 'Cancel'));
    }
    const again = async () => {
      installer.dismiss(job.key);
      const dropped = memory.dropped.get(job.source);
      if (dropped) await bringIn(dropped).catch((error) => say(sentence(error)));
      else await install(job.source);
    };
    const { library, nothing, address, github: needs } = job.error;
    const github = nothing && job.source.startsWith('github:');
    return h('div.apps-below.apps-failed', {}, h('span.apps-grow', {}, sentence(job.error)), library ? adding(library, true, address) : null,
      needs === 'connect' ? h('p', {}, 'GitHub refuses web pages, so git reaches it through the server of this Harbour OS, encrypted from this tab to GitHub, so the server can’t read it.') : null, h('div.apps-buttons', {},
      needs && named(needs === 'choose' && os.permissions.github.state().app ? 'Choose others' : 'Connect GitHub', `to install ${called}`, () => connectFor(needs, again), { 'data-person': '' }, 'button.primary'),
      github && named('Get its files in a terminal', called, () => press('run', { command: `git clone https://github.com/${readSource(job.source).name}`, folder: HOME })),
      !library && !nothing && named('Try again', called, again, {}, needs ? 'button' : 'button.primary'),
      named('Dismiss', called, () => installer.dismiss(job.key))));
  };

  /** It doesn't say how it is started: which of its scripts is it? */
  const choosing = (job, called) => {
    const pick = h('select', { 'aria-label': `Script that starts ${called}`, onchange: () => { job.choice.picked = pick.value; } }, job.choice.scripts.map((name) => h('option', { value: name }, name)));
    pick.value = job.choice.picked;
    return h('div.apps-below', {}, h('span.apps-grow', {}, rich(job.stage)), pick,
      h('button.primary', { type: 'button', 'aria-label': `Install with that script: ${called}`, onclick: () => job.choice?.take() }, 'Install'),
      h('button', { type: 'button', 'aria-label': `Cancel installing ${called}`, onclick: job.cancel }, 'Cancel'));
  };

  /** A button whose words are on others too, so its name goes on to say what it is about. */
  const named = (words, about, onclick, more = {}, tag = 'button') => h(tag, { type: 'button', 'aria-label': `${words}: ${about}`, onclick, ...more }, words);

  /** What needs the account goes on by itself once it is there. */
  function connectFor(needs, then) {
    const { github } = os.permissions;
    if (!github.state().app) return void act('open', { screen: 'settings', about: 'github' });
    github.connect(needs === 'choose' ? { choose: true } : {}).then(then, (error) => { if (error.code !== 'ended') say(error.message); });
  }

  /** A library has nothing to start, but a project can use it. A package file is fetched by hand, because npm can't do it here. */
  const adding = (name, open, address) => {
    const where = h('input', { type: 'text', 'aria-label': 'Folder of the project', value: `${HOME}/my-project`, spellcheck: 'false', autocapitalize: 'off', list: 'apps-projects' });
    const names = h('datalist', { id: 'apps-projects' });
    folders(os).then((all) => { names.replaceChildren(...all.map((one) => h('option', { value: one }))); if (all[0]) where.value = all[0]; });
    return h('form.apps-adding', {
      onsubmit: async (event) => {
        event.preventDefault();
        const folder = where.value.trim().replace(/^~(?=\/|$)/, HOME).replace(/\/+$/, '');
        if (!folder.startsWith(`${HOME}/`)) return say(`The project has to be a folder inside ${HOME}.`);
        try { await os.runtime.files.makeFolder(folder); } catch { /* It is there already, or npm will say what is wrong with it. */ }
        await press('run', { command: address ? `curl -sSL -o package.tgz '${address}' && npm install ./package.tgz` : `npm install ${name}`, folder });
      },
    }, h('label', {}, open ? 'Add it to the project in ' : 'Project ', where), names, h('button', { type: 'submit', 'aria-label': `Add in a terminal: ${name}` }, 'Add in a terminal'));
  };

  const parts = {};
  const place = (name) => { const at = h('section', { 'data-part': name }); parts[name] = part(at); return at; };
  const jobView = (job) => job && [job.key, job.state, job.stage, job.error?.message, Boolean(job.choice)];

  function draw() {
    const jobs = installer.all();
    const apps = os.records.all('apps');
    const jobFor = (key) => jobs.find((job) => job.key === key);
    const own = apps.filter((app) => app.source !== 'built-in');
    const shownApps = [...own, ...apps.filter((app) => app.source === 'built-in')];
    const here = new Set(own.map((app) => keyOf(app.source)));
    const found = memory.results;
    const results = found?.items ?? [];
    const tried = list.filter((entry) => !here.has(keyOf(entry.source)));
    const goneOnes = cameWithUs.filter((entry) => !apps.some((app) => app.id === entry.id));
    const doomApp = apps.find((app) => app.id === doom.id && app.source === 'built-in');
    const ours = found ? withWords([...shownApps, ...tried, ...(doomApp ? [] : [doom]), ...goneOnes], found.words) : [];
    const mine = (projects.state.list ?? []).map((one) => readSource(`github:${one.name}`).key);
    const elsewhere = new Set([...here, ...mine, ...tried.map((entry) => keyOf(entry.source)), ...results.map((item) => item.source), doom.source]);
    const others = jobs.filter((job) => !elsewhere.has(job.key));

    parts.now([others.map(jobView), memory.copying], () => {
      if (!others.length && !memory.copying) return null;
      return h('ul.apps-rows', {},
        memory.copying && row({ icon: icons.of({ id: memory.copying, name: memory.copying }), name: memory.copying, below: h('div.apps-below', { role: 'status' }, h('span.apps-busy', { 'aria-hidden': 'true' }), 'Copying the files.') }),
        others.map((job) => row({ icon: icons.of({ id: job.name, name: job.name }), name: job.name, below: progress(job) })));
    });

    parts.ours([relayed, ours.map((one) => [one.source, one.id, one.name, one.about, one.version, one.icon, one.start ? alivePrograms(os, one.id).length : jobView(jobOf(one, jobFor))])], () => ours.length && [
      h('h2', {}, 'On our list, tried here'),
      h('ul.apps-rows', {}, ours.map((one) => (one.start ? installedRow(one, jobFor, aiLine(listedFor(one))) : triedRow(one, jobFor)))),
    ]);

    parts.results([relayed, found, results.map((item) => [here.has(item.source), jobView(jobFor(item.source))])], () => {
      if (!found) return null;
      const head = h('div.apps-head', {}, h('h2', {}, 'From npm, made by others'), named('Close', 'what npm found', () => { memory.results = null; nameButton(); draw(); tell('What npm found is closed.', 'search'); }));
      if (found.asking) return [head, h('p.muted', {}, h('span.apps-busy', { 'aria-hidden': 'true' }), 'Searching npm.')];
      if (found.failed) return [head, h('p.apps-message', {}, found.failed), named('Try again', 'search npm', () => search(found.words))];
      if (!results.length) return [head, h('p', {}, `npm finds nothing for “${found.words}”. Try fewer or other words.`)];
      return [head, h('ul.apps-rows', {}, results.map((item) => {
        const job = jobFor(item.source);
        const extra = known.get(item.source) ?? {};
        const app = own.find((one) => keyOf(one.source) === item.source);
        const listed = entryFor(readSource(item.source));
        const facts = [
          [`Version ${item.version}`, item.downloads !== null && item.downloads !== undefined && `downloaded ${many(item.downloads)} times last week`].filter(Boolean).join(', '),
          sizeAt('span', `${item.source}@${item.version}`, listed?.size, (words) => `, ${words[0].toLowerCase()}${words.slice(1)}`),
          extra.sites?.length ? `, uses ${hostsOf(extra.sites).join(', ')}` : null,
        ];
        let buttons = [];
        let below = job && progress(job);
        let side = null;
        if (app) buttons = [h('button', { type: 'button', 'aria-label': `Open ${appCalled(os, app)}`, onclick: () => press('open', { app: app.id }) }, 'Open'), more(app)];
        else if (!item.starts) {
          side = 'Library: nothing to start';
          const add = named('Add to a project', item.name, () => { add.replaceWith(); line.append(h('div.apps-below', {}, adding(item.name))); tell(`A field for the project’s folder and Add in a terminal are below ${item.name}.`); });
          buttons = [add];
        } else if (extra.native) {
          side = 'Can’t run here';
          below = h('div.apps-below.muted', {}, `It ${extra.native}${insteadOf(item.name)}`);
        } else if (!job) buttons = [h('button', { type: 'button', 'aria-label': `Install ${item.name}`, onclick: () => install(item.source) }, 'Install')];
        const ourWords = app ? [] : before(entryFor(readSource(item.source)));
        const tested = app ? null : h('div.muted.apps-before', {}, trial(listed?.source ?? item.source, Boolean(listed)));
        const line = row({ icon: icons.of({ id: item.name, name: item.name.replace(/^@[^/]+\//, '') }), name: item.name, side, about: item.about, facts, buttons, below: [tested, ourWords, below] });
        return line;
      })), h('p.muted', {}, 'Being found here says nothing about whether something is safe, or whether it works in a browser.')];
    });

    parts.installed([shownApps.map((app) => [app.id, app.name, app.about, app.icon, app.version, app.source, alivePrograms(os, app.id).length, jobView(jobOf(app, jobFor))])], () => [
      h('h2', {}, 'Installed'),
      h('ul.apps-rows.apps-wide', {}, shownApps.map((app) => installedRow(app, jobFor))),
    ]);

    yours?.draw();

    // An app keeps its place in its group when it is installed. What came with Harbour OS is there only when it is gone.
    const inGroups = new Map([
      ...list.map((entry) => [entry.name, { entry, app: own.find((one) => keyOf(one.source) === keyOf(entry.source)) }]),
      ...goneOnes.map((entry) => [entry.name, { entry }]),
      [doom.name, { entry: doom, app: doomApp }],
    ]);
    const shown = groups.map(({ name, holds }) => ({ name, items: holds.map((one) => inGroups.get(one)).filter(Boolean) })).filter(({ items }) => items.length);
    const now = shown.some(({ name }) => name === group.get()) ? group.get() : null;
    parts.names([shown.map(({ name }) => name)], () => [
      h('h2', {}, 'Tried by us'),
      h('p.muted', {}, 'We installed and opened each of these here in December 2026.'),
      h('div.apps-names', { role: 'group', 'aria-label': 'Groups' }, [null, ...shown.map(({ name }) => name)].map((name) => h('button', {
        type: 'button', 'data-group': name ?? '', onclick: (event) => { group.set(name); draw(); tell(name ? `Showing ${name}.` : 'Showing all groups.', 'group'); event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
      }, name ?? 'All'))),
    ]);
    for (const one of namesAt.querySelectorAll('[data-group]')) one.setAttribute('aria-pressed', String(one.dataset.group === (now ?? '')));

    const line = ({ entry, app }) => {
      if (!app) return triedRow(entry, jobFor);
      return row({
        icon: icons.of(app), name: app.name, about: entry.about, side: 'Installed',
        buttons: [h('button', { type: 'button', 'aria-label': `Open ${appCalled(os, app)}`, onclick: () => press('open', { app: app.id }) }, 'Open')],
        below: aiLine(entry),
      });
    };
    parts.tried([now, relayed, [...inGroups.values()].map(({ entry, app }) => [entry.source, app && [app.id, app.icon, app.version], jobView(jobOf(entry, jobFor))])], () => [
      ...shown.filter(({ name }) => !now || name === now).map(({ name, items }) => [
        h('h3', {}, name),
        items.some(({ entry }) => entry.good_for?.length) && h('p.muted', {}, whichAI(name), ' in Settings shows which of these can be used right now.'),
        h('ul.apps-rows.apps-wide', {}, items.map(line)),
      ]),
    ]);
  }

  const namesAt = place('names');
  const yoursAt = h('section', { 'data-part': 'yours' });
  let yours = null;
  const worksHere = h('p.muted', {}, h('button.apps-link', { type: 'button', onclick: () => go('works-here') }, 'What works here'), ', and what doesn’t.');
  root.append(h('div.apps-page', {}, form, dropping, worksHere, message, place('now'), place('ours'), place('results'), place('installed'), namesAt, place('tried'), yoursAt), h('div.apps-here', { 'aria-hidden': 'true' }, 'Drop it here to install it'));
  nameButton();
  yours = drawProjects({ os, projects, installer, memory, act, press, tell, install, say, row, progress }, yoursAt, part);
  draw();
  if (list.some((entry) => entry.before)) Promise.resolve(os.starting?.relay?.()).catch(() => null).then((hosts) => { relayed = hosts ?? []; draw(); });
  if (atProjects) stayAt(root, yoursAt);
  let waiting = 0;
  const soon = () => { clearTimeout(waiting); waiting = setTimeout(draw, 30); };
  const ends = [installer.on(draw), os.records.on(({ kind }) => { if (kind === 'apps' || kind === 'programs') soon(); })];
  return () => { clearTimeout(waiting); yours.end(); for (const end of ends) end(); };
}

/** Keeps a section at the top while what is above it fills itself, until the person moves. */
function stayAt(root, section) {
  const show = () => { root.scrollTop += section.getBoundingClientRect().top - root.getBoundingClientRect().top - 14; };
  const watch = new ResizeObserver(show);
  watch.observe(root.firstChild);
  const end = () => watch.disconnect();
  for (const type of ['pointerdown', 'wheel', 'keydown', 'touchstart']) root.addEventListener(type, end, { once: true, passive: true });
  setTimeout(end, 3000);
}

const readTypedSource = (text) => { try { return readTyped(text).source; } catch { return null; } };
/** What a source is about, whatever its version. One of ours is about itself. */
function keyOf(text) {
  return text.startsWith('built-in:') ? text : readSource(text).key;
}

/** Folders in the home folder that look like projects. */
async function folders(os) {
  const found = (await inFolder(os, HOME).catch(() => [])).filter((one) => one.folder && !one.name.startsWith('.') && !['apps', 'node_modules'].includes(one.name)).slice(0, 60);
  const all = await Promise.all(found.map(async ({ name }) => ((await readText(os, `${HOME}/${name}/package.json`)) ? `${HOME}/${name}` : null)));
  return all.filter(Boolean);
}
