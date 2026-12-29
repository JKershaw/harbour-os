// Built from canon/harbour-os/starting.md, "The relay", and canon/packs/through-a-relay.md: the page's side. The build
// makes `/relay/connect.js` of it, which the runtime loads into a worker of its own when a program first asks one of the relay's hosts.
// The bytes go through a WebSocket to our server, which copies them to the service. They are encrypted here, by rustls
// (tls/lib.rs), so that only the service can read them.

const HERE = new URL('./', import.meta.url);
const OLD_WORD = 4001;
const NOT_ALLOWED = 'ERR_HARBOUR_SITE';
const PIECE = 64 * 1024; // encrypted and sent at once
const MUCH = 512 * 1024; // on its way to the service at once, and kept here for a program that reads slowly
const TELL = 128 * 1024; // before the relay hears that so much has been dealt with
const LAST = 2000; // for what was sent before the connection closed

/** An error in words, for the person at the terminal. */
const trouble = (host, why, code = 'ERR_HARBOUR_RELAY') => Object.assign(new Error(`${host}: ${why}`), { code });

const CERTIFICATE = [[/UnknownIssuer/, 'nobody we trust has signed it', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'], [/Expired/, 'it has expired', 'CERT_HAS_EXPIRED'], [/NotValidYet/, 'it isn’t valid yet', 'CERT_NOT_YET_VALID'], [/NotValidForName|not valid for name/, 'it is for another name', 'ERR_TLS_CERT_ALTNAME_INVALID']];
function ofTls(host, error) {
  const said = String(error?.message ?? error);
  if (!/certificate/i.test(said)) return trouble(host, `The encrypted connection broke: ${said}`);
  const [, why, code] = CERTIFICATE.find(([one]) => one.test(said)) ?? [null, said, 'CERT_REJECTED'];
  return trouble(host, `Its certificate isn’t right, so nothing was sent to it: ${why}.`, code);
}

/** Certificates of one's own, from the text of a file. One that can't be read is left out. */
function extra(text) {
  const all = [];
  for (const [, inside] of String(text ?? '').matchAll(/-----BEGIN (?:TRUSTED )?CERTIFICATE-----([^-]+)-----END/g)) {
    try { all.push(Uint8Array.from(atob(inside.replace(/\s/g, '')), (one) => one.charCodeAt(0))); } catch { /* left out */ }
  }
  return all;
}

let loading = null;
/** The encryption, once for each worker. */
function encryption() {
  loading ??= (async () => {
    const answer = await fetch(new URL('tls.wasm', HERE));
    if (!answer.ok) throw new Error(`the server answered ${answer.status}`);
    globalThis.harbourTls = new Uint8Array(await answer.arrayBuffer()); // read by tlspipe.js, as the build leaves it
    try { return (await import('./tls/tlspipe.js')).Tls; } finally { delete globalThis.harbourTls; }
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

/**
 * An encrypted connection to `host`, on port 443.
 * @param {string} host
 * @param {{ certificates?: string | null, ask: (question: { host: string, old?: string }) => Promise<string> }} own
 *   `ask({ host, old })` gives the word that opens the relay for that host, and another one if `old` isn't good any more:
 *   only our own page gets one, and programs run at another origin. When the person doesn't allow the host it fails
 *   with `ERR_HARBOUR_SITE` and a sentence for them
 * @returns {Promise<{ readable: ReadableStream<Uint8Array>, writable: WritableStream<Uint8Array> }>} what is inside the encryption
 */
export async function connect(host, { certificates = null, ask }) {
  let Tls, word;
  try { [Tls, word] = await Promise.all([encryption(), ask({ host })]); } catch (error) {
    if (error.code === NOT_ALLOWED) throw error; // it says why itself
    throw trouble(host, `The relay of Harbour OS can’t be reached, and without it this service doesn’t answer programs in a web page (${error.message}).`);
  }
  const tls = new Tls(host, extra(certificates));
  const ready = Promise.withResolvers();
  const broken = Promise.withResolvers(); // what is still to be written then fails
  broken.promise.catch(() => {});
  let socket, incoming, over = false, isReady = false;
  let unheard = []; // sent before anything came back, in case it has to be sent again
  let next = 0, early = new Map(); // some runtimes hand on out of order what has arrived, so each piece has its number
  let got = 0, told = 0; // bytes from the relay, and how many of them it knows to be dealt with
  let sent = 0, passed = 0, more = null; // bytes to the relay, how many of them the service has, and who waits for that

  function finish(error) {
    if (over) return;
    over = true;
    if (error) {
      ready.reject(error);
      broken.reject(error);
      try { incoming.error(error); } catch { /* it has ended */ }
    } else try { incoming.close(); } catch { /* it has ended */ }
    more?.();
    try { socket?.close(); } catch { /* it has closed */ }
    try { tls.free(); } catch { /* it broke */ }
  }
  function flush() {
    const bytes = tls.goes();
    if (!bytes.length) return;
    unheard?.push(bytes);
    sent += bytes.length;
    if (socket?.readyState === 1) socket.send(bytes);
  }
  // A WebSocket can't be told to wait, so the relay is told what has been dealt with.
  function tell() {
    if (over || got - told < TELL || incoming.desiredSize <= 0 || socket.readyState !== 1) return;
    told = got;
    socket.send(String(got));
  }
  function came(bytes) {
    got += bytes.length;
    try {
      tls.came(bytes);
      flush();
      if (!isReady && tls.ready()) { isReady = true; ready.resolve(); }
      const said = tls.hear();
      if (said.length) incoming.enqueue(said);
      tell();
    } catch (error) {
      try { flush(); } catch { /* it can't even say why */ }
      finish(ofTls(host, error));
    }
  }
  function heard(message) {
    unheard = null;
    early.set(new DataView(message.buffer).getUint32(0), message.subarray(4));
    for (let bytes; !over && (bytes = early.get(next)); next += 1) {
      early.delete(next);
      if (bytes.length) came(bytes);
      else finish(isReady ? null : trouble(host, 'The service hung up before the connection was encrypted.')); // that was all
    }
  }
  function open(mayAsk) {
    const mine = socket = new WebSocket(`${String(HERE).replace(/^http/, 'ws')}?to=${encodeURIComponent(host)}&word=${encodeURIComponent(word)}&count=1`);
    mine.binaryType = 'arraybuffer';
    mine.onopen = () => { for (const bytes of unheard ?? []) mine.send(bytes); };
    mine.onmessage = ({ data }) => {
      if (over) return;
      if (typeof data !== 'string') return void heard(new Uint8Array(data));
      passed = Math.max(passed, Number(data) || 0);
      if (sent - passed < MUCH) more?.();
    };
    mine.onclose = async ({ code, reason }) => {
      if (over) return;
      if (code === OLD_WORD && mayAsk) {
        try { word = await ask({ host, old: word }); return over ? undefined : open(false); } catch (error) {
          if (error.code === NOT_ALLOWED) return void finish(error);
          /* anything else is said below */
        }
      }
      if (code >= 4000) return void finish(trouble(host, `The relay of Harbour OS refused: ${reason || `error ${code}`}.`));
      if (unheard) return void finish(trouble(host, 'The relay of Harbour OS can’t be reached, and without it this service doesn’t answer programs in a web page.'));
      setTimeout(() => finish(trouble(host, 'The connection through the relay of Harbour OS was cut off.', 'ECONNRESET')), LAST);
    };
  }

  const readable = new ReadableStream({ start(one) { incoming = one; }, pull() { if (socket) tell(); }, cancel() { finish(); } }, { highWaterMark: MUCH, size: (bytes) => bytes.length });
  const writable = new WritableStream({
    async write(chunk) {
      // Much goes in pieces, and the next ones wait until the service has taken the first.
      for (let from = 0; from < chunk.length; from += PIECE) {
        while (!over && sent - passed >= MUCH) await new Promise((done) => { more = () => { more = null; done(); }; });
        if (over) return broken.promise.then(() => {}, (error) => { throw error; });
        try { tls.say(chunk.subarray(from, from + PIECE)); flush(); } catch (error) { finish(ofTls(host, error)); throw ofTls(host, error); }
      }
      return undefined;
    },
    close() { if (!over) try { tls.end(); flush(); } catch { /* it has ended already */ } },
    abort() { finish(); },
  });
  try { flush(); } catch (error) { finish(ofTls(host, error)); }
  if (!over) open(true);
  await ready.promise;
  return { readable, writable };
}
