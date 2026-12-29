# The small AI

The part of the [Assistant](../assistant.md) that works with [an AI inside the browser](../../../packs/browser-ai.md). To the Assistant's window it looks the same as [the talk](talk.md), so the window doesn't need to know which one it has. It knows nothing about the desktop, and gets the AI handed to it, so it can be tried in plain Node with a pretend one.

It is a folder of ES modules, `small/`, with `index.js`, without packages, that uses only what a browser and Node both have.

## What it gives

All of this is firm.

`createSmall({ engine, act, apps, steps, saved })` gives what `createTalk` gives: `send`, `stop`, `on`, `lines` and `save`, with the same events, the same endings and the same meaning. `steps` is 8 if not given. There is no `waiting` event, it never ends as `declined`, and the cost is 0. What `save()` gives is its own record, and a talk can't go on with it.

- `engine.chat.completions.create({ messages, stream: true, temperature: 0, max_tokens, extra_body })` gives a promise of an async iterable of pieces in OpenAI's format. The last piece may have `usage`.
- `engine.interruptGenerate()` stops it, if the engine has that.

## What it is told

It has room for 4,000 tokens, so everything is short. The instructions are these, word for word, because this is what was measured, and one changed example made it worse:

```
You control a small desktop computer for a person. Answer with one JSON object and nothing else: {"do": NAME, "input": {...}}.
The home folder is /home/me.
Actions:
- open: input {"app": "terminal" | "hello" | "sheep"} opens an app. "sheep" is a game. There are no other apps.
- open: input {"screen": "files" | "store" | "settings" | "activity"} opens a screen. "files" shows the files, "store" has more apps to install, "activity" shows what happened.
- run: input {"command": TEXT} runs a command line in bash. Use it for everything about files and folders: ls, mkdir, mv, cp, rm, du, git, node, npm, curl, date.
- install: input {"source": "npm:NAME"} installs an app.
- write_file: input {"path": PATH, "text": TEXT} makes a new file with this text.
- read_file: input {"path": PATH} shows what a file says. A PATH is /home/me/ and then the name of the file.
- change: input {"look": "light" | "dark" | "system"} changes the colours.
- close: input {"finished": true} tidies up: it closes the terminals that have ended.
- say: input {"text": TEXT} answers the person when there is nothing to do.
After an action you get its answer. Then do the next action, or use say when the person has what they asked for. Never say that something worked when its answer has "ok": false.
```

The apps in the first line about `open` are the ones that are installed: `apps` is a function that gives a promise of their ids, and it is asked at every `send`. No more than 20 are named, the first ones it gives. The sentence about the game is there when `sheep` is.

After the instructions come the last few messages: what the person said, what it did, and `Answer: ` with the answer as JSON. The oldest go first when all of it is longer than 9,000 characters. The request it is working on always stays whole, and an answer is cut to 1,500 characters, with its beginning and its end kept.

## How it behaves

- **It is forgiving about form.** All of these are understood: `{"do": "say", "text": "Hi"}`, `{"say": {"text": "Hi"}}`, `{"say": "Hi"}`, a brace too many, a fence around it, words before or after it, thoughts between `<think>` tags. Two objects in one answer are two actions, done one after the other. Text without any JSON is taken as something said, and shown when it is whole.
- **It is strict about what is done.** Only the actions above, with an input that fits. Anything else isn't done, and the AI gets `{ ok: false, code: "bad_input", message }`, where the message says which actions there are.
- **It never writes over a file.** A small AI that was asked to rename a file wanted to write the new name into the old one. So before `write_file` is done, `act('read_file', { path })` finds out whether the file exists, and only when the answer is `not_found` is it written.
- Otherwise nothing is done, and the AI gets `{ ok: false, code: "failed", message }`, which says that the file is there already, or that it couldn't be looked at and why, and that nothing was changed. This look isn't shown and doesn't count.
- Spaces around a source, a path or a name, and after `npm:`, are taken away.
- `run` is done with `seconds: 20` added, so that the answer has what the command printed.
- What the person sees being written is the text of `say` and never JSON. A `text` event comes as soon as there is something of it to show.
- When it asks for the same action with the same input a second time, right after it failed, that isn't done again. The talk ends as `answered`, and the last line says what went wrong, in the words of the answer's `message`.
- **The person can always see what really happened.** When the last action of a request failed, a line with the `message` of its answer is added at the end, whatever the AI says about it.
- After the 8th action it stops without asking the AI again, and `why` says that this AI is made for one or two steps at a time.
- `stop()` works as in the talk, also with an engine that can't be interrupted: its late pieces are thrown away.
