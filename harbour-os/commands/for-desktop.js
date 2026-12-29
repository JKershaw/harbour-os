// Built from canon/harbour-os/commands/desktop.md, "`git` asking for GitHub": the desktop's side of it.
//
// It runs in the page and needs nothing else. A `git` that needs a key makes a pair of keys, and writes the public one
// into `NAME.req` as `pub`, with what it wants, `project` and `send`, and with `mac` over all three, which only somebody
// who knows the word in that program's HARBOUR_ASK can make. The token goes back locked with that key, so that another program that reads `NAME.ans` learns nothing.

const encoder = new TextEncoder();

/**
 * What the program that was given `word` asks for, if it is the one that wrote this request.
 * @param {string | Uint8Array} request what is in `NAME.req`
 * @param {string} word the program's HARBOUR_ASK
 * @returns {Promise<{ project: string, send: boolean } | null>} null too for a request that is broken or only half written
 */
export async function isFrom(request, word) {
  if (!word) return null;
  try {
    const { pub, project, send, mac } = read(request);
    if (bytes(pub).length !== 32) return null;
    // It stands in a question to the person, so it has to be a project's name and nothing else.
    if (typeof project !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(project) || typeof send !== 'boolean') return null;
    const key = await crypto.subtle.importKey('raw', encoder.encode(word), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const said = encoder.encode(JSON.stringify([pub, project, send]));
    return await crypto.subtle.verify('HMAC', key, bytes(mac), said) ? { project, send } : null;
  } catch {
    return null;
  }
}

/**
 * The text to write into `NAME.ans`.
 * @param {string | Uint8Array} request what is in `NAME.req`
 * @param {string | null} token null for a no
 * @returns {Promise<string>}
 */
export async function answer(request, token) {
  if (token === null) return JSON.stringify({ token: null });
  if (typeof token !== 'string' || !token) throw new TypeError('The token has to be a text, or null for a no');
  return JSON.stringify(await lock(token, read(request).pub));
}

/** Locks a token so that only whoever holds the secret half of `pub` can read it. */
async function lock(token, pub) {
  const theirs = bytes(pub);
  if (theirs.length !== 32) throw new TypeError('The request has no usable key');
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const both = x25519(secret, theirs);
  // A few made-up keys give the same result for every secret, and then anybody could read the token.
  if (both.every((byte) => byte === 0)) throw new TypeError('The request has no usable key');
  const shared = await crypto.subtle.digest('SHA-256', both);
  const key = await crypto.subtle.importKey('raw', shared, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(token)));
  return { pub: b64(x25519(secret)), iv: b64(iv), token: b64(locked) };
}

const read = (request) => JSON.parse(typeof request === 'string' ? request : new TextDecoder().decode(request));
const bytes = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
const b64 = (data) => btoa(String.fromCharCode(...data));

const P = 2n ** 255n - 19n;
const mod = (number) => ((number % P) + P) % P;

function power(base, exponent) {
  let result = 1n;
  for (let b = mod(base), e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % P;
    b = (b * b) % P;
  }
  return result;
}

const toNumber = (data) => data.reduceRight((all, byte) => (all << 8n) | BigInt(byte), 0n);

/** X25519 as in RFC 7748. Without `point` it gives the public key that belongs to `secret`. */
function x25519(secret, point = Uint8Array.of(9, ...new Uint8Array(31))) {
  const scalar = Uint8Array.from(secret);
  scalar[0] &= 248;
  scalar[31] = (scalar[31] & 127) | 64;
  const k = toNumber(scalar);
  const x1 = mod(toNumber(point) & ((1n << 255n) - 1n));
  let [x2, z2, x3, z3] = [1n, 0n, x1, 1n];
  let swapped = 0n;
  for (let t = 254n; t >= 0n; t -= 1n) {
    const bit = (k >> t) & 1n;
    if (swapped !== bit) [x2, z2, x3, z3] = [x3, z3, x2, z2];
    swapped = bit;
    const a = x2 + z2;
    const b = x2 - z2;
    const aa = mod(a * a);
    const bb = mod(b * b);
    const e = aa - bb;
    const da = mod((x3 - z3) * a);
    const cb = mod((x3 + z3) * b);
    x3 = mod((da + cb) ** 2n);
    z3 = mod(x1 * mod((da - cb) ** 2n));
    x2 = mod(aa * bb);
    z2 = mod(e * (aa + 121665n * e));
  }
  if (swapped) [x2, z2] = [x3, z3];
  let left = mod(x2 * power(z2, P - 2n));
  return Uint8Array.from({ length: 32 }, () => {
    const byte = Number(left & 255n);
    left >>= 8n;
    return byte;
  });
}
