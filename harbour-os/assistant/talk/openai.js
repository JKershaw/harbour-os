// Built from canon/packs/ai-services.md, "OpenAI's Chat Completions, as OpenRouter and others speak it".
import { ServiceError, refusal } from './errors.js';
import { plain } from './fit.js';

const isOpenRouter = (service) => /^https:\/\/openrouter\.ai\b/.test(service.address);

export const openai = {
  path: '/chat/completions',

  body(service, { instructions, tools, messages, noUsageOption }) {
    return {
      model: service.model,
      messages: [{ role: 'system', content: instructions }, ...messages],
      ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: plain(t.input) } })) } : {}),
      stream: true,
      ...(noUsageOption ? {} : { stream_options: { include_usage: true } }),
      ...(isOpenRouter(service) && /^anthropic\//.test(service.model) ? { cache_control: { type: 'ephemeral' } } : {}),
    };
  },

  turn({ results = [], texts = [] }) {
    return [
      ...results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.content })),
      ...texts.map((content) => ({ role: 'user', content })),
    ];
  },

  said: (content) => ({ role: 'assistant', content }),

  async read(service, stream, { onText, arrived }) {
    let text = '';
    const calls = [];
    const byIndex = new Map();
    const reasoning = [];
    let finish = null;
    let usage = null;
    let done = false;
    for await (const { data } of stream) {
      if (data.trim() === '[DONE]') { done = true; break; }
      let chunk;
      try { chunk = JSON.parse(data); } catch { continue; }
      if (chunk.error) throw refusal(service, 200, chunk.error);
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      finish = choice.finish_reason ?? finish;
      const delta = choice.delta ?? choice.message ?? {};
      if (typeof delta.content === 'string' && delta.content) { arrived(); text += delta.content; onText(delta.content); }
      for (const part of delta.reasoning_details ?? []) { arrived(); keep(reasoning, part); }
      for (const t of delta.tool_calls ?? []) {
        arrived();
        // Pieces belong together by `index`. Some services leave it out, or give every call the same one.
        let found = t.index != null ? byIndex.get(t.index)
          : t.id ? calls.find((c) => c.id === t.id) : calls.at(-1);
        if (!found || (t.id && found.id && t.id !== found.id)) {
          found = { id: '', name: '', args: '' };
          calls.push(found);
          if (t.index != null) byIndex.set(t.index, found);
        }
        if (t.id) found.id = t.id;
        if (t.function?.name && !found.name) found.name = t.function.name;
        const args = t.function?.arguments;
        if (typeof args === 'string') found.args += args;
        else if (args) found.args = JSON.stringify(args);
      }
    }
    if (!done && !finish) throw new ServiceError('The connection broke off before the answer was finished.');
    if (finish === 'error' && !text && !calls.length) throw new ServiceError('The service had an error while answering.');

    const parsed = calls.map((c, i) => {
      const id = c.id || `call_${i}_${Math.random().toString(36).slice(2, 8)}`;
      let input = {};
      let bad = null;
      if (c.args.trim()) {
        try { input = JSON.parse(c.args); } catch { bad = finish === 'length' ? 'The answer was cut off in the middle of the input.' : 'The input was not valid JSON.'; }
      }
      return { id, name: c.name, input, bad, run: finish !== 'content_filter', args: bad ? '{}' : c.args || '{}' };
    });
    const message = { role: 'assistant', content: text || null };
    if (parsed.length) message.tool_calls = parsed.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } }));
    if (reasoning.length) message.reasoning_details = reasoning;
    return {
      message: text || parsed.length ? message : null,
      calls: parsed,
      stop: finish === 'content_filter' ? 'refusal' : finish === 'length' ? 'length' : finish === 'error' ? 'error' : parsed.length ? 'tools' : 'end',
      usage: {
        read: usage?.prompt_tokens ?? 0,
        again: usage?.prompt_tokens_details?.cached_tokens ?? 0,
        written: usage?.completion_tokens ?? 0,
        cost: typeof usage?.cost === 'number' ? usage.cost : null,
      },
    };
  },
};

/** Puts a piece of `reasoning_details` with the ones before it, so that the list can be sent back whole. */
function keep(list, part) {
  const last = list.at(-1);
  if (!last || last.type !== part.type || (part.index ?? null) !== (last.index ?? null)) {
    list.push({ ...part });
    return;
  }
  for (const [k, v] of Object.entries(part)) {
    if (['text', 'summary', 'data'].includes(k) && typeof v === 'string') last[k] = (last[k] ?? '') + v;
    else if (v != null) last[k] = v;
  }
}
