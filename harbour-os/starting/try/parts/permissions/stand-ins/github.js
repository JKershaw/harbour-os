// Stand-in: a pretend GitHub, for the tests of the server's `/auth/github/`.
import http from 'node:http';

export function pretendGithub() {
  const it = { asked: [], refuses: null, down: false };
  let n = 0;
  const renewable = new Set();
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const piece of req) body += piece;
    it.asked.push({ url: req.url, body });
    const url = new URL(req.url, 'http://github');
    if (url.pathname === '/login/oauth/authorize') {
      const to = new URL(url.searchParams.get('redirect_uri'));
      to.search = new URLSearchParams({ code: `code-${++n}`, state: url.searchParams.get('state') });
      return res.writeHead(302, { location: to.href }).end();
    }
    if (it.down) return res.writeHead(500).end();
    const scoped = /^\/applications\/([^/]+)\/token\/scoped$/.exec(url.pathname);
    if (scoped) {
      // Like GitHub's, it wants the app's own id and secret, and knows only its own tokens and projects.
      const basic = `Basic ${Buffer.from(`${scoped[1]}:pretend-secret`).toString('base64')}`;
      const { access_token: token, target, repositories } = JSON.parse(body);
      const answer = (status, what) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(what));
      it.scoped = JSON.parse(body);
      if (req.headers.authorization !== basic) return answer(401, { message: 'Bad credentials' });
      if (!token.startsWith('ghu_')) return answer(404, { message: 'Not Found' });
      if (target !== 'me' || repositories.join() !== 'bakery') return answer(422, { message: 'Validation Failed' });
      return answer(200, { token: `ghu_narrow_${++n}`, expires_at: new Date(Date.now() + 28_800_000).toISOString() });
    }
    const say = (what) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(what));
    const asked = new URLSearchParams(body);
    if (it.refuses) return say({ error: it.refuses });
    if (asked.get('grant_type') === 'refresh_token' && !renewable.delete(asked.get('refresh_token'))) return say({ error: 'bad_refresh_token' });
    const renew = `ghr_${++n}`;
    renewable.add(renew);
    return say({ access_token: `ghu_${++n}`, refresh_token: renew, expires_in: 28800 });
  });
  return {
    it,
    listen: () => new Promise((done) => server.listen(0, () => done(server.address().port))),
    close() { server.close(); server.closeAllConnections(); },
  };
}
