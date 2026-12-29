// The server for this part's tests: the files that are given to it, for a tab that is cross-origin isolated, as Harbour OS is.
import http from 'node:http';

/** `answer(pathname, request, { send })` says whether it had something. Gives `{ url, close }`. */
export async function serveOver(answer) {
  const server = http.createServer((request, response) => {
    const send = (body, type) => {
      response.writeHead(200, { 'content-type': type, 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless', 'cache-control': 'no-store' });
      response.end(body);
    };
    if (!answer(new URL(request.url, 'http://localhost').pathname, request, { send })) { response.writeHead(404); response.end(); }
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return { url: `http://127.0.0.1:${server.address().port}/`, close() { server.close(); server.closeAllConnections(); } };
}
