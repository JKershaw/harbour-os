# AI services

How a web page talks to an AI service with the person's own key, without a server and without a library. Checked on 23 December 2026 in the services' documentation. What needs no key was also tried from a web page's address. Nothing here has been tried with a real key yet.

Both send their answer as server-sent events when the request has `stream: true`. Lines that start with `:` are comments. A piece from the network can end in the middle of a line or of a letter.

## Anthropic's Messages

- `POST https://api.anthropic.com/v1/messages` with the headers `x-api-key`, `anthropic-version: 2026-10-21`, `content-type: application/json` and `anthropic-dangerous-direct-browser-access: true`.
- Some accounts refuse web pages all the same, whatever the headers. The answer is then 401, `authentication_error`, with a message that begins "CORS requests are not allowed for this Organization", though the key is right. Say that, and not that the key is wrong. No setting changes it, says [Anthropic's page](https://platform.claude.com/docs/en/manage-claude/authentication): such an account has to ask from a server.
- `GET /v1/models` with the same headers gives `{ data: [{ id, display_name, max_input_tokens }] }`. It costs nothing, so it is also the way to find out whether a key works. Fill in the newest one with `opus` in its `id`. The person can choose a cheaper one.
- The request has `model`, `max_tokens` (64000), `system`, `tools: [{ name, description, input_schema }]`, `messages`, and `cache_control: { type: "ephemeral" }` at the top. That last one makes everything that was sent before cost a small part of its price, which matters because each step sends the whole talk again. It only works while the instructions, the tools and their order stay exactly the same.
- Don't send `temperature`, `top_p`, `top_k`, a thinking budget or a forced `tool_choice`. The current models refuse them.
- The events are `message_start` (with `usage`), `content_block_start`, `content_block_delta`, `content_block_stop`, `message_delta` (with `stop_reason` and the final `usage`) and `message_stop`. A delta is `text_delta`, `input_json_delta` with a part of the JSON as text, `thinking_delta` or `signature_delta`. There are also `ping` and `error`, and kinds that don't exist yet. Ignore those.
- Keep every block of an answer, thinking and signatures included, and send it back unchanged and in the same order. The talk may only grow at its end. When something earlier was changed or left out, the current models answer 400. So shorten what a tool gives back before it is sent the first time, and never later.
- Run tools only when `stop_reason` is `tool_use`. There can be several. All results go back in one `user` message: `{ type: "tool_result", tool_use_id, content, is_error }`. After a Stop, the calls that didn't run still need a result that says so.
- Other values of `stop_reason` are `end_turn`, `max_tokens` (cut off), `refusal` (say that the service declined, and that asking differently may help), `pause_turn` (send the same talk again) and `model_context_window_exceeded` (it has become too long).
- `usage` has `input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens` and `output_tokens`. What was read is the first three together. There is no price in the answer.

## OpenAI's Chat Completions, as OpenRouter and others speak it

- `POST …/chat/completions` with `Authorization: Bearer KEY`. An AI on the person's own computer often needs no key, and then the header is left out.
- `GET …/models` gives `{ data: [{ id, name }] }`. OpenRouter's list needs no key, so it says nothing about the key. `GET https://openrouter.ai/api/v1/key` does. In OpenRouter's list, offer only models whose `supported_parameters` contain `tools`. There are over 400 of them, so the box needs a search. `pricing` has the price of one token in dollars, as text.
- `tools` is `[{ type: "function", function: { name, description, parameters } }]`. The instructions are the first message, with the role `system`.
- A chunk has `choices[0].delta` with `content` or `tool_calls: [{ index, id, function: { name, arguments } }]`. `id` and `name` come once, `arguments` in pieces that belong together by `index`. Some services send a whole call in one piece, or leave out `index`.
- Each result goes back as a message of its own: `{ role: "tool", tool_call_id, content }`.
- `finish_reason` is `stop`, `tool_calls`, `length`, `content_filter` or `error`. Some services say `stop` although there are tool calls. Run them anyway if their arguments are complete.
- Ask with `stream_options: { include_usage: true }`, or some services say nothing about usage. The last chunk before `[DONE]` may then have `usage`, with `prompt_tokens`, `completion_tokens` and, from OpenRouter, `cost` in dollars. It can repeat the `finish_reason`.
- An error in the middle comes as a chunk with `error`, although the status was 200.
- OpenRouter may send `reasoning_details`, a list, in the chunks. Keep it whole and send it back with that answer.
- For most models OpenRouter makes what was sent before cheaper by itself. For Claude it has to be asked for, with `cache_control: { type: "ephemeral" }` at the top of the request, as above.

## When it refuses

| Status | What the person is told |
| --- | --- |
| 401, 403 | The key doesn't work, or may not use this model |
| 402 | There is no money left with the service |
| 404 | The service doesn't have this model |
| 413, or 400 that says so | The talk has become too long |
| 429, 500, 502, 503, 504, 529 | It is busy or has a problem of its own. Wait as long as `retry-after` says, or 2, 5 and 15 seconds, and try again |
| nothing, a failed `fetch` | It can't be reached: no internet, a wrong address, or a service that doesn't accept requests from web pages. For an AI on one's own computer it is usually the last |

- Anthropic's error is `{ type: "error", error: { type, message } }`, the other one's `{ error: { code, message } }`. Show their message below ours, because it often says exactly what is wrong. Never show the request, because it has the key in it.
- Both services let a web page read `retry-after`.
- Try again only if nothing of the answer has arrived yet. Otherwise a tool could run twice.
