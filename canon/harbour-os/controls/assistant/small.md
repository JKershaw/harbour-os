# The small AI

The part of the [Assistant](../assistant.md) that works with [an AI inside the browser](../../../packs/browser-ai.md). To the Assistant's window it looks the same as [the talk](talk.md), so the window doesn't need to know which one it has. It knows nothing about the desktop, and gets the AI handed to it, so it can be tried in plain Node with a pretend one.

It is a folder of ES modules, `small/`, with `index.js`, without packages, that uses only what a browser and Node both have.

**The idea** comes from [Browser Agent](https://github.com/JKershaw/Browser-agent), which has measured it: a small AI can't hold a plan, but it can do one step. The person's own sentence is the plan, and code walks it. The AI chooses one action from a short list, code does it, and only when there is something to read does the AI say what it means.

## What it gives

All of this is firm.

`createSmall({ engine, act, lookUp, apps, steps, saved })` gives what `createTalk` gives: `send`, `stop`, `on`, `lines` and `save`, with the same events, the same endings and the same meaning. `steps` is 8 if not given. There is no `waiting` event, it never ends as `declined`, and the cost is 0. What `save()` gives is its own record, and a talk can't go on with it.

- `engine.chat.completions.create({ messages, stream: true, temperature: 0.6, top_p: 0.1, max_tokens, extra_body })` gives a promise of an async iterable of pieces in OpenAI's format. The last piece may have `usage`. Never a `temperature` of 0, [nor anywhere else in this browser](../../../packs/browser-ai.md), as in the question that tries whether an AI answers.
- `engine.interruptGenerate()` stops it, if the engine has that.
- `lookUp(words, { signal })` gives a promise of `{ ok, title, text, address }` or `{ ok: false, message }`. The Assistant's window makes it: it asks Wikipedia from the page itself, which Wikipedia allows, finds the article whose title fits the words best, and gives its introduction, in the language of the browser if there is one there and otherwise in English.

## One thing after another

- What the person wrote is taken apart into steps by code, before the AI sees it. It is cut where the sentence itself says that something comes next: ", then", "; then", ". Then", "and then", and an "and" or "and also" with a word right behind it that begins something new, such as open, make, create, copy, rename, delete, write, install, fetch, look up.
- It isn't cut where the second half only says what to do with the answer, as in "and tell me what it says", or behind an "if", "when", "unless" or "once", or when a piece would be shorter than eight letters. With more than three steps nothing is cut.
- Each step is a request of its own to the AI: the instructions, and that step as the last thing said. Of what came before it gets the last two requests with their answers, so that "and delete it again" can be understood.
- When a step fails, the ones after it aren't done, and the last line says which those were.

## Choosing

The AI gets these instructions, word for word, because this is what was measured. The names in the line about `open` and the sentence about the game follow what is installed, as below.

```
You are the assistant of a small desktop computer. The person asks, and you answer with ONE line: one of these actions, or a short plain answer in words.

open: NAME            opens one of: terminal, hello, sheep, notes, files, store, settings, activity
colours: dark         or light
folder: NAME          makes a new folder
copy: FILE | NEW      copies a file
rename: OLD | NEW     renames or moves a file
delete: FILE          throws a file away
write: FILE | TEXT    makes a new file with this text
read: FILE            shows what a file says
run: COMMAND          any other bash command: disk space, the date, the time, versions
install: NAME         puts a new program on this computer
look up: WORDS        looks something up on Wikipedia
fetch: ADDRESS        gets what is at an address that starts with http

"files" shows the person's files, "store" has more apps, "activity" shows what happened today, "sheep" is a game.

Examples:
open the store -> open: store
move a.txt into the folder old -> rename: a.txt | old/a.txt
good morning -> Good morning! What can I do for you?
how big is the folder music? -> run: du -sh music
create a file plan.txt that says call Ada -> write: plan.txt | call Ada
write down that Ada comes at six -> write: note.txt | Ada comes at six
make a second one of b.txt, called c.txt -> copy: b.txt | c.txt
I need a folder work -> folder: work
what is in plan.txt? -> read: plan.txt
which date is it? -> run: date
what does Wikipedia say about volcanoes? -> look up: volcano
who wrote Hamlet? -> William Shakespeare wrote Hamlet.
tell me a story -> Once a little boat left the harbour, and every evening its light came home.
get the program left-pad -> install: left-pad
what is at https://example.org/list.txt? -> fetch: https://example.org/list.txt
please switch to light -> colours: light
switch to dark -> colours: dark
what did I do on this computer? -> open: activity
```

- The apps are the ones that are installed: `apps` is a function that gives a promise of their ids, and it is asked at every `send`. No more than 20 are named, the first ones it gives. The sentence about the game is there when `sheep` is.
- What it answers is one line. If that begins with one of the names and a colon, it is that action, and anything else is said to the person as it is, whole, and the step is done.

| Its line | What is done |
| --- | --- |
| `open` | `open`, with `app` or `screen` by the name |
| `colours` | `change`, with `look` |
| `folder`, `copy`, `rename`, `delete` | `run`, with `mkdir -p`, `cp -r`, `mv` or the like, or `delete_file` for `delete`, so that it lands in the bin |
| `write`, `read` | `write_file`, `read_file` |
| `run` | `run` |
| `install` | `install`, with `npm:` in front if there is no source |
| `look up` | `lookUp`. It is shown in the chat as a line like any action: "Looked up Eiffel Tower on Wikipedia" |
| `fetch` | `run`, with `curl -sL` and that address. If a page comes back, its words are taken out of the HTML |

## Forgiving about form, strict about what is done

- A name of an app or a screen counts as `open`, also behind `run`. An address behind `read` or `open` is a `fetch`. `write` without a `|` writes that text into `note.txt`, or `note 2.txt` if there is one. Quotes, backticks and a full stop around a value go away, and so do thoughts between `<think>` tags and further lines. `->` is as good as `|`.
- **What it copies from an example isn't done.** If a value stands in one of the examples and none of its words in what the person wrote, the AI has copied it. For `look up` the person's own words are looked up then, without "look up", "what is" and the like, and for anything else it is asked once more without that example.
- Names of files are taken as in the home folder unless they begin with `/`, and code puts them into the command, quoted. So a name with a space or a quote in it is safe.
- **It never writes over a file.** Before `write`, `copy` and `rename` it finds out whether the new name exists, with `act('read_file', { path })` or `run`, and does it only if it doesn't. Otherwise nothing is done, and the person is told that the file is there already, or that it couldn't be looked at and why, and that nothing was changed. This look isn't shown and doesn't count.
- What it wants to `run` is done with `seconds: 20`, so that the answer has what the command printed.

## Saying what came of it

- **Code says it where there is nothing to read.** After `open`, `colours`, `folder`, `copy`, `rename`, `delete`, `write` and `install` the step ends with one plain sentence from code, made from the answer and not from the AI: "Opened Files.", "Copied sea.txt to ocean.txt.", "It is dark now."
- When an action fails, the person is told the `message` of its answer, and the AI isn't asked about it.
- After `read`, `run`, `look up` and `fetch` the AI is asked a second time, with these words, which were measured too:

```
You answer a person from what their computer has just shown. Use only what stands in it. One or two short sentences, in plain words.
```

- and then, as what the person says, with the step in place of `STEP` and what came back, cut to 3,000 characters with its beginning and its end kept, in place of `RESULT`:

```
What the computer shows:
RESULT

The person asked: STEP
Answer them now.
```

- If nothing came back, code says that: "It ran, and printed nothing."
- **The person can always see what really happened.** Below its sentence stands what came back, folded up, as with every action.
- After the 8th action it stops, and `why` says that this AI is made for a few steps at a time.

## When it talks nonsense

An AI in the browser calculates on this device's graphics chip, and with some chips that goes wrong: it then answers in fragments of a dozen languages, one after another, and doesn't stop.

- That is noticed while it is being written: letters of four or more scripts, such as Latin, Cyrillic, Thai and Chinese, within 200 characters of which the person used none but one.
- Then it is stopped at once, nothing of that answer is done, and what was shown of it is taken away. It ends as `failed`, and `why` says: "This AI doesn't work on this device: what it writes makes no sense." The window offers a smaller size, if there is one that hasn't been tried, and the other kinds of AI beside it.
- What didn't work on this device is remembered for it, and the form says so at that size.

## Stopping

- `stop()` works as in the talk, also with an engine that can't be interrupted: its late pieces are thrown away. Steps that haven't begun aren't done.
- What the person writes while it works is done after the steps that are waiting.
