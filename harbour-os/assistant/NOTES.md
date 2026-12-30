Start: npm test
Packs: node, storage

# Assistant

`npm test` runs the Node tests (under 2 s). `npm run test:browser` runs `test/assistant.browser.js` (about 20 s): the
window and the Settings part on a stand-in desktop (`test/standin/`), with a pretend service and a pretend `web-llm.js`.

`ask.js` is `ask(which)`, for **Try it** in Settings. Each screen part has one hidden line (`heard` in `dom.js`) that
says for screen readers what a press changed.

## Needs another part

- `/small-ai/web-llm.js` comes from Starting's server (`parts.md`, "For the build"): `lib/index.js` of
  `@mlc-ai/web-llm`, in the version in `needs.json`. Not tried with the real server.
- It relies on: `controls.actions`/`do` (with `signal`), `records.all/get/on/value/setValue`,
  `permissions.secrets` and `permissions.hide`, `desktop.screen/title`, Controls calling `from.onStop`, and Controls refusing `use` and `press` on
  `data-person`.

## What I decided

- **Stop it** ends whatever is being answered then, also if the label is left from the request before.
- Closing the chat's window stops the request (there would be no Stop button). Minimising doesn't.
- The AI may not close or minimise the chat's window, or press keys in it.
- It waits for questions that appear during a request, or that hold up a program the action concerns, not for older
  unrelated ones. After the answer, `install` and `wait` are asked again; other answers get a `note`.
- The instructions, with the list of apps, stay the same until the chat is cleared, so that the talk can be reused.
- Changing between the small AI and another starts a new memory. The chat stays on screen and says so.
- A stopped action's line says "stopped before it answered", not "Couldn't": it may still happen.
- Pictures in answers are shown as links, so that nothing is fetched from an address an AI chose.
- OpenRouter's suggested model is the newest Claude Opus, as for Anthropic.
- `check` sends an empty request to where the talk goes (costs nothing), except at api.anthropic.com and OpenRouter,
  whose key check needs the key. More in `decided.jsonl`.

## The small AI (29 Dec 2026, built again)

`small/`: `steps.js` cuts the sentence, `read.js` reads the AI's line, `plan.js` says what is done for it, `copied.js`
knows the examples, `nonsense.js` watches the scripts, `result.js` what came back, `index.js` walks the steps.
`wikipedia.js` is `lookUp`. `decided.jsonl` has what was decided.

- "Stop" drops the steps that are waiting, and they are not remembered.
- `npm test` (79, Node 25) and `npm run test:browser` pass (Playwright 1.63.0 from npm's cache, its own Chromium). The
  inputs of every small AI action pass the real Controls' check.
- **Not tried:** a real model, so not how well the words work or what the code makes of real answers; a chip that talks
  nonsense; the real Wikipedia; a real phone; `curl` and the other commands in Harbour's `bash`.

- `ready()` gives `service` as `signed_out`, `ready` or `in_use` and `small` as `cannot`, `missing`, `ready` or `in_use`
  (the words of `ais.json`); `why` is about the small one. It never loads the library. **Settings has to read it so.**
- The window's form has **All AIs on this computer**, which opens Settings at `ais`.
- **Change AI** is disabled while a request runs, because the form would take Stop away.
- Removing the small AI stops only a request that the small AI is answering.

- **Try it** (`ask`): no actions, one request, a minute at most; refused while that AI is at work; never downloads.
- `panel`'s buttons are named for a screen reader where their words could be another part's in Settings.

## Wrong or impossible in the pages

- "Everything it keeps in the browser has a name that starts with `harbour-os-3`": the library names its caches
  `webllm/…` and offers no way to change that. Erase everything has to call `removeSmall()`.
- Pressed handles from a `look` of the whole desktop give no window name ("Pressed Allow", not "… in Settings"),
  because the answer doesn't say which window a thing is in.

- `words.js` has words of its own for `arrange` with `tidy` or `half`, and for `view` with `all`.

## Tried, and not tried

- 28 Dec 2026: the whole Assistant in Node with a tiny pretend DOM, the stand-in desktop and a pretend service: form,
  key, chat, actions, Stop, `ready()`, Clear. The browser test was run later, see below.

- An account that refuses web pages is known by the words "CORS requests are not allowed" in a 401 or 403. Tried with a pretend answer only.

- `panel` draws no heading: Settings has it, as parts.md says. It once drew its own, and the words stood there twice.
- Real, from a page: Anthropic and OpenRouter with made-up keys (refused, said plainly), OpenRouter's model list, and
  the real `web-llm` (then 0.2.89) downloading part of Qwen3 1.7B, Cancel, and removing it (software graphics adapter).
- **Not tried:** a real key, so no real model has used the desktop. No real answer from the small AI, no real graphics
  card, no real phone. Not beside the other parts' real code.
- 28 Dec 2026, later: `npm test` (35) and `npm run test:browser` pass (Playwright 1.63.0, its own Chromium). **Stop it**
  also tried in Node with the real Controls. Not tried with the real Desktop's label.
- The small AI's progress bar starts again once, when the downloaded model is being loaded.

- 28 Dec 2026, after `parts.md` changed: `npm test` (36, also with `--no-experimental-webstorage`) and the browser test
  pass. In a browser with a pretend service also tried: Another one, OpenRouter, Remove key, and a small AI that can't
  start or gives up. `act` with the finished Controls (`parts/controls`). Every line of the pages is in `lines.json`.
- Not tried: Node 22 (only 25 was here), a screen reader, `ask` with a real service or the real library.

- 28 Dec 2026, after six things that weren't as the pages say and the new line about `write_file`: `npm test` (76,
  Node 25) passes, with `test/pages.test.js` for those cases, and a walk in Node from `check` to Clear. The new lines
  of `parts.md` change nothing here. **The browser test was not run this time** (no Playwright within reach), so the
  window and Settings weren't seen since these changes. What `lines.json` could not show is under `open`.
- A small AI's line now starts with a `text` event that also has `begins: true`, so the window doesn't run a failure
  on into the AI's words.

## Noticed, for another part

- Controls takes a number for `app`, `window`, `program` or `question`, though its schema says text. The Assistant goes
  by the schema and refuses it. Controls' schemas could say both.

- `ready()` has no `on`. The chat's value changes when a request starts and ends; a new key or a finished download
  tells nobody.

- The Controls give only the last 200 lines that `run` printed, so a long page that is fetched loses its beginning. For
  `fetch` they would have to give the whole of it.
