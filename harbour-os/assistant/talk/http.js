// Built from canon/harbour-os/controls/assistant/talk.md: the key goes to the one address and nowhere else.
import { ServiceError, REDIRECTED, UNREACHABLE, refusal, retrySeconds } from './errors.js';

export const baseAddress = (address) => String(address ?? '').trim().replace(/\/+$/, '').replace(/\/(messages|chat\/completions|models)$/, '');

export function headers(service) {
  if (service.kind === 'anthropic') {
    return {
      ...(service.key ? { 'x-api-key': service.key } : {}),
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    };
  }
  return service.key ? { authorization: `Bearer ${service.key}` } : {};
}

/** A request to the service. It never follows a redirect, and throws a `ServiceError` for what it can't reach. */
export async function call(service, path, { fetch = globalThis.fetch, body, signal } = {}) {
  let response;
  try {
    response = await fetch(baseAddress(service.address) + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...headers(service), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
      credentials: 'omit',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ServiceError(UNREACHABLE);
  }
  if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) throw new ServiceError(REDIRECTED);
  return response;
}

/** The `ServiceError` for an answer that isn't a success. */
export async function refused(service, response) {
  const text = await response.text().catch(() => '');
  // Not cut here: `refusal` cuts it, after the key is out.
  let error = text;
  try {
    const json = JSON.parse(text);
    error = json.error ?? json.message ?? json.detail ?? error;
  } catch { /* not JSON: show what it said */ }
  if (/^\s*</.test(String(error))) error = '';
  return refusal(service, response.status, error, retrySeconds(response.headers?.get('retry-after')));
}
