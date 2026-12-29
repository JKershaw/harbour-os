Start: node --test test/*.test.js
Packs: node, storage

# Controls: notes

`index.js` exports `create(os)`. It needs no packages and has no styles, because nothing of it can be seen.

- `actions.js` is the list, `check.js` the input checks, `line.js` the order, `say.js` the lines for Activity.
- `look.js`, `use.js`, `wait.js`, `about.js` and `pages.js` are the actions that are ours. `tools.js` offers the list to WebMCP. `parts.js` cuts a long `look`, `secret.js` is what `wait` may say, and `busy.js` is "the person goes first".
- `inside/` is what reads and presses. It runs in the desktop and in every page. After a change there, run `node controls/build.js`, which makes `page-script.js`. A test says when it was forgotten. The script is kept as a text because a packer may rename what is inside a function.
- Tests: `node --test controls/test/*.test.js` (2 seconds), and the same with `*.browser.js` (about 15 seconds). `test/stand-ins.js` has simple stand-ins for the other parts.

## Decided, because the pages leave it open

- **`window`, `program` and `app` in answers are ids.** In `wait`, `program` is the record, as the page says, and `window` is an id.
- **A script counts like an AI** for what is for the person alone: `harbour.do('use', …)` can't press Allow. `harbour.do` in the page takes only the name and the input, and is always a script.
- **The script in a page** says two things that aren't in `onPage` of parts.md: `used`, which stays in Controls, and `titled`, which is passed on as `loaded` with `retitled: true`. `pressed` is at pointer down, or at Enter or Space. With `loaded` comes the page's real address.
- **A new title** doesn't count as a load for `reload`. Controls keeps the window's errors over it, so that `look` still has them.
- **Secrets** are covered before anything is cut. A page doesn't know them, so it sends names and values 1,000 characters longer than they are kept.
- **`seconds`** above 2147483 become that in `check.js`, before whoever does the action sees them.
- **`arrange` and `view`** refuse `tidy`, `half` and `all` together with what contradicts them. `window` isn't in `required` of `arrange` any more, because `tidy` goes without it, and the message says which is missing.
- **`install` takes one form more** than the firm table in `controls/actions.md`: `built-in:hello` and `built-in:sheep`, for bringing those back. The Store takes it now, and Canon on our own list has no other source, so an AI could otherwise not do what a person can.
- **A press says what became of it.** When the button that `use` or `press` pressed asked for something that was refused or failed within about 2 seconds, they answer with that.
- **Activity lines are shortened between words** (`cutBetweenWords`), so that no half of a key is kept. So are the names of things and window titles.
- **Stop it** for a script ends what every script has under way or waiting, and a WebMCP tool is a script. Programs go on.
- **Two queues.** An AI's or a script's action waits for everything before it. The person's waits only for the person's, and no longer than a second, because an `uninstall` that takes five would make the next click look dead. That bends "one after another" for the person.
- **What a pressed button starts belongs to the press.** It runs while `use` is still under way, `use` waits up to 2 more seconds for it, and the next action waits until it has ended.
- **Activity**: every action of an AI or a script that changes something, and `read_file`, because what is in a file goes to an AI's service. Of the person's own only `write_file`, `delete_file` and `change`. The rest shows by itself or is written down by Programs, Apps and Permissions. `from` in the line is `{ by, name }`.
- **`keep_data` is true** when it isn't given, because deleting is what can't be undone.
- **Paths have to be full paths**, and an AI that gives another one is told the full one it probably meant.
- **A secret setting in `change`** is refused for everybody but the person. For the person it is left to Apps.
- **A cancelled action** answers `failed`, "It was cancelled". No code fits better.
- A page is read up to 200,000 characters and 5,000 things, and says when there is more. `use` answers with 40,000 characters at most. The rest of what was decided about parts, `find`, Stop it, handed out files and links is in `decided.jsonl`. For the whole desktop it takes the windows from front to back, and then what is around them.
- `look` on a program's window shows the side that is in front. For 1.5 seconds after a page has loaded it waits for the page to slide over the terminal.
- `loaded` comes when there is something to see, or 2 seconds after the browser is done. It is sent once for each load. A title that changes later is looked for twice a second.
- A box is set with `text` `true` or `false`, a list with the name of a choice. Pressing never takes the keyboard from somebody who is typing.
- Ctrl+K and Ctrl+wheel always go to the desktop, also when the page has a use for them.

## Wrong, missing or impossible

- "Secrets never appear in the answer of an action" can't hold for a person who edits a file with a saved key in it: saving would write the dots into the file. So `read_file` by the person gives the file as it is. For everybody else secrets are covered, and an AI that writes such a file back does write the dots.
- The page is told about keys only, so an AI can't press Enter to send a plain HTML form. It has to press its button.
- A button that waits for something slow, such as a `fetch`, before it calls `do` is taken for the person's. Parts says that it calls "straight from the click"; waiting for promises that are already settled is fine.

## Doesn't work

- Things in a frame from another site inside a page can't be read, and Ctrl+K in any frame inside a page isn't noticed.
- `wait` can be asked for a text that the asker prints itself. It answers no for a piece of a secret and yes for other text, which tells them apart. The line as it is can't prevent that.
- Something that appears only when a script hears the pointer come near isn't listed. What style sheets show that way is.
- When a link in a page leads to plain text, `look` can't tell that from a busy page, and says that it may be either.
- A link that opens a new browser tab can't be pressed by an AI, because the browser forbids it. The answer gives the address.
- A page whose own rules refuse the script says that it isn't HTML. Runtime lets the script in, so this should not be seen.
- **Stop it** reaches two places: `from.stop`, which Controls gives to `using` for Desktop's button, and `from.onStop`, which Controls calls when that is pressed, after ending what the same asker has under way. Only whoever the label named last is told. The Desktop, Assistant and Outside in `parts/` use these.
- A handed out file that goes into a folder gets its `path` when Desktop calls `went`. The Desktop in `parts/` takes downloads but doesn't call it, so `handed_out` has no `path` for such an app.
- Seen in `parts/` and not mended, because it isn't ours: `close` with `finished` closes only Terminal's windows; `answer` ignores `ticked`.
- A form that downloads, and a download inside a frame in a page, are the browser's alone.
- The browser tests ran with Playwright 1.63.0 and Node 25, not Node 22. `real.browser.js` and `real.html` are not to be run: they take Runtime's test server, which no test may do. So nothing here tries the script or keys with a program in the real runtime.
- Earlier, tried in headless Chrome with the real Records, Desktop, Permissions, Assistant, Outside and Settings, and stand-ins for Programs, Files, Runtime and Starting, a pretend AI service and a pretend bridge. Not with the real Apps, Programs, Files, Runtime or Starting. In WebContainers, earlier, with a small server and with TiddlyWiki: finding its buttons, writing a note and saving it.

## Last tried (2026-12-28)

- `node --test test/*.test.js` passes (22 tests, Node 25). `pages.browser.js` and `real.browser.js` were **not run**: there was no Playwright package.
- A script of its own drove Playwright's headless Chrome with the stand-in desktop, the real Records, secret store and questions, and a pretend app page: the answers, secrets, Stop it, WebMCP (pretend, and the browser's own behind `--enable-features=WebMCPTesting`), and once through `run`, `look`, `use`, `press`, `wait`, `write_file`, `read_terminal`, `status`. Permissions as a whole can't be loaded without the Commands part, and Desktop not without xterm.

## For other parts

Seen from outside and not mended here, because the cause isn't in Controls.

- **Desktop**: `arrange` with `side: "page"` on a window without a page says `not_ready`, and should say `bad_input`. A second `open` of an app that lacks a setting says `was_open: false`. Activity's "1 process" buttons all have one name; "1 process: Terminal 2" would do. Zoom in, Zoom out and 100% say nothing to a screen reader. `loaded()` should only take the title from news with `retitled`, and not drop errors or count it as the page having moved. `pressed` isn't heard, and `clicked` comes only from a real pointer.
- **Permissions**: `hide` covers a kept secret only when it stands in one piece. `controls/actions.md` asks for it "also where a narrow terminal cuts it in two", so it should cover it over a line break too, as `hideForNow` does.
- **Records**: a line of Activity is cut at 2,000 characters wherever that falls. It should cut between words, or half of a key that becomes known later stays readable. Controls now shortens its own lines before that.
- **Programs**: `run` in a folder that isn't there says `failed` and leaves a crashed program and a notice; it should say `not_found` first. `text(id)` leaves colour codes written with colons (`ESC[38:2:255:0:0m`, `ESC[4:3m`), and is empty once the window of an ended program is used again or closed.
- **Files**: `write_file` with a name of 300 letters answers with ENAMETOOLONG and the whole path, not a sentence.
- **Apps** (and Settings, which calls it): `change` made twice answers with an empty `restart` although the program still needs a restart.
