// Built from canon/harbour-os/starting.md, "The relay", and canon/packs/through-a-relay.md: what the server answers at
// `/relay/`. It copies bytes between a program in the tab and a few hosts that don't answer web pages. They are encrypted
// from end to end, so nothing here can read them, and nothing here writes any of them down.
// For the owner of the server it goes to other hosts too, and for nobody into the server's own network.
// Once it is on, it goes to the sites of our own apps as well, which Apps keeps in `apps/relay.json`.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { WebSocketServer } from 'ws';

const PLACE = '/relay/';
const DAY = 24 * 60 * 60_000;
export const LIMITS = { each: 20, all: 200, idle: 5 * 60_000, longest: 60 * 60_000, connect: 10_000, hour: 60 * 60_000 };
/** How a connection ends that wasn't to be. The reason beside it is a sentence for the person. */
const NO = { word: 4001, host: 4003, unreachable: 4004, late: 4008, many: 4029 };
/**
 * More than this on its way to one side, and the other has to wait. A page can't let a WebSocket wait, and what it hasn't
 * read piles up in the browser. So with `count=1` in the address both sides say, as text, how many bytes they have dealt
 * with so far.
 */
const MUCH = 1024 * 1024;

const list = (text) => String(text ?? '').split(',').map((one) => one.trim().toLowerCase()).filter(Boolean);
/** The hosts that whoever runs the server names. None means that it is off. */
const named = () => list(process.env.RELAY);
/** The sites on our own list of apps that refuse web pages. It comes with the code, so it is read once. */
const OURS = (() => {
  try {
    const said = JSON.parse(readFileSync(new URL('../apps/relay.json', import.meta.url), 'utf8'));
    if (Array.isArray(said) && said.every((one) => typeof one === 'string')) return said.map((one) => one.toLowerCase());
  } catch { /* said below */ }
  if (named().length) console.error('Relay: apps/relay.json can’t be read, so it goes only to the hosts in RELAY.');
  return [];
})();
/** The hosts it reaches for anybody. Empty when it is off. */
const hosts = () => (named().length ? [...new Set([...named(), ...OURS])] : []);
/** Only for trying it out: other places behind the hosts. */
function placeOf(host) {
  for (const one of list(process.env.TEST_RELAY)) {
    const [, name, to, port] = /^([^=]+)=(.+):(\d+)$/.exec(one) ?? [];
    if (name === host) return { host: to, port: Number(port) };
  }
  return { host, port: 443 };
}

// ---- Never into the server's own network

/** What IPv4 has set aside: private, local and reserved. The last is how a computer at Azure reaches its own host. */
const SET_ASIDE = ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4', '168.63.129.16/32'];
const block = (ranges, family, into = new net.BlockList()) => {
  for (const range of ranges) { const [address, bits] = range.split('/'); into.addSubnet(address, Number(bits), family); }
  return into;
};
const PRIVATE4 = block(SET_ASIDE, 'ipv4');
// Of IPv6 only what is given out for the internet at large, without what is set aside in there, and without the two
// ways of writing an IPv4 address inside it (6to4 and Teredo).
const PUBLIC6 = block(['2000::/3'], 'ipv6');
const SET_ASIDE6 = block(['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20'], 'ipv6');

/** The server's own addresses, and what is next to them, which may be public ones. */
function neighbours() {
  const all = new net.BlockList();
  for (const { address, cidr, family } of Object.values(os.networkInterfaces()).flat()) {
    const [type, fewest] = family === 'IPv4' ? ['ipv4', 16] : ['ipv6', 48];
    const bits = Number(cidr?.split('/')[1]);
    // A tunnel may claim half the internet as its neighbourhood. Then only its own address counts.
    if (bits >= fewest) all.addSubnet(address.split('%')[0], bits, type);
    else all.addAddress(address.split('%')[0], type);
  }
  return all;
}

/** Whether an address, as a look-up gives it, is one that the relay never connects to. */
export function isInside(address) {
  const family = net.isIP(address);
  if (family === 4) return PRIVATE4.check(address) || neighbours().check(address);
  if (family !== 6 || address.includes('%')) return true;
  return !PUBLIC6.check(address, 'ipv6') || SET_ASIDE6.check(address, 'ipv6') || neighbours().check(address, 'ipv6');
}

/** A name, and not an address in numbers. To a resolver `127.1` and `0x7f000001` are addresses too. */
function isName(host) {
  const labels = host.replace(/\.$/, '').split('.');
  return host.length <= 254 && labels.every((label) => /^[a-z0-9_-]{1,63}$/.test(label)) && !/^(\d+|0x[0-9a-f]*)$/.test(labels.at(-1));
}

/**
 * The look-up that `net.connect` makes. It gives only addresses that have been looked at here, so the connection goes to
 * the very one, and a name that answers otherwise the next time gains nothing.
 */
const lookOutside = (resolve) => (name, options, done) => {
  resolve(name, { all: true }).then((found) => {
    if (!found.length) return done(Object.assign(new Error('no address'), { code: 'ENOTFOUND' }));
    if (found.some(({ address }) => isInside(address))) return done(Object.assign(new Error('inside'), { code: 'ERR_INSIDE' }));
    return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
  }, done);
};

// ---- The owner of the server

/** Whether this token is of the account that `OWNER` names. GitHub is asked each time, and nothing of it is kept. */
async function isOwner(token) {
  const owner = String(process.env.OWNER ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!owner || typeof token !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(token)) return false;
  const github = process.env.TEST_GITHUB?.replace(/\/+$/, '') || 'https://api.github.com'; // the first only for trying it out
  try {
    const response = await fetch(`${github}/user`, { headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'user-agent': 'harbour-os' }, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    return response.ok && String((await response.json()).login).toLowerCase() === owner;
  } catch {
    return false; // It couldn't be asked. The hosts in `RELAY` are for anybody.
  }
}

/** What stands in `{ token }`, if the page sent one. */
async function tokenOf(req) {
  let text = '';
  try {
    for await (const piece of req) {
      text += piece;
      if (text.length > 1000) return null;
    }
    return JSON.parse(text).token;
  } catch {
    return null;
  }
}

// ---- The words

// Made anew at each start, so the words from before aren't good any more.
const secret = randomBytes(32);
const sign = (text) => createHmac('sha256', secret).update(text).digest('base64url');
/** @param {boolean} every whether it is good for every host. That stands in what is signed. */
function newWord(every) {
  const ends = Date.now() + DAY;
  const text = `${ends.toString(36)}.${randomBytes(12).toString('base64url')}${every ? '.every' : ''}`;
  return { word: `${text}.${sign(text)}`, ends, owner: every };
}
/** @returns {null | { every: boolean }} what a good word is good for */
function readWord(word) {
  const cut = String(word ?? '').lastIndexOf('.');
  if (cut < 0) return null;
  const [given, right] = [Buffer.from(word.slice(cut + 1)), Buffer.from(sign(word.slice(0, cut)))];
  if (given.length !== right.length || !timingSafeEqual(given, right) || !(parseInt(word, 36) > Date.now())) return null;
  return { every: word.slice(0, cut).split('.')[2] === 'every' };
}

/** Whether a page of ours asks. A browser says where a page is from, and a page can't change that. */
function isOurs(req) {
  const { origin, host, 'sec-fetch-site': site } = req.headers;
  if (site !== undefined && site !== 'same-origin') return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

/** The visitor's address. Only behind Railway is `X-Real-IP` written by something we believe. Anywhere else anybody can. */
const visitor = (req) => String((process.env.RAILWAY_ENVIRONMENT_NAME && req.headers['x-real-ip']) || req.socket.remoteAddress);

/** @returns {boolean} whether it was for the relay */
export function answerRelay(req, res, send) {
  const path = req.url.split('?')[0];
  if (path !== PLACE && path !== `${PLACE}word`) return false;
  const json = (status, what, more) => send(req, res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...more }, JSON.stringify(what));
  if (path === PLACE) {
    if (req.method !== 'GET' && req.method !== 'HEAD') json(405, { error: 'Only GET' }, { Allow: 'GET, HEAD' });
    else json(200, { hosts: hosts() });
  } else if (req.method !== 'POST') json(405, { error: 'Only POST' }, { Allow: 'POST' });
  else if (!isOurs(req)) json(403, { error: 'Only for our own page' });
  else if (!hosts().length) json(404, { error: 'The relay is off' });
  else tokenOf(req).then(isOwner).then((every) => json(200, newWord(every))).catch((error) => console.error('Relay:', error.message));
  return true;
}

/** Lets the server take connections. `resolve` is only there for the tests. */
export function openRelay(server, limits = LIMITS, resolve = lookup) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MUCH, perMessageDeflate: false });
  const open = new Map(); // address: how many
  let all = 0;
  const counted = new Map(); // a host in `RELAY`, or all others together: how many since the last line

  // starting.md: every answer has these headers, and these are answers too.
  const EVERY = ['Cross-Origin-Opener-Policy: same-origin', 'Cross-Origin-Embedder-Policy: credentialless'];
  sockets.on('headers', (headers) => headers.push(...EVERY));

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    let url;
    try { url = new URL(req.url, 'http://here'); } catch { return socket.destroy(); }
    if (url.pathname !== PLACE || !hosts().length) return socket.end(['HTTP/1.1 404 Not Found', ...EVERY, 'Connection: close', 'Content-Length: 0', '', ''].join('\r\n'));
    sockets.handleUpgrade(req, socket, head, (client) => copy(client, url.searchParams, visitor(req)));
  });

  function copy(client, asked, address) {
    client.on('error', () => {});
    const no = (code, why) => client.close(code, why);
    const to = String(asked.get('to') ?? '').toLowerCase();
    const good = readWord(asked.get('word'));
    if (!good) return no(NO.word, 'the word isn’t good any more');
    if (!isName(to)) return no(NO.host, 'that isn’t the name of a host');
    const listed = hosts().includes(to);
    if (!listed && !good.every) return no(NO.host, 'it doesn’t go to that host');
    const mine = open.get(address) ?? 0;
    if (mine >= limits.each || all >= limits.all) return no(NO.many, 'there are too many connections at once');
    open.set(address, mine + 1);
    all += 1;
    // The server's own hosts are those in `RELAY` and those of the apps.
    const under = hosts().includes(to) ? to : 'other hosts';
    counted.set(under, (counted.get(under) ?? 0) + 1);

    const place = placeOf(to);
    // What `TEST_RELAY` puts there is here on purpose. Every other name is looked at.
    const host = net.connect({ ...place, ...(place.host === to && { lookup: lookOutside(resolve) }) });
    let idle;
    const moved = () => { clearTimeout(idle); idle = setTimeout(end, limits.idle, NO.late, 'nothing has moved for 5 minutes'); };
    const longest = setTimeout(end, limits.longest, NO.late, 'it was open for an hour');
    const connecting = setTimeout(end, limits.connect, NO.unreachable, 'the host doesn’t answer');
    let over = false;
    function end(code, why) {
      if (over) return;
      over = true;
      for (const timer of [idle, longest, connecting]) clearTimeout(timer);
      host.destroy();
      if (client.readyState === client.OPEN) no(code ?? 1000, why);
      const left = open.get(address) - 1;
      if (left) open.set(address, left); else open.delete(address);
      all -= 1;
    }
    moved();

    // Some runtimes hand on what has arrived out of order. So each piece begins with its number, and one with only a
    // number says that this was all.
    let number = 0;
    const counts = asked.get('count') === '1';
    let sent = 0, dealt = 0, passed = 0;
    const full = () => client.bufferedAmount > MUCH || (counts && sent - dealt > MUCH);
    const goOn = () => { if (host.isPaused() && !full()) host.resume(); };
    const say = (bytes, done) => {
      const head = Buffer.alloc(4);
      head.writeUInt32BE(number++);
      client.send(bytes ? Buffer.concat([head, bytes]) : head, done);
    };
    host.setNoDelay(true);
    host.on('connect', () => clearTimeout(connecting));
    host.on('data', (bytes) => {
      moved();
      sent += bytes.length;
      say(bytes, goOn);
      if (full()) host.pause();
    });
    host.on('end', () => { if (!over) say(); }); // after it, the page hangs up
    host.on('error', (error) => {
      if (error.code === 'ERR_INSIDE') return end(NO.host, 'that name leads into our own network');
      return end(NO.unreachable, number ? 'the host has hung up' : 'the host can’t be reached');
    });
    client.on('message', (bytes, isBinary) => {
      moved();
      if (!isBinary) { dealt = Math.max(dealt, Number(bytes) || 0); return goOn(); }
      if (!host.writable) return undefined;
      host.write(bytes, () => { passed += bytes.length; if (counts && client.readyState === client.OPEN) client.send(String(passed)); });
      // Whoever counts never sends that much more. While it is paused, nobody hears that the page has hung up.
      if (host.writableLength > 2 * MUCH) { client.pause(); host.once('drain', () => client.resume()); }
      return undefined;
    });
    client.on('close', () => end());
  }

  const hourly = setInterval(() => {
    if (counted.size) console.log(`Relay: ${[...counted].map(([host, count]) => `${count} to ${host}`).join(', ')}`);
    counted.clear();
  }, limits.hour);
  hourly.unref();
  server.on('close', () => { clearInterval(hourly); for (const client of sockets.clients) client.terminate(); });
}
