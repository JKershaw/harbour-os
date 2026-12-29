// Built from canon/harbour-os/things.md, "An app's record", and parts.md, `setUp()`:
// an app's folder says what the app is, and its record is made to agree with it.

import { APPS, HOME, readSource } from './source.js';

const decoder = new TextDecoder();
export const folderOf = (id) => `${APPS}/${id}`;

/** What the maker decides. Everything else in a record belongs to somebody else. */
export const MAKERS = ['name', 'icon', 'about', 'version', 'source', 'start', 'width', 'height', 'sites', 'wants'];

export async function readText(os, path) {
  try {
    const bytes = await os.runtime.files.read(path);
    if (bytes === undefined || bytes === null) return null;
    return typeof bytes === 'string' ? bytes : decoder.decode(bytes);
  } catch {
    return null;
  }
}

export async function readJson(os, path) {
  try {
    return JSON.parse(await readText(os, path));
  } catch {
    return null;
  }
}

/** What is in a folder, or nothing if it isn't there. */
export async function inFolder(os, path) {
  try {
    return (await os.runtime.files.list(path)) ?? [];
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') return [];
    throw error;
  }
}

/** The facts as an app's folder has them, or null if nothing is installed there. */
export async function factsIn(os, id) {
  const facts = await readJson(os, `${folderOf(id)}/.harbour-app/app.json`);
  return facts?.source && facts.start?.command ? facts : null;
}

export const factsText = (facts) => `${JSON.stringify(facts, null, 2)}\n`;

/**
 * Makes the record agree with the facts, and leaves alone what isn't the maker's.
 * @param {object} [person] settings and extraArgs, for an app that has no record yet
 */
export function writeRecord(os, id, facts, person = {}) {
  const { records } = os;
  const now = records.get('apps', id);
  const wanted = Object.fromEntries(MAKERS.map((name) => [name, facts[name]]));
  wanted.sites ??= [];
  wanted.wants ??= [];
  if (!now) {
    const fields = Object.fromEntries(Object.entries(wanted).filter(([, value]) => value !== undefined && value !== null));
    records.add('apps', { id, ...fields, settings: {}, extraArgs: [], allowed: [], ...person });
    return;
  }
  const changes = {};
  for (const [name, value] of Object.entries(wanted)) {
    // What an app hasn't got, its record hasn't either: given as `undefined`, a field goes away. An older record may
    // still hold a `null` there.
    if (now[name] === null || JSON.stringify(now[name] ?? null) !== JSON.stringify(value ?? null)) changes[name] = value ?? undefined;
  }
  // A record from before these had a place.
  if (!now.settings) changes.settings = {};
  if (!now.extraArgs) changes.extraArgs = [];
  if (!now.allowed) changes.allowed = [];
  if (Object.keys(changes).length) records.change('apps', id, changes);
}

// What was kept of an app whose data the person kept when uninstalling: `{ ID: { key, settings, extraArgs } }`.
const KEPT = 'kept-apps';
export const keptFor = (os, id) => os.records.value(KEPT)?.[id];

export function keep(os, app) {
  const { settings = {}, extraArgs = [] } = app;
  os.records.setValue(KEPT, { ...os.records.value(KEPT), [app.id]: { key: app.source === 'built-in' ? `built-in:${app.id}` : readSource(app.source).key, settings, extraArgs } });
}

export function forget(os, id) {
  const { [id]: gone, ...others } = os.records.value(KEPT) ?? {};
  if (gone) os.records.setValue(KEPT, others);
}

/** Takes away the secrets that an app's settings point at. */
export async function dropSecrets(os, app) {
  const { secrets } = os.permissions;
  for (const [name, value] of Object.entries(app.settings ?? {})) {
    if (value && typeof value === 'object') await secrets.remove(`app:${app.id}:${name}`);
  }
}

export const isAlive = (program) => ['waiting', 'starting', 'running', 'stopping'].includes(program.state);
export const alivePrograms = (os, id) => os.records.all('programs').filter((program) => program.app === id && isAlive(program));

/** Stops a program. One that nobody can end counts as stopped then, and Programs has said so, so it isn't in the way. */
export async function stopped(os, id) {
  try {
    await os.programs.stop(id);
  } catch (error) {
    if (isAlive(os.records.get('programs', id) ?? { state: 'stopped' })) throw error;
  }
}

/** Whether something is in the home folder already. */
export const inHome = async (os, path) => {
  const cut = path.lastIndexOf('/');
  return (await inFolder(os, path.slice(0, cut) || HOME)).some((one) => one.name === path.slice(cut + 1));
};
