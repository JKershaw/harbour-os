# What the desktop does for the commands

The commands count on these, and nothing else. For whoever builds Programs, Permissions or the runtime's side. All of this is firm.

## At the start

- At every start Starting empties `/home/me/.harbour-os`, puts in what `build.js` made, and runs a small program there that makes the files in its `bin` runnable. `relay.json` and `ais.json` are written into it afterwards.
- **Every program** gets these in its environment:
  - `DISPLAY` with `:0`, because there is a screen here and many programs go by that
  - `/home/me/.harbour-os/bin` first in its `PATH`, and `/home/me/.harbour-os/apps`, with [the apps' commands](../apps.md#its-commands-work-in-terminal), last
  - the `bash` in there as its `SHELL`
  - a `NODE_OPTIONS` that begins with `--require /home/me/.harbour-os/lib/for-node.cjs`
- That file is loaded into every Node program. It leads whoever asks for `/bin/sh` or `/bin/bash` to our `bash`, makes the output of a child reach a file that was opened for it, and leads a coding agent that brings its own `rg` to ours.
- In `/home/me/.harbour-os/apps` there is one small Node file for each command, with its name. Its second line is `// app ID`, and that is what `type` reads. Apps writes them after each start, and whenever an app comes or goes.
- It also says in words why [the last step of a sign-in](../programs/signing-in.md#the-last-step) failed, where there is no relay.

## A line for `bash`

It is run exactly as it was written, by starting `node` with `/home/me/.harbour-os/lib/run-line.cjs`, and the line in the environment variable `HARBOUR_LINE`, written with `encodeURIComponent`. Given as an argument it would lose its backslashes on the way.

## Stopping

- A program is stopped with the signal itself, as anywhere, also when it prints without a pause. Nothing is written into files for it.

## `git` asking for GitHub

- Each program that the desktop starts gets a new random word in `HARBOUR_ASK`, and what it starts itself has the same one.
- A `git` that needs a key writes a request to `/home/me/.harbour-os/ask/NAME.req` and waits for `NAME.ans`. The request says for which project, as `OWNER/PROJECT`, and whether it wants to read or to send.
- `commands/for-desktop.js` runs in the page and has all that is needed for the other side. `isFrom(request, word)` gives a promise of `{ project, send }` if that program is asking, and otherwise of `null`.
- `answer(request, token)` gives a promise of the text to write into `NAME.ans`, which only that `git` can read. With `null` as the token it is a no.
- `git`'s side is `askForToken(project, send, word, folder)` in `commands/git/src/ask.js`: a promise of the token, or of `null`. What the two write to each other is theirs alone, so a test takes both from here or neither.

## `tmux` and `open` asking for a window

They write `/tmp/.harbour-tmux/ask/NAME.json` under another name first and then rename it, and wait for `NAME.answer.json` beside it, which comes the same way, within a fifth of a second. Whoever reads a file there deletes it.

| Asked | Answer |
| --- | --- |
| `{ do: "open", line, folder, title, front }` | `{ ok: true, program }` once [the window](../programs/opens-another.md) is there and the line has been asked to start. With `front: true`, which only `open` sends, the window comes to the front, and the program's `opened` is `page`. Otherwise it is `terminal` |
| `{ do: "screen", program }` | `{ ok: true, text }`, what its terminal shows now |
| `{ do: "stand" }` | `{ ok: true, programs }`, which has `{ front, printed }` for each program opened this way whose window is there, by its `id`. `printed` is a time in milliseconds |
| `{ do: "type", program, text }` | `{ ok: true }` once its terminal has the text, as if somebody had typed it there |
| `{ do: "close", program }` | `{ ok: true }` once it has ended and its window is closed |
| `{ do: "show", path }` | `{ ok: true }` once the Files screen is there, at that file or folder |

- What can't be done is `{ ok: false, why }`, `why` being a sentence.
- The line is one of ours, so the folder, the environment and the command that somebody gave to `tmux` go past the desktop and never into its records.
- For a link, `open` uses the runtime's own `xdg-open`, and so it arrives at the runtime's `onLink`.
