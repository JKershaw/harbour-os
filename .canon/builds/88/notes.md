Start: node --test test/*.test.js
Packs: node, storage

# Controls: notes

`index.js` exports `create(os)`. It needs no packages and has no styles, because nothing of it can be seen.

- `actions.js` is the list, `check.js` the input checks, `line.js` the order, `say.js` the lines for Activity.
- `look.js`, `use.js`, `wait.js`, `about.js` and `pages.js` are the actions that are ours. `parts.js` cuts a long `look`, and `busy.js` is "the person goes first".
- `inside/` is what reads and presses. It runs in the desktop and in every page. After a change there, run `node controls/build.js`, which makes `page-script.js`. A test says when it was forgotten. The script is kept as a text because a packer may rename what is inside a function.
- Tests: `node --test controls/test/*.test.js` (2 seconds), and the same with `*.browser.js` (about 40 seconds; `real.browser.js` starts the real runtime and needs `npm run build`). `test/stand-ins.js` has simple stand-ins for the other parts.

## Decided, because the pages leave it open

- **`window`, `program` and `app` in answers are ids.** In `wait`, `program` is the record, as the page says, and `window` is an id.
- **A script counts like an AI** for what is for the person alone: `harbour.do('use', …)` can't press Allow. `harbour.do` in the page takes only the name and the input, and is always a script.
- **The script in a page** says two things that `onPage` doesn't have in parts.md: `pressed`, after a click or Enter, which is passed on, and `used`, which stays in Controls. With `loaded` comes the page's real address.
- **`arrange` and `view`** refuse `tidy`, `half` and `all` together with what contradicts them. `window` isn't in `required` of `arrange` any more, because `tidy` goes without it, and the message says which is missing.
- **`install` takes one form more** than the firm table in `controls/actions.md`: `built-in:hello` and `built-in:sheep`, for bringing those back. The Store takes it now, and Canon on our own list has no other source, so an AI could otherwise not do what a person can.
- **Two queues.** An AI's or a script's action waits for everything before it. The person's waits only for the person's, and no longer than a second, because an `uninstall` that takes five would make the next click look dead. That bends "one after another" for the person.
- **What a pressed button starts belongs to the press.** It runs while `use` is still under way, `use` waits up to 2 more seconds for it, and the next action waits until it has ended.
- **Activity**: every action of an AI or a script that changes something, and `read_file`, because what is in a file goes to an AI's service. Of the person's own only `write_file`, `delete_file` and `change`. The rest shows by itself or is written down by Programs, Apps and Permissions. `from` in the line is `{ by, name }`.
- **`keep_data` is true** when it isn't given, because deleting is what can't be undone.
- **Paths have to be full paths**, and an AI that gives another one is told the full one it probably meant.
- **A secret setting in `change`** is refused for everybody but the person. For the person it is left to Apps.
- **A cancelled action** answers `failed`, "It was cancelled". No code fits better.
- A page is read up to 200,000 characters and 5,000 things, and says when there is more. `use` answers with 40,000 characters at most. The rest of what was decided about parts, `find`, Stop it, handed out files and links is in `decided.jsonl`. For the whole desktop it takes the windows from front to back, and then what is around them.
- `look` on a program's window shows the side that is in front. For 1.5 seconds after a page has loaded it waits for the page to slide over the terminal.
- `loaded` comes when there is something to see, or 2 seconds after the browser is done. It is sent once for each load. A title that changes later comes along with `clicked`, `find` and `zoom`.
- A box is set with `text` `true` or `false`, a list with the name of a choice. Pressing never takes the keyboard from somebody who is typing.
- Ctrl+K and Ctrl+wheel always go to the desktop, also when the page has a use for them.

## Wrong, missing or impossible

- "Secrets never appear in the answer of an action" can't hold for a person who edits a file with a saved key in it: saving would write the dots into the file. So `read_file` by the person gives the file as it is. For everybody else secrets are covered, and an AI that writes such a file back does write the dots.
- The page is told about keys only, so an AI can't press Enter to send a plain HTML form. It has to press its button.
- A button that waits for something slow, such as a `fetch`, before it calls `do` is taken for the person's. Parts says that it calls "straight from the click"; waiting for promises that are already settled is fine.

## Doesn't work

- Things in a frame from another site inside a page can't be read, and Ctrl+K in any frame inside a page isn't noticed.
- Something that appears only when a script hears the pointer come near isn't listed. What style sheets show that way is.
- When a link in a page leads to plain text, `look` can't tell that from a busy page, and says that it may be either.
- A link that opens a new browser tab can't be pressed by an AI, because the browser forbids it. The answer gives the address.
- A page whose own rules refuse the script says that it isn't HTML. Runtime lets the script in, so this should not be seen.
- Two things that the pages ask for need Desktop to call something that parts.md doesn't have. **Stop it**: `from.stop()`, on what `using(from, window)` is given. Where a handed out file went: `news.went(path)` on a `download`.
- **Desktop has to be made from the same pages before this is used with it.** The script now takes a download away from the browser, and a Desktop that doesn't know `download` drops it, so the file is lost.
- Seen in `parts/` and not mended, because it isn't ours: `close` with `finished` closes only Terminal's windows; `answer` ignores `ticked`; nothing writes `ais.json`; the label says "Disconnect", not "Stop it", and has no button for a script; the Assistant has no words for `about`.
- A form that downloads, and a download inside a frame in a page, are the browser's alone.
- The browser tests were last run through a small stand-in for Playwright over Chrome's DevTools protocol, not through Playwright 1.63.0. `real.browser.js` wasn't run.
- It hasn't been tried with the real other parts, only with stand-ins. In WebContainers it was tried with a small server and with TiddlyWiki: finding its buttons, writing a note and saving it.
