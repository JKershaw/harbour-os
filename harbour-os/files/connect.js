// Built from canon/harbour-os/files/copies.md. What has to be connected again after a copy was brought back,
// since accounts and keys are never in one.

const good = (one) => one && typeof one.what === 'string' && one.what.length <= 120 && ['settings', 'store'].includes(one.screen) && /^[\w-]+(#settings)?$/.test(one.about ?? '');
/** The list of a file that may be somebody else's. */
export const connections = (list) => (Array.isArray(list) ? list.filter(good).slice(0, 50).map(({ what, screen, about }) => ({ what, screen, about })) : []);

/** What this workspace has connected now. @returns {Promise<{ what: string, screen: string, about: string }[]>} */
export async function connected(os, apps) {
  const out = [];
  if (os.permissions?.github?.state?.().account) out.push({ what: 'GitHub', screen: 'settings', about: 'github' });
  const names = await os.permissions?.secrets?.names?.() ?? [];
  if (names.includes('ai')) out.push({ what: 'the key of the Assistant', screen: 'settings', about: 'ais' });
  for (const app of apps) {
    for (const [name, value] of Object.entries(app.settings ?? {})) if (value?.secret) out.push({ what: `${name} of ${app.name}`, screen: 'store', about: `${app.id}#settings` });
  }
  return out;
}

export const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** The one notice. It has room for one button, so with several things it leads to Settings. */
export function connecting(os, list) {
  const to = list.length === 1 ? list[0] : { screen: 'settings', about: 'github' };
  return { text: `To connect again: ${listed(list.map((one) => one.what))}.`, button: list.length === 1 ? 'Connect' : 'Open Settings',
    press: () => os.controls.do('open', { screen: to.screen, about: to.about }, { by: 'person' }) };
}
