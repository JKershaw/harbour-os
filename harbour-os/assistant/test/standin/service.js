// A pretend AI service: a `fetch` that answers from a script, in either format, as server-sent events.

const sse = (events) => events.map((e) => e === '[DONE]' ? 'data: [DONE]\n\n' : `${e.type ? `event: ${e.type}\n` : ''}data: ${JSON.stringify(e)}\n\n`).join('');

/** A body that arrives in small pieces, cut in the middle of lines and letters. */
export function body(text, size = 7) {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new ReadableStream({
    pull(c) {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.slice(at, at += size));
    },
  });
}

export function anthropicAnswer({ text = '', calls = [], stop, thinking }) {
  const events = [{ type: 'message_start', message: { usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 1 } } }];
  let index = 0;
  const block = (start, deltas) => {
    events.push({ type: 'content_block_start', index, content_block: start });
    for (const delta of deltas) events.push({ type: 'content_block_delta', index, delta });
    events.push({ type: 'content_block_stop', index: index++ });
  };
  if (thinking) block({ type: 'thinking', thinking: '', signature: '' }, [{ type: 'thinking_delta', thinking }, { type: 'signature_delta', signature: 'sig' }]);
  if (text) block({ type: 'text', text: '' }, text.match(/.{1,5}/gs).map((t) => ({ type: 'text_delta', text: t })));
  for (const c of calls) {
    const json = typeof c.input === 'string' ? c.input : JSON.stringify(c.input);
    block({ type: 'tool_use', id: c.id, name: c.name, input: {} }, (json.match(/.{1,4}/gs) ?? []).map((p) => ({ type: 'input_json_delta', partial_json: p })));
  }
  events.push({ type: 'ping' }, { type: 'message_delta', delta: { stop_reason: stop ?? (calls.length ? 'tool_use' : 'end_turn') }, usage: { output_tokens: 20 } }, { type: 'message_stop' });
  return sse(events);
}

export function openaiAnswer({ text = '', calls = [], finish, cost }) {
  const chunk = (delta, extra = {}) => ({ choices: [{ index: 0, delta, ...extra }] });
  const events = [];
  for (const t of text.match(/.{1,5}/gs) ?? []) events.push(chunk({ content: t }));
  calls.forEach((c, index) => {
    const json = typeof c.input === 'string' ? c.input : JSON.stringify(c.input);
    events.push(chunk({ tool_calls: [{ index, id: c.id, type: 'function', function: { name: c.name, arguments: json.slice(0, 3) } }] }));
    events.push(chunk({ tool_calls: [{ index, function: { arguments: json.slice(3) } }] }));
  });
  events.push(chunk({}, { finish_reason: finish ?? (calls.length ? 'tool_calls' : 'stop') }));
  events.push({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20, ...(cost == null ? {} : { cost }) } }, '[DONE]');
  return `: a comment\n\n${sse(events)}`;
}

/**
 * `answers` is a list, used in order. Each is a description of an answer, `{ status, error, headers }`,
 * `{ json }`, or a function of the request. `requests` has what was asked.
 */
export function pretend(answers, format = 'anthropic') {
  const requests = [];
  const fetch = async (url, init = {}) => {
    const request = { url, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined, redirect: init.redirect };
    requests.push(request);
    let a = answers.shift();
    if (typeof a === 'function') a = await a(request, init);
    if (a === undefined) throw new TypeError('no more answers');
    if (a instanceof Response) return a;
    if (a.status) return new Response(a.raw ?? JSON.stringify({ error: a.error ?? { message: 'no' } }), { status: a.status, headers: a.headers });
    if (a.json) return Response.json(a.json);
    const make = format === 'anthropic' ? anthropicAnswer : openaiAnswer;
    return new Response(body(typeof a === 'string' ? a : make(a)), { headers: { 'content-type': 'text/event-stream' } });
  };
  return { fetch, requests, answers };
}
