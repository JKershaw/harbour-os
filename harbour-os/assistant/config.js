// Built from canon/harbour-os/controls/assistant.md, "Which AI". The choice belongs to the browser, not to a workspace.
// The key is not here: Permissions keeps it, as the secret `ai`.

const KEY = 'harbour-os-3-assistant';

export const SERVICES = {
  anthropic: { name: 'Anthropic', about: 'The Claude models. Needs a key.', kind: 'anthropic', address: 'https://api.anthropic.com/v1', keys: 'https://console.anthropic.com/settings/keys', model: 'claude-opus-5-6' },
  openrouter: { name: 'OpenRouter', about: 'Many models behind one key.', kind: 'openai', address: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/settings/keys', model: '' },
  other: { name: 'Another one', about: 'Any address that speaks as OpenAI does, such as an AI on your own computer.', kind: 'openai', address: '', model: '' },
  small: { name: 'A small one in this browser', about: 'Free and without a key. For trying it out.' },
};

export const SIZES = {
  small: { name: 'Small', gb: '1 GB', model: 'Qwen3-1.7B', about: 'Runs on most computers with a graphics card.' },
  better: { name: 'Better', gb: '2.5 GB', model: 'Qwen3-4B', about: 'Wants a good graphics card.' },
};

const EMPTY = { ai: null, address: '', model: '', size: 'small', steps: 50, downloading: null, got: [] };

export function load() {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...EMPTY };
  }
}

export function store(changes) {
  const next = { ...load(), ...changes };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export const needsKey = (ai) => ai === 'anthropic' || ai === 'openrouter';

/** `{ kind, address, key, model }` for the talk, or null when no AI is ready to be used. */
export async function service(os, config = load()) {
  const known = SERVICES[config.ai];
  if (!known?.kind) return null;
  const key = (await os.permissions.secrets.get('ai')) || undefined;
  const address = config.ai === 'other' ? config.address : known.address;
  if (!address || !config.model || (needsKey(config.ai) && !key)) return null;
  return { kind: known.kind, address, key, model: config.model };
}

export async function ready(os, config = load()) {
  return config.ai === 'small' || (await service(os, config)) !== null;
}

/** The sizes of the small AI that have been downloaded to the end. */
export const got = (config = load()) => config.got.length || config.ai !== 'small' ? config.got : [config.size];

export function describeAI(config = load()) {
  if (config.ai === 'small') return `Small AI in this browser · ${SIZES[config.size].name}`;
  return SERVICES[config.ai] ? `${config.ai === 'other' ? config.address.replace(/^https?:\/\//, '').replace(/\/v1$/, '') : SERVICES[config.ai].name} · ${config.model}` : '';
}
