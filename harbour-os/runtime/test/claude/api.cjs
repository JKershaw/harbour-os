// A small stand-in for api.anthropic.com, for trying Claude Code with nobody signed in: POST /v1/messages, streamed or not, with
// calls of tools, and /v1/messages/count_tokens. It is no AI: what it says stands in talk.cjs. It looks at each request as the real
// one does: the key, the version, and that each call of a tool has its result. Web pages get an answer under the same condition.
//   node test/claude/api.cjs      PORT (0: a free one), KEY, LOG: a file that gets each request as a line of JSON
const http = require('http'), fs = require('fs'), { randomBytes } = require('crypto');
const talk = require('./talk.cjs');
const id = (kind) => `${kind}_01${randomBytes(16).toString('base64url').replace(/[-_]/g, 'x').slice(0, 22)}`, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tokens = (x) => Math.ceil(JSON.stringify(x ?? '').length / 4);
const list = (content) => typeof content === 'string' ? [{ type: 'text', text: content }] : content;

// What the real one refuses, with its words
function wrong(q) {
  if (typeof q.model !== 'string') return 'model: Field required'; if (!Array.isArray(q.messages) || !q.messages.length) return 'messages: Field required'; if (q.messages[0].role !== 'user') return 'messages: first message must use the "user" role';
  for (const [i, m] of q.messages.entries()) {
    const calls = m.role === 'assistant' ? list(m.content).filter((b) => b.type === 'tool_use').map((b) => b.id) : [], next = list(q.messages[i + 1]?.content ?? []).filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id);
    const left = calls.filter((x) => !next.includes(x)); if (left.length) return `messages.${i}: \`tool_use\` ids were found without \`tool_result\` blocks immediately after: ${left.join(', ')}. Each \`tool_use\` block must have a corresponding \`tool_result\` block in the next message.`;
    if (m.role === 'user') { const before = list(q.messages[i - 1]?.content ?? []).filter((b) => b.type === 'tool_use').map((b) => b.id), lost = list(m.content).filter((b) => b.type === 'tool_result' && !before.includes(b.tool_use_id)); if (lost.length) return `messages.${i}.content.0: unexpected \`tool_use_id\` found in \`tool_result\` blocks: ${lost[0].tool_use_id}. Each \`tool_result\` block must have a corresponding \`tool_use\` block in the previous message.`; }
  }
  return undefined;
}

exports.serve = ({ port = 0, key = 'sk-ant-api03-made-up', log } = {}) => {
  const seen = [], server = http.createServer(async (q, r) => {
    const path = q.url.split('?')[0], parts = []; for await (const b of q) parts.push(b); const body = Buffer.concat(parts).toString();
    const DIRECT = 'anthropic-dangerous-direct-browser-access', page = !!q.headers.origin, asked = String(q.headers['access-control-request-headers'] ?? '').toLowerCase();
    if (page && (asked.includes(DIRECT) || q.headers[DIRECT] === 'true')) { r.setHeader('Access-Control-Allow-Origin', '*'); if (asked) { r.setHeader('Access-Control-Allow-Headers', asked); r.setHeader('Access-Control-Allow-Methods', '*'); r.setHeader('Access-Control-Max-Age', '600'); } r.setHeader('Access-Control-Expose-Headers', '*'); }
    if (q.method === 'OPTIONS') { r.statusCode = 204; return r.end(); }
    const request = id('req'); r.setHeader('request-id', request);
    const fail = (status, type, message) => { r.statusCode = status; r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ type: 'error', error: { type, message }, request_id: request })); };
    let ask; try { ask = body && JSON.parse(body); } catch { return fail(400, 'invalid_request_error', 'The request body is not valid JSON'); }
    const entry = { at: Date.now(), method: q.method, url: q.url, headers: q.headers, ask, cut: false }; seen.push(entry); if (log) fs.appendFileSync(log, JSON.stringify(entry) + '\n');
    if (!/^\/v1\/messages(\/count_tokens)?$/.test(path)) return fail(404, 'not_found_error', 'Not found');
    if (q.method !== 'POST') return fail(405, 'invalid_request_error', 'Method Not Allowed');
    if (page && q.headers[DIRECT] !== 'true') return fail(401, 'authentication_error', `CORS requests must set '${DIRECT}' header`);
    if (q.headers['x-api-key'] !== key) return fail(401, 'authentication_error', q.headers['x-api-key'] ? 'invalid x-api-key' : 'x-api-key header is required');
    if (!q.headers['anthropic-version']) return fail(400, 'invalid_request_error', 'anthropic-version: header is required');
    const no = wrong(ask); if (no) { entry.no = no; return fail(400, 'invalid_request_error', no); }
    const input = tokens(ask.system) + tokens(ask.tools) + tokens(ask.messages); if (path.endsWith('count_tokens')) { r.setHeader('Content-Type', 'application/json'); return r.end(JSON.stringify({ input_tokens: input })); }
    if (!(ask.max_tokens > 0)) return fail(400, 'invalid_request_error', 'max_tokens: Field required');
    const { blocks, pace = 15 } = talk.answer(ask), message = { model: ask.model, id: id('msg'), type: 'message', role: 'assistant', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: input, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1, service_tier: 'standard' } };
    const content = blocks.map((b) => b.type === 'tool_use' ? { ...b, id: id('toolu') } : b.type === 'thinking' ? { ...b, signature: randomBytes(60).toString('base64') } : b), end = { stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, output = tokens(content);
    entry.said = content;
    if (!ask.stream) { r.setHeader('Content-Type', 'application/json'); return r.end(JSON.stringify({ ...message, ...end, content, usage: { ...message.usage, output_tokens: output } })); }
    r.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' }); let gone = false; r.on('close', () => { gone = true; entry.cut = !r.writableFinished; });
    const say = (o) => { if (!gone) r.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`); }, each = async (text, size, one) => { for (let at = 0; at < text.length && !gone; at += size) { one(text.slice(at, at + size)); await wait(pace); } };
    say({ type: 'message_start', message });
    for (const [index, b] of content.entries()) {
      const put = (delta) => say({ type: 'content_block_delta', index, delta });
      if (b.type === 'text') { say({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } }); if (!index) say({ type: 'ping' }); await each(b.text, 12, (text) => put({ type: 'text_delta', text })); }
      if (b.type === 'thinking') { say({ type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } }); await each(b.thinking, 12, (thinking) => put({ type: 'thinking_delta', thinking })); put({ type: 'signature_delta', signature: b.signature }); }
      if (b.type === 'tool_use') { say({ type: 'content_block_start', index, content_block: { ...b, input: {} } }); put({ type: 'input_json_delta', partial_json: '' }); await each(JSON.stringify(b.input), 24, (partial_json) => put({ type: 'input_json_delta', partial_json })); }
      say({ type: 'content_block_stop', index });
    }
    say({ type: 'message_delta', delta: end, usage: { output_tokens: output } }); say({ type: 'message_stop' }); r.end();
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ port: server.address().port, key, seen, close: () => { server.closeAllConnections(); server.close(); } })));
};
if (require.main === module) exports.serve({ port: +(process.env.PORT ?? 0), ...(process.env.KEY && { key: process.env.KEY }), log: process.env.LOG }).then((s) => console.log(`http://127.0.0.1:${s.port} with the key ${s.key}`));
