# Actions

Everything that can be done on this computer, for a program. Each does the same as the button or the menu that a person has for it. All of this is firm.

## Doing

| Action | Input | Answer |
| --- | --- | --- |
| `open` | `app`, with `args` to add and `new`: true for another one; or `screen`, with `about`; or `port`, for a page that is being served | `{ window, program, was_open }`. An app that lacks a [setting it needs](../apps.md#what-an-app-can-say-about-itself) opens on its settings in the Store, and then `program` is `null` |
| `run` | `command`, text for `bash`, one line or several; `folder`; `seconds`, how long to wait for it to end, 0 if not given | `{ window, program }`, and with `seconds` also `ended`, true or false; `exit`; and `text`, the last 200 lines it has printed so far |
| `close` | `window`; or `finished`: true, for every window whose program has ended | `{ stopped }`: the program that this stopped, or `null` if nothing was running in it. With `finished`, `{ closed }`: how many |
| `arrange` | `window`, and any of `x`, `y`, `width`, `height`, `size`, `side`, `front`: true, `half`: `left` or `right`; or `tidy`: true, without a window, to put them all in order | The window's record. Places and sizes are in pixels of the desktop at 100%; with `tidy`, `{ windows }`, all of them |
| `view` | any of `x`, `y`, the point at the top left of what one sees, and `zoom`, 1 for 100%; or `window`, to bring it into view; or `all`: true, to show every window | `{ x, y, zoom }` |
| `reload` | `window` | `{}`, when its page has loaded again, as after a change to its files, or `timed_out` after 30 seconds. The program goes on running |
| `stop` | `program` | `{ state }`, at once, usually `stopping`. Use `wait` for the rest |
| `start_again` | `program` | `{ window, program }` |
| `type` | `program`, `text`, where a new line is Enter | `{}` |
| `press` | `window`, `key`, such as `Enter`, `ArrowDown` or `Ctrl+C`. In an app's page the page is only told about the key, so it types nothing there | `{}` |
| `use` | `handle`; `text` to fill it in, or none to press it | `{ text, busy }`: what its window shows a moment later. `busy` is `true` when the page is still loading something then, also through a frame in it, a worker or a WebSocket that has just been opened, and `look` shows what became of it. A request that has been open for more than 3 seconds and brings nothing doesn't count, because many pages keep one on purpose |
| `write_file` | `path`, `text` | `{}`. If it replaces a file that the same AI or script hasn't written itself, the old one goes to the bin first |
| `delete_file` | `path` | `{}`. It goes to the bin, as in the Files screen. The folder of an app is refused, and the message names `uninstall` |
| `install` | `source`: `npm:NAME`, `github:OWNER/PROJECT`, `file:PATH`, `program:ID` for [one that runs](../apps.md#keeping-what-runs), or the `https` address of a `.tgz`; `name` and `command` for that one; `seconds`, 120 if not given | `{ app, kept, note }`, when every file is there. `kept` is `false` when there is [no room to keep it](../files/room.md#when-there-isnt-room-for-everything), and `note` says it then. If not every file is there, [as below](#rules) |
| `uninstall` | `app`, `keep_data`, true if not given | `{}` |
| `change` | `app`, `settings`, `extraArgs`; or `look`: `light`, `dark` or `system` | `{ restart }`: the programs that need starting again |
| `answer` | `question`, `allow`, and `ticked`, true if the box beside the question is to be ticked | `{}`. Only for an AI that the person has said may answer for them. Everybody else, a script in the page included, gets `not_allowed` |

## Rules

- **`run`** opens a terminal that runs this and then ends, so its exit code is the command's. A line that ended well in the time it was given has said everything, so its window makes room: the next `run` by the same AI or script opens in its place.
- **`install`** waits for the person if they have to be asked first. When the time runs out it answers `waiting`, with the question, or `timed_out`, and the installing goes on. Asking for the same source again carries on waiting. After a "Not now" it answers `not_allowed`.
- An `id` is text. `window`, `program`, `app` and `question` in an input or an answer are such an `id`, and so are `stopped` and what is in `restart`, except where it says "record". The `question` that comes with `waiting` is the whole record, so that whoever asked can say what is being asked.
- An input that is `undefined` or `null` counts as not given.
- Every answer has `ok: true`. When something goes wrong it is `{ ok: false, code, message }`, and never a thrown error. `code` is one of [eight](#what-went-wrong).
- A message helps with the next step: "There is no app called `terminl`. There are: `terminal`, `hello`."
- An answer claims only what has happened. `open` answers when the window is there and the program has been asked to start. To know more, use `wait`.
- Actions that set something say what it should be, and never flip it, so doing one twice is harmless.
- For `wait`, `page` means that the page has loaded, and `text` includes what was printed before the question was asked. If the program ends first, the answer comes at once.
- Actions happen one after another. `wait`, `install` and a `run` with `seconds` don't hold up the others, and nothing an AI does holds up the person.
- **The person goes first.** What `type`, `press` and `use` do in a window that the person is using waits until they have been still there for 2 seconds. That holds up nothing in other windows. After 30 seconds it answers `timed_out`, and nothing was done.
- If `wait` runs out of time, that is an ordinary answer with `happened: false`.
- `open` for an app that is already open brings it to the front, except Terminal, which always opens another. With `args` it is always another one, and that is how an app opens a file or a folder: Canon gets the path of its project as its only word. If its program has ended, it starts again in that window. The menu does the same. A [tile in the dock](../desktop/dock.md) starts nothing.
- A handle is never used again for something else. When the thing is gone, using it says so.
- What happens by itself is said in the description of the action that leads to it: that a served page opens its own window and closes with its program. It is said once, in `run`, and the others point to it.
- It says there too that a program gets a free port in `PORT`, and that `PORT` is why a server may not use its usual one.
- The description of `list` says that files are found with `read_file`, and the description of `install` names the apps that need no question.
- What a phone doesn't have, such as moving a window, is refused there with a sentence that says so.
- No action reads or sets a secret. In whatever an answer holds, a secret is covered up, also where a narrow terminal or a line break cuts it in two, except in a file that the person reads. `wait` for a text that is a secret, or a piece of one, says no, whether it was printed or not. A program that has a secret and prints it changed or in pieces can't be kept from that.
- Every request says who it comes from: the person, the Assistant, or the outside AI by its name. That decides what is [allowed](../permissions.md), and Activity shows it.
- There is no action that a person has no way of doing on the screen.
- Everything an action does shows on the screen at once and in Activity.

## What went wrong

| Code | When |
| --- | --- |
| `bad_input` | A field is missing, has the wrong form, or names something that this action can't be used for, such as a library in `install` |
| `not_found` | There is no such app, program, window, question, file or handle, or no longer |
| `not_ready` | The desktop is still starting, or its runtime has gone |
| `not_allowed` | It is for the person, the person said "Not now", or pressed **Stop it** |
| `waiting` | A person has to answer first. `question` says which one |
| `ended` | The program or the question ended before this could be done |
| `timed_out` | The time ran out. What was begun goes on, unless the message says that nothing was done |
| `failed` | Anything else, in the words of whatever failed. Moving a window on a phone is one of these |
