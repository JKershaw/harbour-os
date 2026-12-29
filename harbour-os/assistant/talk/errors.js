// Built from canon/packs/ai-services.md, "When it refuses": what the person is told.

export class ServiceError extends Error {
  /** @param {string} why a sentence for the person */
  constructor(why, { busy = false, tooLong = false, retryAfter = null, detail = '', status = 0 } = {}) {
    super(why);
    Object.assign(this, { why, busy, tooLong, retryAfter, detail, status });
  }
}

const BUSY = [429, 500, 502, 503, 504, 529];
const TOO_LONG = /prompt is too long|too long for|context.{0,12}(length|window|size|limit)|maximum context|exceeds? the (available )?context|context_length_exceeded|too many (input )?tokens/i;

export const serviceName = (service) => service.kind === 'anthropic' ? 'Anthropic'
  : /^https:\/\/openrouter\.ai\b/.test(service.address) ? 'OpenRouter' : 'The service';

export const UNREACHABLE = 'The service can’t be reached: no internet, a wrong address, or a service that doesn’t accept requests from web pages.';
export const REDIRECTED = 'The service tried to send the request somewhere else. It wasn’t followed, so your key went nowhere else.';

/**
 * A key, wherever it would show up, is replaced by dots. A header loses the spaces and line ends around its value, so a
 * service that sends back what it got has the key without them. Inside JSON it may be written with backslashes.
 * Do this before a text is cut: a key that was cut in two is no longer found.
 */
export function withoutKey(text, key) {
  const whole = String(key ?? '');
  const bare = whole.trim();
  if (!bare) return String(text);
  const forms = [whole, bare, JSON.stringify(whole).slice(1, -1), JSON.stringify(bare).slice(1, -1)];
  return forms.sort((a, b) => b.length - a.length).reduce((out, form) => out.split(form).join('••••••'), String(text));
}

/** What a refusal means, from its status and the error the service sent. */
export function refusal(service, status, error, retryAfter = null) {
  const said = withoutKey(typeof error === 'string' ? error : error?.message ?? '', service.key).trim().slice(0, 600);
  const type = `${error?.type ?? ''} ${error?.code ?? ''}`;
  const tooLong = status === 413 || ((status === 400 || (status === 200 && !/rate_limit|overloaded/i.test(type))) && TOO_LONG.test(`${type} ${said}`));
  const code = typeof error?.code === 'number' ? error.code : 0;
  const real = status === 200 ? code || (/overloaded/i.test(type) ? 529 : /rate_limit/i.test(type) ? 429 : /api_error|server_error/i.test(type) ? 500 : 200) : status;
  // It says 401 to that as well, though the key is right.
  const noPages = (real === 401 || real === 403) && /CORS requests are not allowed/i.test(said);
  const why = noPages ? 'This account doesn’t answer web pages, and the Assistant is one. The key itself may be right. Use a key from another account or another service, such as OpenRouter.'
    : tooLong ? 'The talk has become too long for this model.'
    : real === 401 || real === 403 ? 'The key doesn’t work, or may not use this model.'
    : real === 402 ? 'There is no money left with the service.'
    : real === 404 ? 'The service doesn’t have this model.'
    : BUSY.includes(real) ? 'The service is busy or has a problem of its own.'
    : 'The service refused the request.';
  const detail = said ? `${serviceName(service)} says: ${said}` : status === 200 ? '' : `Status ${status}.`;
  return new ServiceError(detail ? `${why}\n${detail}` : why, { busy: BUSY.includes(real), tooLong, retryAfter, detail, status: real });
}

/** Seconds from a `retry-after` header, or null. */
export function retrySeconds(header) {
  if (header == null || header === '') return null;
  const n = Number(header);
  if (Number.isFinite(n)) return Math.max(0, n);
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, Math.round((at - Date.now()) / 1000));
}
