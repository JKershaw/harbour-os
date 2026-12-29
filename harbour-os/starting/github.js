// Built from canon/packs/github-sign-in.md, canon/harbour-os/settings.md ("GitHub") and canon/parts.md ("For the build"):
// what the server answers at `/auth/github/`. GitHub gives a token only for the app's secret, and that must not reach a
// browser. Nothing is kept here: the tokens go to the page that GitHub sends the browser back to, and the word that says
// who started is signed, so that it holds after a restart too.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const PLACE = '/auth/github/';
/** What the app is called at GitHub, in its addresses there. */
const SLUG = 'harbour-os';
/** The channel, and the place in `sessionStorage`, where Permissions waits for the answer. */
const NAME = 'harbour-os-3-github';
const COOKIE = 'harbour-os-3-github';
const MINUTES = 10;

// On a real server the app's secret and the owner's token would go to whatever it names. `server.js` takes this file in
// at the start, so it doesn't start with it.
if (process.env.TEST_GITHUB && process.env.NODE_ENV === 'production') throw new Error('TEST_GITHUB is only for trying it out, and NODE_ENV is production. Take it away.');

/** Only for trying it out, with a pretend GitHub. */
const github = () => (process.env.TEST_GITHUB || 'https://github.com').replace(/\/+$/, '');
/** Why signing in isn't ready although it was set up, for whoever runs the server. Null if nothing is wrong. */
export const wrongSetup = () => (/^\d+$/.test(process.env.GITHUB_APP_CLIENT_ID?.trim() ?? '')
  ? 'Signing in with GitHub isn’t ready: GITHUB_APP_CLIENT_ID is the App ID, which is only digits. The Client ID stands next to it in the app’s settings at GitHub, and begins with Iv.' : null);
const app = () => {
  if (wrongSetup()) return null;
  const { GITHUB_APP_CLIENT_ID: id, GITHUB_APP_CLIENT_SECRET: secret } = process.env;
  return id && secret ? { id, secret } : null;
};

/** The words that came back already. Each is good once. */
const used = new Map();

const sign = (text, secret) => createHmac('sha256', secret).update(text).digest('base64url');
const same = (a, b) => { const [x, y] = [Buffer.from(a), Buffer.from(b)]; return x.length === y.length && timingSafeEqual(x, y); };

function newState(secret) {
  const word = `${randomBytes(24).toString('base64url')}.${(Date.now() + MINUTES * 60_000).toString(36)}`;
  return `${word}.${sign(word, secret)}`;
}
function goodState(state, cookie, secret) {
  if (!state || !cookie || !same(state, cookie)) return false;
  const cut = state.lastIndexOf('.');
  const word = state.slice(0, cut);
  const until = parseInt(word.split('.')[1], 36);
  if (!same(state.slice(cut + 1), sign(word, secret)) || !(until > Date.now()) || used.has(state)) return false;
  for (const [old, end] of used) if (end < Date.now()) used.delete(old);
  used.set(state, until);
  return true;
}

/** Our own address, as the browser sees it. Anywhere but here it has to be HTTPS. */
function origin(req, local) {
  const told = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  return `${told || (local ? 'http' : 'https')}://${req.headers.host}`;
}

const cookieOf = (req) => new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`).exec(req.headers.cookie ?? '')?.[1];
const setCookie = (value, seconds) => `${COOKIE}=${value}; Path=${PLACE}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

/**
 * Asks GitHub for a token.
 * @returns {Promise<{ status: number, answer: { token: string, renew: string | null, ends: number | null } | { error: string } }>}
 *   `ends` in milliseconds, as `Date.now()` counts. 400 means that GitHub refused, 502 that it may work later
 */
async function ask(fields) {
  const { id, secret } = app();
  try {
    const response = await fetch(`${github()}/login/oauth/access_token`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: id, client_secret: secret, ...fields }),
      signal: AbortSignal.timeout(20_000),
    });
    const said = await response.json().catch(() => null);
    if (said?.access_token) {
      return { status: 200, answer: { token: said.access_token, renew: said.refresh_token ?? null, ends: said.expires_in ? Date.now() + Number(said.expires_in) * 1000 : null } };
    }
    if (said?.error) {
      // That would be our own mistake, and nobody loses their connection for it.
      const ours = ['incorrect_client_credentials', 'Not Found'].includes(said.error);
      if (ours) console.error(`GitHub doesn’t accept GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET. It says: ${said.error}`);
      return { status: ours ? 502 : 400, answer: { error: String(said.error) } };
    }
  } catch { /* It couldn't be reached. */ }
  return { status: 502, answer: { error: 'unreachable' } };
}

/** Where GitHub answers programs. The pretend one for trying it out answers both kinds at one address. */
const api = () => (process.env.TEST_GITHUB || 'https://api.github.com').replace(/\/+$/, '');

/**
 * Asks GitHub to make, out of a person's token, a key for one project.
 * @returns {Promise<{ status: number, answer: { token: string, ends: number | null } | { error: string } }>}
 *   400 means that GitHub refused, 502 that it may work later
 */
async function narrow({ token, project, send }) {
  const { id, secret } = app();
  const [owner, name] = project.split('/');
  try {
    const response = await fetch(`${api()}/applications/${encodeURIComponent(id)}/token/scoped`, {
      method: 'POST',
      headers: { accept: 'application/vnd.github+json', authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'content-type': 'application/json', 'user-agent': 'harbour-os' },
      body: JSON.stringify({ access_token: token, target: owner, repositories: [name], permissions: { contents: send ? 'write' : 'read' } }),
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
    const said = await response.json().catch(() => null);
    if (response.ok && said?.token) return { status: 200, answer: { token: said.token, ends: Date.parse(said.expires_at) || null } };
    if (response.status === 401) {
      console.error(`GitHub doesn’t accept GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET. It says: ${said?.message}`);
      return { status: 502, answer: { error: 'incorrect_client_credentials' } };
    }
    // Too many requests can also come as 403.
    const later = response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after');
    if (!later && [403, 404, 422].includes(response.status)) return { status: 400, answer: { error: String(said?.message ?? 'refused') } };
  } catch { /* It couldn't be reached. */ }
  return { status: 502, answer: { error: 'unreachable' } };
}

/** `OWNER/NAME`, as GitHub writes them. */
const isProject = (text) => typeof text === 'string' && /^[A-Za-z0-9-]{1,39}\/(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/.test(text);

/**
 * The page that hands the answer over and goes. A window of its own closes itself, and the page itself goes back.
 * If no project has been chosen yet, it goes on to where they are chosen, and comes here once more. `chose` says that it was there.
 */
const page = (answer, chose) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark">
<title>GitHub – Harbour OS</title><style>body{font:15px/1.5 system-ui,sans-serif;margin:20vh auto 0;max-width:22em;padding:0 20px;text-align:center}</style>
<p>Going back to Harbour OS.</p>
<script>
const name = ${JSON.stringify(NAME)};
const answer = ${JSON.stringify(answer).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '')};
history.replaceState(null, '', ${JSON.stringify(`${PLACE}callback`)});
const goBack = () => { sessionStorage.setItem(name, JSON.stringify(answer)); location.replace('/'); };
// Permissions leaves a note there when the browser blocked the small window and the page went to GitHub itself.
const itself = Boolean(sessionStorage.getItem(name));
// Handed over at once, so that whoever leaves before they have chosen is connected all the same.
if (itself) sessionStorage.setItem(name, JSON.stringify(answer)); else new BroadcastChannel(name).postMessage(answer);
const none = async () => {
  if (${Boolean(chose)} || !answer.token) return false;
  try {
    const said = await fetch('https://api.github.com/user/installations', { headers: { accept: 'application/vnd.github+json', authorization: 'Bearer ' + answer.token }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return said.ok && (await said.json()).total_count === 0;
  } catch { return false; }
};
none().then((yes) => {
  if (yes) return location.replace(${JSON.stringify(`${PLACE}start?choose=1`)});
  if (itself) return goBack();
  setTimeout(() => close(), 50);
  setTimeout(goBack, 800); // still here, so it wasn't a small window
});
</script></html>`;

async function body(req) {
  let text = '';
  for await (const piece of req) {
    text += piece;
    if (text.length > 10_000) return null;
  }
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * Answers a request at `/auth/github/`, or gives false if it is for something else.
 * @param {(req, res, status: number, headers: object, body?: string) => void} send adds the headers that every answer has
 * @param {boolean} local whether this is `localhost`
 */
export async function answerGithub(req, res, send, local) {
  const url = new URL(req.url, 'http://x');
  if (!`${url.pathname}/`.startsWith(PLACE)) return false;
  const what = url.pathname.slice(PLACE.length);
  const give = (status, headers, text) => send(req, res, status, { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...headers }, text);
  const json = (status, answer) => give(status, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify(answer));
  const only = (method) => give(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: method }, `Only ${method}`);
  const ours = app();
  const reads = req.method === 'GET' || req.method === 'HEAD';
  const back = `${origin(req, local)}${PLACE}callback`;

  if (!what) {
    if (reads) json(200, { ready: Boolean(ours), ...(wrongSetup() && { why: wrongSetup() }) });
    else only('GET');
  } else if (what === 'start') {
    if (!reads) only('GET');
    else if (!ours) give(503, { 'Content-Type': 'text/plain; charset=utf-8' }, `${wrongSetup() ?? 'This server has no app at GitHub.'} In Settings, a token can be pasted in instead.`);
    else {
      const state = newState(ours.secret);
      const to = url.searchParams.get('choose')
        ? `${github()}/apps/${SLUG}/installations/new?${new URLSearchParams({ state })}`
        : `${github()}/login/oauth/authorize?${new URLSearchParams({ client_id: ours.id, redirect_uri: back, state })}`;
      give(302, { Location: to, 'Set-Cookie': setCookie(state, MINUTES * 60) }, '');
    }
  } else if (what === 'callback') {
    if (!reads) return only('GET'), true;
    const given = (name) => url.searchParams.get(name);
    let answer;
    if (!ours) answer = { error: 'not_ready' };
    else if (!goodState(given('state'), cookieOf(req), ours.secret)) answer = { error: 'bad_state' };
    else if (given('error')) answer = { error: given('error') };
    else if (!given('code')) answer = { error: 'no_code' };
    else ({ answer } = await ask({ code: given('code'), redirect_uri: back }));
    give(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': setCookie('', 0) }, page(answer, given('installation_id') || given('setup_action')));
  } else if (what === 'renew') {
    if (req.method !== 'POST') return only('POST'), true;
    if (req.headers.origin !== origin(req, local)) return json(403, { error: 'wrong_origin' }), true;
    const renew = (await body(req))?.renew;
    if (!ours) json(503, { error: 'not_ready' });
    else if (typeof renew !== 'string' || !renew) json(400, { error: 'bad_input' });
    else {
      const { status, answer } = await ask({ grant_type: 'refresh_token', refresh_token: renew });
      json(status, answer);
    }
  } else if (what === 'narrow') {
    if (req.method !== 'POST') return only('POST'), true;
    if (req.headers.origin !== origin(req, local)) return json(403, { error: 'wrong_origin' }), true;
    const { token, project, send: sends } = (await body(req)) ?? {};
    if (!ours) json(503, { error: 'not_ready' });
    else if (typeof token !== 'string' || !token || !isProject(project) || typeof sends !== 'boolean') json(400, { error: 'bad_input' });
    else {
      const { status, answer } = await narrow({ token, project, send: sends });
      json(status, answer);
    }
  } else give(404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'There is nothing here');
  return true;
}
