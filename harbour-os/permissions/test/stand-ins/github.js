// A small pretend GitHub, for trying the sign-in without the real one. It answers as canon/packs/github-sign-in.md says.
// `node permissions/test/stand-ins/github.js PORT` starts it, and our server uses it with TEST_GITHUB=http://localhost:PORT.
// The page itself asks https://api.github.com, so a browser test sends those requests here, to `/api`.
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOURS_8 = 28_800;
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const repo = (name, description, days, more = {}) => ({ full_name: name, name: name.split('/')[1], description, html_url: `https://github.com/${name}`, private: false, default_branch: 'main', pushed_at: ago(days), ...more });

export function pretendGithub({ id = 'Iv1.pretend', secret = 'pretend-secret' } = {}) {
  /** What a test can look at and change. */
  const it = {
    login: 'ada', expires: HOURS_8, down: false, asked: [], codes: new Map(), tokens: new Set(), renews: new Set(), count: 0, installed: false,
    repos: [repo('JKershaw/canon', 'Software from a description in plain English', 1), repo('ada/secret-plans', 'Nobody else can see this', 0.1, { private: true }), repo('ada/old-site', null, 400)],
    /** What is in a project: path to text. */
    files: { 'ada/old-site': { 'package.json': '{"name":"old-site","scripts":{"start":"node server.js"}}' } },
    /** Ends everything that was given out, as when the person takes it back at GitHub. */
    end() { it.tokens.clear(); it.renews.clear(); },
  };
  const give = () => {
    it.count += 1;
    const [token, renew] = [`ghu_pretend${it.count}token${'x'.repeat(16)}`, `ghr_pretend${it.count}renew${'y'.repeat(16)}`];
    it.tokens.add(token);
    it.renews.add(renew);
    return { access_token: token, token_type: 'bearer', scope: '', ...(it.expires && { expires_in: it.expires, refresh_token: renew, refresh_token_expires_in: 15_897_600 }) };
  };

  function api(path, search, token) {
    if (!it.tokens.has(token)) return [401, { message: 'Bad credentials' }];
    const page = Number(search.get('page') ?? 1);
    const part = (list) => list.slice((page - 1) * 100, page * 100);
    if (path === '/user') return [200, { login: it.login }];
    if (path === '/user/installations') return [200, { total_count: Number(it.installed), installations: it.installed && page === 1 ? [{ id: 7, account: { login: it.login } }] : [] }];
    if (path === '/user/installations/7/repositories') return [200, { total_count: it.repos.length, repositories: part(it.repos) }];
    if (path === '/user/repos') return [200, part(it.repos)];
    const [, name, rest] = /^\/repos\/([^/]+\/[^/]+)(?:\/(.*))?$/.exec(path) ?? [];
    const one = it.repos.find((other) => other.full_name.toLowerCase() === name?.toLowerCase());
    if (!one) return [404, { message: 'Not Found' }];
    const files = it.files[one.full_name] ?? {};
    if (!rest) return [200, one];
    if (rest.startsWith('commits/')) return [200, { sha: 'a'.repeat(40) }];
    const file = rest.replace(/^contents\/?/, '');
    if (!file) return [200, Object.keys(files).map((path_) => ({ name: path_, type: 'file' }))];
    return file in files ? [200, { content: Buffer.from(files[file]).toString('base64') }] : [404, { message: 'Not Found' }];
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const { pathname, searchParams: q } = url;
    let body = '';
    for await (const piece of req) body += piece;
    it.asked.push({ method: req.method, path: pathname, search: Object.fromEntries(q), body });
    const json = (status, answer) => res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }).end(JSON.stringify(answer));
    if (it.down) return void res.writeHead(503).end('down');
    if (pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return void json(200, {});
      const [status, answer] = api(pathname.slice(4), q, (req.headers.authorization ?? '').replace(/^Bearer /, ''));
      return void json(status, answer);
    }
    // GitHub's pages can't be reached from another page's window object, like the real ones.
    const page = (text) => res.writeHead(200, { 'content-type': 'text/html', 'cross-origin-opener-policy': 'same-origin' }).end(`<!doctype html><title>Pretend GitHub</title><h1>Pretend GitHub</h1>${text}`);
    const back = (more) => `${it.back ?? 'http://localhost:3000/auth/github/callback'}?${new URLSearchParams({ ...more, state: q.get('state') ?? '' })}`;
    const code = () => { const word = `code${it.codes.size + 1}`; it.codes.set(word, true); return word; };
    if (pathname === '/apps/harbour-os/installations/new') {
      const list = it.repos.map((one) => `<li><label><input type="checkbox" checked> ${one.full_name}</label></li>`).join('');
      return void page(`<p>Install harbour-os. It may read and write the contents of:</p><ul>${list}</ul><a id="yes" href="${new URL('/pretend/install', url).pathname}?state=${encodeURIComponent(q.get('state') ?? '')}">Install and authorize</a> <a id="no" href="${back({ error: 'access_denied' })}">Cancel</a>`);
    }
    if (pathname === '/pretend/install') {
      it.installed = true;
      return void res.writeHead(302, { location: back({ code: code(), installation_id: '7', setup_action: 'install' }) }).end();
    }
    if (pathname === '/login/oauth/authorize') {
      if (q.get('client_id') !== id) return void res.writeHead(404).end('No such app');
      it.back = q.get('redirect_uri');
      return void res.writeHead(302, { location: back({ code: code() }) }).end();
    }
    if (pathname === '/login/oauth/access_token' && req.method === 'POST') {
      const given = req.headers['content-type']?.includes('json') ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body));
      if (it.refuses) return void json(it.refuses === 'Not Found' ? 404 : 200, { error: it.refuses });
      // The real one says what went wrong with a 200 too.
      if (given.client_id !== id || given.client_secret !== secret) return void json(200, { error: 'incorrect_client_credentials' });
      if (given.grant_type === 'refresh_token') return void (it.renews.delete(given.refresh_token) ? json(200, give()) : json(200, { error: 'bad_refresh_token' }));
      return void (it.codes.delete(given.code) ? json(200, give()) : json(200, { error: 'bad_verification_code' }));
    }
    res.writeHead(404).end('Not found');
  });
  return { it, server, listen: (port = 0) => new Promise((done) => { server.listen(port, () => done(server.address().port)); }), close: () => { server.closeAllConnections(); server.close(); } };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const one = pretendGithub();
  console.log(`A pretend GitHub is on http://localhost:${await one.listen(Number(process.argv[2]) || 4999)}`);
}
