// Built from canon/harbour-os/apps.md, "Our own list": apps that were installed and opened here in December 2026.

import { icons } from './icons.js';
import { APPS, HOME, readSource } from './source.js';

/**
 * @typedef {object} Entry
 * @property {string} source
 * @property {string} name
 * @property {string} about what people see
 * @property {string} icon SVG text
 * @property {string[]} [words] added after the command. The person can change them later
 * @property {string} [folder] where its program starts, if not in its own folder
 * @property {{ args: string[], makes: string }} [once] words for its command, to run once unless `makes` is there already
 * @property {Record<string, string>} [files] examples, by path in the app's folder. They count as data
 * @property {Record<string, string>} [homeFiles] by full path, written only if they aren't there
 * @property {object[]} [settings] as in the `harbour` part of a package.json
 * @property {Record<string, string>} [given] what its programs always get from us
 * @property {('files'|'jobs'|'checking')[]} [good_for] only for an AI: what it is good for
 * @property {string[]} [signed_in] the settings, or files by their full path, by which one sees that somebody is signed in
 * @property {{ download?: string, room?: string }} [size] where we know it and npm doesn't say it.
 *   It goes before what npm says
 * @property {string} [package] the npm package that it fetches, if its source doesn't name it
 * @property {(string | { host: string, relay: true })[]} [sites] with `relay` for one that refuses web pages. Those are
 *   in relay.json as well, which the server reads
 * @property {{ label: string, args: string[] }[]} [signIns] buttons on its page: the words after its command
 * @property {(string | { text: string, relay?: string, noRelay?: string })[]} [before] said before it is installed, and on
 *   its page as well
 * @property {boolean} [pageless] it lives in its terminal and never shows a page
 * @property {string} [stays] why it stays at the version in its source
 * @property {(string | { text: string, link?: string, url?: string, relay?: string, noRelay?: string })[]} [notes] what its page
 *   in the Store says. Some of it only if the server's relay goes to the host in `relay`, or doesn't go to the one in `noRelay`
 */

export const CANON = 'npm:@jkershaw/canon';

const slides = `---
marp: true
---

# Slides from a text file

Each line of three dashes starts a new slide.

---

## Change me

This file is \`${APPS}/marp-cli/slides/example.md\`.
Open it in Files, change it and save it. This page follows.
`;

const shop = {
  boats: [
    { id: '1', name: 'Marigold', length: 9, harbour: 'Whitby' },
    { id: '2', name: 'Second Wind', length: 12, harbour: 'Oban' },
    { id: '3', name: 'Heron', length: 7, harbour: 'Whitby' },
  ],
  trips: [
    { id: '1', boatId: '1', day: '2026-12-20', fish: 14 },
    { id: '2', boatId: '3', day: '2026-12-21', fish: 5 },
  ],
};

/** @type {Entry[]} */
export const list = [
  {
    source: 'npm:@anthropic-ai/claude-code@2.1.112',
    name: 'Claude Code',
    about: 'A coding agent in a terminal, with an Anthropic API key or a Claude subscription.',
    icon: icons.claude,
    pageless: true,
    folder: HOME,
    good_for: ['files', 'jobs', 'checking'],
    signed_in: ['ANTHROPIC_API_KEY'],
    settings: [{ name: 'ANTHROPIC_API_KEY', about: 'A key for Anthropic’s API. It starts with sk-ant-. Leave it empty if you sign in with a subscription.', secret: true, optional: true }],
    given: { DISABLE_AUTOUPDATER: '1' },
    homeFiles: { [`${HOME}/.claude.json`]: '{ "hasCompletedOnboarding": true }\n' },
    sites: [{ host: 'api.anthropic.com', relay: true }, { host: 'platform.claude.com', relay: true }],
    stays: 'It stays at 2.1.112, the last version written in JavaScript. Later ones are native programs, which can’t run here.',
    notes: [
      'It needs a Claude subscription or an API key. One of the two is enough.',
      { relay: 'platform.claude.com', text: 'With a subscription: open Claude Code and answer its first question, whether to trust the folder. Type `/login`, press Enter and choose the subscription. Below the terminal, press “Open the page”, sign in there and copy the code. Come back, paste it and press “Finish signing in”.' },
      { noRelay: 'platform.claude.com', text: 'With a subscription: signing in can’t be finished here, because the server of this Harbour OS isn’t set up for it. Use an API key.' },
      { text: 'With an API key, which is paid for by use: make an account at the Claude Console, add some credit, and press “Create key” under API keys. Fill the key in below.', link: 'Open the Claude Console', url: 'https://platform.claude.com/settings/keys' },
      'Claude Code then asks whether to use the key, and suggests “No”. Choose “Yes”, or it can’t use it.',
      'If a key is filled in, Claude Code uses that and not the subscription. So leave it empty if you want to use your subscription.',
      { relay: 'api.anthropic.com', text: 'What Claude Code asks Anthropic goes through the server of this Harbour OS. It is encrypted from this tab to Anthropic, so the server can’t read it.' },
    ],
  },
  {
    source: 'npm:@earendil-works/pi-coding-agent@1.11.0',
    name: 'Pi',
    about: 'A coding agent in a terminal that works with many AI services, with a key or a plan you already pay for.',
    icon: icons.pi,
    pageless: true,
    folder: HOME,
    good_for: ['files', 'jobs', 'checking'],
    signed_in: ['OPENROUTER_API_KEY', 'DEEPSEEK_API_KEY', 'MOONSHOT_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY'],
    settings: [
      { name: 'OPENROUTER_API_KEY', about: 'A key for OpenRouter. It reaches the most models.', secret: true, optional: true },
      { name: 'DEEPSEEK_API_KEY', about: 'A key for DeepSeek.', secret: true, optional: true },
      { name: 'MOONSHOT_API_KEY', about: 'A key for Moonshot’s platform, for the Kimi models.', secret: true, optional: true },
      { name: 'GEMINI_API_KEY', about: 'A key for Google’s Gemini.', secret: true, optional: true },
      { name: 'OPENAI_API_KEY', about: 'A key for OpenAI’s API.', secret: true, optional: true },
    ],
    given: { PI_SKIP_VERSION_CHECK: '1' },
    sites: ['openrouter.ai', 'api.deepseek.com', 'api.moonshot.ai', 'generativelanguage.googleapis.com', 'api.openai.com'],
    stays: 'It stays at 1.11.0, the version we have tried here.',
    notes: [
      'It needs a key for one AI service. One is enough, and you fill it in below.',
      { text: 'OpenRouter’s key reaches the most models, and some of them are free.', link: 'Get a key at OpenRouter', url: 'https://openrouter.ai/keys' },
      'Pi can also sign in to some plans that you already pay for, with `/login`. Nobody has tried that in here yet, nor a real key.',
      'At its start it looks for `fd`, a program for finding files, and says that it couldn’t fetch it. It works without.',
    ],
  },
  {
    source: 'npm:@moonshot-ai/kimi-code@2.11.0',
    name: 'Kimi Code',
    about: 'Moonshot’s coding agent in a terminal, with a Kimi account or a key from its platform.',
    icon: icons.kimi,
    pageless: true,
    folder: HOME,
    good_for: ['files', 'jobs', 'checking'],
    // It has no setting for a key, and the file it keeps after signing in hasn't been looked for yet.
    signed_in: [],
    // Signing in answers web pages. The AI doesn't.
    sites: ['auth.kimi.ai', { host: 'api.kimi.ai', relay: true }, 'auth.kimi.com', { host: 'api.kimi.com', relay: true }, 'api.moonshot.ai', 'api.moonshot.cn'],
    stays: 'It stays at 2.11.0, the version we have tried here.',
    signIns: [
      { label: 'Sign in at kimi.ai', args: ['login', '--region', 'global'] },
      { label: 'Sign in at kimi.com (mainland China)', args: ['login', '--region', 'mainland-cn'] },
    ],
    before: [
      { relay: 'api.kimi.ai', text: 'With a Kimi account, what Kimi Code asks Kimi’s AI goes through the server of this Harbour OS. It is encrypted from this tab to Kimi, so the server can’t read it.' },
      { noRelay: 'api.kimi.ai', text: 'With a Kimi account it may not work here: Kimi’s AI refuses web pages, and the server of this Harbour OS isn’t set up to pass it on. With a key from Kimi’s platform it works.' },
      'It is meant for your own account, not for sharing one. Kimi doesn’t allow scripts to run it with a membership. For anything but personal use, Kimi points to a key from its platform.',
    ],
    notes: [
      'Kimi has two services, and an account belongs to one of them: kimi.com for mainland China, kimi.ai for everywhere else. Press the button for yours. A terminal shows an address and a code. Open the address, sign in there and confirm the code. Then come back and press “Open”.',
      'With a key instead: press “Open” and answer whether you trust the folder. Then type `/login` and choose “Kimi Platform (API key · platform.kimi.ai)”, or the one with `platform.kimi.com` if your account is in China.',
      { text: 'To get a key, make an account at the platform and create one there.', link: 'Open Kimi’s platform', url: 'https://platform.kimi.ai/console/api-keys' },
      'Nobody has tried it with a real account or key in here yet.',
    ],
  },
  {
    source: 'npm:@jkershaw/harbour',
    name: 'Harbour',
    about: 'A place for tasks and notes, for people and agents. An OpenRouter key adds its AI features.',
    icon: icons.harbour,
    words: ['--no-open'],
    settings: [{ name: 'OPENROUTER_API_KEY', about: 'A key for OpenRouter, for its AI features. Everything else works without it.', secret: true, optional: true }],
    sites: ['openrouter.ai'],
    notes: [{ text: 'An OpenRouter key is made on their page about keys.', link: 'Open OpenRouter', url: 'https://openrouter.ai/keys' }],
  },
  {
    source: 'npm:tiddlywiki',
    name: 'TiddlyWiki',
    about: 'A notebook that links to itself. Every note is a file.',
    icon: icons.tiddlywiki,
    // It reads the variable called PORT when it is given that word.
    words: ['notes', '--listen', 'port=PORT'],
    once: { args: ['notes', '--init', 'server'], makes: 'notes' },
  },
  {
    source: 'npm:node-red',
    name: 'Node-RED',
    about: 'Connect services and small programs by drawing lines.',
    icon: icons.nodered,
    // Its port is the one in the variable PORT, by itself.
    words: ['--userDir', `${APPS}/node-red/data`],
    size: { room: 'about 100 MB with its packages' },
    notes: ['It is large: about 100 MB of packages. A computer with little memory may not manage it.'],
  },
  {
    source: 'npm:@marp-team/marp-cli',
    name: 'Marp',
    about: 'Slides from Markdown files.',
    icon: icons.marp,
    words: ['-s', 'slides'],
    files: { 'slides/example.md': slides },
  },
  {
    source: 'npm:json-server',
    name: 'JSON Server',
    about: 'A pretend web service from one file, for trying out a front end.',
    icon: icons.json,
    words: ['example.json'],
    files: { 'example.json': `${JSON.stringify(shop, null, 2)}\n` },
  },
  {
    source: 'npm:http-server',
    name: 'HTTP Server',
    about: 'Shows a folder as a website.',
    icon: icons.http,
    words: [HOME, '-c-1'],
  },
  {
    source: CANON,
    name: 'Canon',
    about: 'A project as a picture to fly into, with its description, and how far each line of it is true.',
    icon: icons.canon,
    folder: HOME,
    notes: [
      'It opens on the list of projects when there is none in the home folder. A project that you fetched with git opens as a folder, a private one too. Since version 1.3 that was seen on 24 December 2026, on a phone and in a large window.',
      'By its address on GitHub no project opens in here yet, whatever Canon says is the reason. Fetch it first, under “Your projects” in the Store or with `git clone https://github.com/OWNER/NAME` in a Terminal, and open its folder.',
      'Having an AI build something needs an AI that takes on jobs, such as Claude Code, signed in or with a key. Nobody has tried that in here yet.',
    ],
  },
];

/**
 * Ours, and not there from the start: Install writes its folder, and then npm fetches the one package that it needs. The
 * package and its version stand in the package.json of the folder, which the desktop's server gives out at `/doom-app/`.
 */
export const doom = {
  source: 'built-in:doom',
  id: 'doom',
  name: 'Doom',
  about: 'The first episode of the game from 1993, with keys or two thumbs.',
  icon: icons.doom,
  size: { download: '2.8 MB' },
  // The same one as in the package.json of its folder.
  package: 'npm:@nicejsisverycool/tizendoom@0.1.6',
  before: ['Installing it fetches the npm package `@nicejsisverycool/tizendoom`, version 0.1.6, 2.8 MB, published there by nicejs-is-cool, and changes nothing in it. The package says ISC, but the engine in it is Chocolate Doom, under the GPL 2, and the levels are id Software’s shareware, which may be passed on unchanged and for nothing.'],
  notes: ['What Harbour OS makes around the engine is under the GPL 2 as well, with the licence in its folder.'],
};

/** The groups in the Store, by the names of what is in them. */
export const groups = [
  { name: 'AI that codes', holds: ['Claude Code', 'Pi', 'Kimi Code'] },
  { name: 'Projects', holds: ['Canon', 'Harbour'] },
  { name: 'Notes and slides', holds: ['TiddlyWiki', 'Marp', 'Notes'] },
  { name: 'Building blocks', holds: ['Node-RED', 'JSON Server', 'HTTP Server', 'Hello'] },
  { name: 'For a break', holds: ['Doom', 'Sheep'] },
];

/** Those that came with Harbour OS and can be uninstalled, for whoever wants them back. */
export const cameWithUs = [
  { source: 'built-in:sheep', id: 'sheep', name: 'Sheep', about: 'A small game for when you need a break. Bring the sheep home before it gets dark.' },
  { source: 'built-in:notes', id: 'notes', name: 'Notes', about: 'Lists, and what you don’t want to forget.' },
  { source: 'built-in:hello', id: 'hello', name: 'Hello', about: 'A small web server that needs no packages. A place to start from.', icon: icons.hello },
];

/** Those that have one of these words in their name or in what they are, the ones with the most of them first. */
export function withWords(items, words) {
  const all = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // A word such as “a” or “to” says nothing, unless it is all there is.
  const telling = all.filter((word) => word.length > 2);
  const wanted = telling.length ? telling : all;
  const starts = (text) => ` ${String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')}`;
  return items.map((item) => {
    const [name, about] = [starts(item.name), starts(item.about)];
    return { item, hits: wanted.reduce((sum, word) => sum + (name.includes(` ${word}`) ? 10 : about.includes(` ${word}`) ? 1 : 0), 0) };
  }).filter(({ hits }) => hits).sort((a, b) => b.hits - a.hits).map(({ item }) => item);
}

/** The entry for a source, whether or not that names a version. Another version than ours isn't one we have tried. */
export function entryFor(source) {
  return list.find((entry) => {
    const ours = readSource(entry.source);
    return ours.key === source.key && (!source.version || source.version === ours.version);
  });
}
