# The talk

The part of the [Assistant](../assistant.md) that speaks with the AI service. It sends what the person says, runs the actions that the AI asks for, sends back what came of them, and goes on until the AI has finished. It knows nothing about the desktop or its windows, so it can be tried in plain Node.

It is a folder of ES modules, `talk/`, with `index.js`, that uses only what a browser and Node both have. How the services speak is in [AI services](../../../packs/ai-services.md).

## What it gives

All of this is firm.

`createTalk({ service, instructions, tools, act, steps, saved, fetch })` gives a talk.

| Input | What it is |
| --- | --- |
| `service` | `{ kind, address, key, model }`. `kind` is `anthropic` or `openai`. `address` is the part before `/messages`, `/chat/completions` and `/models`, such as `https://openrouter.ai/api/v1`. `key` can be missing |
| `instructions` | one text |
| `tools` | `[{ name, description, input }]`, where `input` is a JSON Schema |
| `act(name, input, { signal })` | does it, and gives a promise of the answer: a record with `ok` |
| `steps` | how many actions one request may take. 50 if not given |
| `saved` | what `save()` gave earlier, to go on with that talk |
| `fetch` | only for tests |

| The talk has | What it does |
| --- | --- |
| `send(text)` | Gives a promise of `{ ended, why }` when the AI has finished. `ended` is `answered`, `stopped`, `limit`, `declined` or `failed`, and `why` is a sentence for the person, if there is something to say. It never throws |
| `stop()` | Ends the request at once. The answer so far stays. Actions that have started are told by their `signal` |
| `on(fn)` | `fn` gets every event, in order. Gives a function that ends it |
| `lines()` | The whole talk, for the screen: `{ from: 'person', text }`, `{ from: 'ai', text }` and `{ from: 'action', id, name, input, answer }` |
| `save()` | A record that can be kept as JSON. The key isn't in it |

| Event | When |
| --- | --- |
| `{ type: 'text', text }` | A piece of the answer has arrived |
| `{ type: 'action', id, name, input }` | An action begins |
| `{ type: 'answer', id, answer }` | What came of it |
| `{ type: 'waiting', seconds, why }` | The service is busy, and it will try again |
| `{ type: 'usage', read, again, written, cost }` | After each answer of the service: tokens read, how many of them came cheaply from before, tokens written, and the cost in dollars or `null` |

`models(service)` gives a promise of `{ ok, models: [{ id, name }], suggested, why }`. `check(service)` gives `{ ok, why }` and costs nothing: it says whether the address answers and the key works, as far as that can be found out.

## How it behaves

- The talk only grows at its end. Nothing that was sent is changed later.
- Actions that the AI asks for together are done one after another, in its order.
- An answer longer than 20,000 characters is cut in the middle before the AI gets it, and says how much is missing. The screen gets all of it.
- An action the AI made up, or an input that isn't JSON or doesn't fit, isn't done. The AI gets `{ ok: false, code: "bad_input", message }` and can try again.
- When `steps` is reached, the AI is told so and asked to say in a few sentences how far it is. It gets no more actions until the person says something.
- When the talk has become too long for the model, it goes on in a new one that starts with a summary and what the person said last, word for word. A talk that is too long can't be sent to be summed up either, so what is summed up is a shortened copy, written out as text. `lines()` still has everything. The person is told in `why`.
- The same happens, without a summary if it is short, when a saved talk goes on with another service, model, instructions or tools, because then the old one can't be sent again as it was.
- After `stop()`, or a reload in the middle of an action, the next `send` works.
- If the person sends something while it is working, it is added after the actions that are running, and not lost.
- A key, wherever it would show up in an error message, is replaced by dots. A service that answers with a redirect isn't followed, so the key goes nowhere else.
