// Built from canon/packs/ai-services.md, "Anthropic's Messages".
import { ServiceError, refusal } from './errors.js';
import { plain } from './fit.js';

export const anthropic = {
  path: '/messages',

  body(service, { instructions, tools, messages, maxTokens = 64000 }) {
    return {
      model: service.model,
      max_tokens: maxTokens,
      system: instructions,
      ...(tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: plain(t.input) })) } : {}),
      messages,
      cache_control: { type: 'ephemeral' },
      stream: true,
    };
  },

  /** The messages for the person's side of one turn: all results first, in one message. */
  turn({ results = [], texts = [] }) {
    const content = [
      ...results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, is_error: r.isError })),
      ...texts.map((text) => ({ type: 'text', text })),
    ];
    return content.length ? [{ role: 'user', content }] : [];
  },

  said: (text) => ({ role: 'assistant', content: [{ type: 'text', text }] }),

  /** Reads one streamed answer. `onText` gets the pieces of text, `arrived` is called once something is there. */
  async read(service, stream, { onText, arrived }) {
    const blocks = [];
    const json = [];
    const usage = {};
    let stop = null;
    let ended = false;
    let textBlocks = 0;
    for await (const { data } of stream) {
      let e;
      try { e = JSON.parse(data); } catch { continue; }
      if (e.type === 'message_start') Object.assign(usage, e.message?.usage);
      else if (e.type === 'content_block_start') {
        arrived();
        blocks[e.index] = structuredClone(e.content_block);
        if (e.content_block.type === 'text') {
          if (textBlocks++) onText('\n\n');
          if (e.content_block.text) onText(e.content_block.text);
        }
      } else if (e.type === 'content_block_delta') {
        const block = blocks[e.index];
        const d = e.delta;
        if (!block) continue;
        if (d.type === 'text_delta') { block.text += d.text; onText(d.text); }
        else if (d.type === 'input_json_delta') json[e.index] = (json[e.index] ?? '') + d.partial_json;
        else if (d.type === 'thinking_delta') block.thinking = (block.thinking ?? '') + d.thinking;
        else if (d.type === 'signature_delta') block.signature = (block.signature ?? '') + d.signature;
        else if (d.type === 'citations_delta') (block.citations ??= []).push(d.citation);
      } else if (e.type === 'message_delta') {
        stop = e.delta?.stop_reason ?? stop;
        for (const [k, v] of Object.entries(e.usage ?? {})) if (v != null) usage[k] = v;
      } else if (e.type === 'message_stop') { ended = true; break; }
      else if (e.type === 'error') throw refusal(service, 200, e.error);
    }
    if (!ended && !stop) throw new ServiceError('The connection broke off before the answer was finished.');

    const calls = [];
    blocks.forEach((block, i) => {
      if (block?.type !== 'tool_use') return;
      let bad = null;
      if (json[i] !== undefined && json[i].trim()) {
        try { block.input = JSON.parse(json[i]); } catch { block.input = {}; bad = 'The input was not valid JSON.'; }
      }
      // Tools run only when the service says it stopped for them.
      calls.push({ id: block.id, name: block.name, input: block.input, bad, run: stop === 'tool_use' });
    });
    const content = blocks.filter((b) => b && !(b.type === 'text' && !b.text));
    const read = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
    return {
      message: content.length && stop !== 'refusal' ? { role: 'assistant', content } : null,
      calls: stop === 'refusal' ? [] : calls,
      stop: { tool_use: 'tools', max_tokens: 'length', refusal: 'refusal', pause_turn: 'pause', model_context_window_exceeded: 'too_long' }[stop] ?? 'end',
      usage: { read, again: usage.cache_read_input_tokens ?? 0, written: usage.output_tokens ?? 0, cost: null },
    };
  },
};
