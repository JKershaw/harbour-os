// Built from canon/harbour-os/settings.md, "Accounts and keys": what each kept secret is called and is for.

/**
 * @param {string[]} names from `secrets.names()`: `github`, `ai` and `app:ID:SETTING`
 * @param {object[]} apps the records of the apps
 */
export function describe(names, apps) {
  const nameOf = (id) => apps.find((app) => app.id === id)?.name ?? id;
  const order = (name) => (name === 'github' ? 0 : name === 'ai' ? 1 : 2);
  return [...names].sort((a, b) => order(a) - order(b) || a.localeCompare(b)).map((key) => {
    if (key === 'github') {
      return {
        key,
        title: 'GitHub',
        purpose: 'Your projects in the Store, also the private ones, and git.',
        // Only an app with a setting for it gets the key. A yes that an older version kept for Terminal gives nothing now.
        users: apps.filter((app) => app.wants?.some((want) => want.name === 'GITHUB_TOKEN') && app.allowed?.some((yes) => yes.id === 'github')).map((app) => app.name ?? app.id),
      };
    }
    if (key === 'ai') {
      return { key, title: 'Key for the Assistant’s AI', purpose: 'Sent with each request to the AI service you chose, and nowhere else.', users: ['Assistant'] };
    }
    const [, id, ...rest] = key.split(':');
    const setting = rest.join(':');
    const app = apps.find((one) => one.id === id);
    const about = app?.wants?.find((want) => want.name === setting)?.about;
    return { key, title: `${setting} for ${nameOf(id)}`, purpose: about || 'A secret setting of this app.', users: [nameOf(id)], app: id, setting };
  });
}
