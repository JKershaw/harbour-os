Start: npm test
Packs: node, storage

# Assistant

`npm test` runs the Node tests (under 2 s). `npm run test:browser` runs `test/assistant.browser.js` (about 20 s): the
window and the Settings part on a stand-in desktop (`test/standin/`), with a pretend service and a pretend `web-llm.js`.

## Needs another part

- **Somebody has to serve `/small-ai/web-llm.js`.** My page says the desktop serves it, but `parts.md`, "For the build",
  doesn't list it. Copy `node_modules/@mlc-ai/web-llm/lib/index.js` there (the version is in `needs.json`; it is one
  self-contained module). Without it the small AI says it can't load its library. Everything else works. I didn't
  fall back to bundling the package: without code splitting that puts 7 MB into the desktop.
- It relies on: `controls.actions`/`do` (with `signal`), `records.all/get/on/value/setValue`,
  `permissions.secrets` and `permissions.hide`, `desktop.screen/title`, and Controls refusing `use` and `press` on
  `data-person`.

## What I decided

- Closing the chat's window stops the request (there would be no Stop button). Minimising doesn't.
- The AI may not close or minimise the chat's window, or press keys in it.
- It waits for questions that appear during a request, or that hold up a program the action concerns, not for older
  unrelated ones. After the answer, `install` and `wait` are asked again; other answers get a `note`.
- The instructions, with the list of apps, stay the same until the chat is cleared, so that the talk can be reused.
- Changing between the small AI and another starts a new memory. The chat stays on screen and says so.
- A stopped action's line says "stopped before it answered", not "Couldn't": it may still happen.
- Pictures in answers are shown as links, so that nothing is fetched from an address an AI chose.
- `install` for the small AI accepts `npm:`, `github:`, `file:` and the address of a `.tgz`; its instructions only mention `npm:`.
- Its 9,000 characters include the instructions. `read_file` errors other than `not_found` also stop a write, with
  the error as the message rather than "it is there already".
- It also sends `stream_options.include_usage`: the real library says nothing about usage without it.
- OpenRouter's suggested model is the newest Claude Opus, as for Anthropic.
- For "Another one" without a list of models, `check` sends an empty request to `/chat/completions` (costs nothing).

- `ready()` gives `service` as `signed_out`, `ready` or `in_use` and `small` as `cannot`, `missing`, `ready` or `in_use`
  (the words of `ais.json`); `why` is about the small one. It never loads the library. **Settings has to read it so.**
- The window's form has **All AIs on this computer**, which opens Settings at `ais`.
- **Change AI** is disabled while a request runs, because the form would take Stop away.
- Removing the small AI stops only a request that the small AI is answering.

## Wrong or impossible in the pages

- "Everything it keeps in the browser has a name that starts with `harbour-os-3`": the library names its caches
  `webllm/…` and offers no way to change that. Erase everything has to call `removeSmall()`.
- Pressed handles from a `look` of the whole desktop give no window name ("Pressed Allow", not "… in Settings"),
  because the answer doesn't say which window a thing is in.

- `words.js` has words of its own for `arrange` with `tidy` or `half`, and for `view` with `all`.

## Tried, and not tried

- 28 Dec 2026: the whole Assistant in Node with a tiny pretend DOM, the stand-in desktop and a pretend service: form,
  key, chat, actions, Stop, `ready()`, Clear. **The browser test was not run since**: Playwright wasn't there.

- An account that refuses web pages is known by the words "CORS requests are not allowed" in a 401 or 403. Tried with a pretend answer only.

- `panel` draws no heading: Settings has it, as parts.md says. It once drew its own, and the words stood there twice.
- Real, from a page: Anthropic and OpenRouter with made-up keys (refused, said plainly), OpenRouter's model list, and
  the real `web-llm` 0.2.89 downloading part of Qwen3 1.7B, Cancel, and removing it (software graphics adapter).
- **Not tried:** a real key, so no real model has used the desktop. No real answer from the small AI, no real graphics
  card, no real phone. Not beside the other parts' real code.
- The small AI's progress bar starts again once, when the downloaded model is being loaded.

## Noticed, for another part

- Controls' **Stop it** on the desktop's label only ends the action that runs. The Assistant's request goes on, with
  `not_allowed` for that action. Nothing in `parts.md` tells the Assistant that it was pressed.
- `ready()` has no `on`. The chat's value changes when a request starts and ends; a new key or a finished download
  tells nobody.
