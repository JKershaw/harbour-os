// Built from canon/packs/ai-services.md: the list of models, and whether an address and a key work.
import { ServiceError, refusal, withoutKey } from './errors.js';
import { baseAddress, call, refused } from './http.js';

const isOpenRouter = (service) => /^https:\/\/openrouter\.ai\b/.test(baseAddress(service.address));
const why = (service, error) => withoutKey(error instanceof ServiceError ? error.why : `Something went wrong: ${error.message}`, service.key);

/** The newest model that has `opus` in its id, preferring a plain one over variants of it. */
function newestOpus(list, pattern) {
  const found = list.filter((m) => pattern.test(m.id));
  found.sort((a, b) => (b.made ?? 0) - (a.made ?? 0));
  return found.find((m) => !/:|fast|preview/.test(m.id)) ?? found[0];
}

/** `{ ok, models: [{ id, name }], suggested, why }` */
export async function models(service, { fetch, signal } = {}) {
  try {
    const anthropic = service.kind === 'anthropic';
    const response = await call(service, anthropic ? '/models?limit=1000' : '/models', { fetch, signal });
    if (!response.ok) throw await refused(service, response);
    const json = await response.json().catch(() => null);
    let list = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : null;
    if (!list) throw new ServiceError('The service gave no list of models. Type the name of one.');
    if (isOpenRouter(service)) list = list.filter((m) => m.supported_parameters?.includes('tools'));
    list = list.filter((m) => m.id).map((m) => ({ id: m.id, name: m.display_name ?? m.name ?? m.id, made: m.created ?? (Date.parse(m.created_at) || 0) }));
    const best = anthropic ? newestOpus(list, /opus/) : isOpenRouter(service) ? newestOpus(list, /^anthropic\/.*opus/) : list[0];
    return { ok: true, models: list.map(({ id, name }) => ({ id, name })), suggested: (best ?? list[0])?.id ?? null, why: null };
  } catch (error) {
    return { ok: false, models: [], suggested: null, why: why(service, error) };
  }
}

const isAnthropic = (service) => /^https:\/\/api\.anthropic\.com(\/|$)/.test(baseAddress(service.address));
const WEB_PAGE = 'That address answers with a web page, not with an AI. Such an address often ends in /v1.';
const NO_AI = 'There is no AI at that address. Such an address often ends in /v1.';
const NOT_AI = 'What answers at that address is not an AI. Such an address often ends in /v1.';
/** Some servers refuse a key with another status than 401. */
const KEY_REFUSED = /unauthori[sz]ed|authentication|(invalid|incorrect|wrong|expired|revoked)[ _-]+(api[ _-]?key|access[ _-]?token|credential)|(api[ _-]?key|access[ _-]?token|credential)s?( provided| you gave)?( is| was)?[ _-]+(not valid|invalid|incorrect|wrong|expired|revoked|missing|required)/i;

/** What a response says, and what kind of thing it is. */
async function said(response) {
  const text = (await response.clone().text().catch(() => '')).trim();
  let json;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  const page = /text\/html/i.test(response.headers?.get('content-type') ?? '') || text.startsWith('<');
  return { text, json, page: page && json === undefined };
}

/**
 * `{ ok, why }`. It costs nothing: nothing here makes the service write anything.
 *
 * Anthropic's list of models and OpenRouter's `/key` need the key, so they say whether it works. Anywhere else a list
 * may be open to anybody, or there may be a web page, so an empty request also goes to where the talk would go.
 */
export async function check(service, { fetch, signal } = {}) {
  const no = (text) => ({ ok: false, why: text });
  try {
    const anthropic = service.kind === 'anthropic';
    const known = anthropic ? isAnthropic(service) : isOpenRouter(service);
    const asked = await call(service, anthropic ? '/models?limit=1' : known ? '/key' : '/models', { fetch, signal });
    if (asked.ok) {
      const { json, page } = await said(asked);
      if (page) return no(WEB_PAGE);
      if (known) return json === undefined ? no(NOT_AI) : { ok: true, why: null };
    } else if (known || ![404, 405, 501].includes(asked.status)) throw await refused(service, asked);

    // An empty request costs nothing, and shows whether there is anything to talk to, and what it makes of the key.
    const response = await call(service, anthropic ? '/messages' : '/chat/completions', { fetch, signal, body: {} });
    const { text, json, page } = await said(response);
    const error = json?.error ?? json?.message ?? json?.detail;
    const words = error === undefined ? (json === undefined ? text : '') : JSON.stringify(error);
    if (page && ![401, 402, 403, 502, 503, 504].includes(response.status)) return no(response.ok ? WEB_PAGE : NO_AI);
    if ([404, 405, 501].includes(response.status)) {
      // Some say 404 to a model that they don't have, and an empty request names none. Then there is an AI.
      return /model/i.test(words) ? { ok: true, why: null } : no(NO_AI);
    }
    if ([401, 402, 403, 502, 503, 504].includes(response.status)) throw await refused(service, response);
    if (KEY_REFUSED.test(words)) throw refusal(service, 401, typeof error === 'string' || error?.message ? error : words);
    if (response.ok && json === undefined && !/^(data|event):|^:/.test(text)) return no(NOT_AI);
    // Anything else is a complaint about the empty request, or a passing trouble: the key wasn't refused.
    return { ok: true, why: null };
  } catch (error) {
    return { ok: false, why: why(service, error) };
  }
}
