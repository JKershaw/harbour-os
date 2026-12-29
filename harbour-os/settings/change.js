// Built from canon/harbour-os/controls.md: the action `change`, for an app's settings and for light or dark.

export const LOOKS = ['light', 'dark', 'system'];

const fail = (code, message) => Object.assign(new Error(message), { code });
const given = (value) => value !== undefined && value !== null;

/** Whether a setting of this app holds a secret, which no action may set. */
export function isSecret(app, name) {
  return name === 'GITHUB_TOKEN'
    || Boolean(app.wants?.some((want) => want.name === name && want.secret))
    || Boolean(app.settings?.[name]?.secret);
}

export function createChange(os, changedLook) {
  return async function change(input, from) {
    const { app: id, settings, extraArgs, look } = input ?? {};
    if (given(look)) {
      if (given(id) || given(settings) || given(extraArgs)) {
        throw fail('bad_input', 'Change either `look`, or an `app`, not both at once.');
      }
      if (!LOOKS.includes(look)) throw fail('bad_input', '`look` is `light`, `dark` or `system`.');
      os.desktop.look(look);
      changedLook();
      return { restart: [] };
    }
    if (!given(id)) throw fail('bad_input', 'Say what to change: `look`, or an `app` with `settings` or `extraArgs`.');
    const app = os.records.get('apps', id);
    if (!app) {
      const all = os.records.all('apps').map((one) => `\`${one.id}\``).join(', ');
      throw fail('not_found', `There is no app called \`${id}\`.${all ? ` There are: ${all}.` : ''}`);
    }
    const changes = {};
    if (given(settings)) {
      if (typeof settings !== 'object' || Array.isArray(settings)
        || Object.values(settings).some((value) => given(value) && typeof value !== 'string')) {
        throw fail('bad_input', '`settings` is names with a text for each, such as `{ "NAME": "value" }`.');
      }
      const secret = Object.keys(settings).find((name) => isSecret(app, name));
      if (secret && from?.by !== 'person') {
        throw fail('not_allowed', `\`${secret}\` is a secret, so only the person can set it. Ask them to do it on the page of ${app.name ?? id} in the Store.`);
      }
      changes.settings = settings;
    }
    if (given(extraArgs)) {
      if (!Array.isArray(extraArgs) || extraArgs.some((word) => typeof word !== 'string')) {
        throw fail('bad_input', '`extraArgs` is a list of words, such as `["--port", "8080"]`.');
      }
      changes.extraArgs = extraArgs;
    }
    if (!Object.keys(changes).length) throw fail('bad_input', 'Give `settings` or `extraArgs` to change.');
    const result = await os.apps.change(id, changes);
    return { restart: (Array.isArray(result) ? result : result?.restart) ?? [] };
  };
}
