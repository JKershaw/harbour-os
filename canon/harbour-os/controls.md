# Controls

One list of actions for using the desktop. A click, an AI and a test script all end up here, so they can all do the same things, with the same checks, and leave the same records. All of this is firm.

- In the page, `harbour.do(NAME, INPUT)` gives a promise of an answer. `harbour.actions` lists every action with its name, what it is for, its input and whether it changes anything.
- Other ways in, such as an AI on the person's own computer, pass requests to the same place and read the same list.
- What changes something is in [Actions](controls/actions.md), with the rules for all of them. What only looks is below.

## Looking

| Action | Input | Answer |
| --- | --- | --- |
| `about` | | [The short account](controls/arriving.md#the-short-account) of this computer |
| `status` | | How everything stands, [as below](#status) |
| `list` | `what`: `apps`, `programs`, `windows`, `screens`, `questions`, `activity` or `ais` | `{ items }`: the [records](things/records.md) as they are, except that a secret is only `{ secret: true }`. A screen is `{ name, title }`, and an AI is as in [Which AI](settings/ais.md#for-other-programs) |
| `look` | `window`, or none for the whole desktop; `part`, for one part of a long one | What there is to read and to use, [as below](#look) |
| `find` | `words`, with `window` to look [in that window](#look) | Without a window `{ items }`, what npm's search found, each `{ source, name, version, about, downloads, starts }`, ready for `install`. `starts` is false for a library. With one `{ things, lines }` |
| `read_terminal` | `program`, `what`: `screen` or `all`, `last`: a number of lines | `{ text }`, without colour codes |
| `read_file` | `path` | `{ text }`, or `{ items }` for a folder |
| `wait` | `program`, `for`: `page`, `ended` or `text`, with `text`; `seconds`, 30 if not given | `{ happened, program, window }`, `program` being its record as it is then, and `window` the one that shows the page or the program |

### Status

`{ version, workspace, stage, ready, blocked, saved, saving, layout, front, windows, programs, questions, space }`:

- `workspace` is the name of the one that is open, and `stage` a sentence about starting up.
- `blocked` is there when the desktop can't open before somebody decides something: `{ why, choices }`, such as that the workspace is open in another tab, with the words on the buttons. Then `ready` is `false`, and an AI needn't take over from somebody to find out.
- `saved` is `saved`, `without packages`, `saving` or `not saved`.
- `saving` is there while it isn't `saved`: `{ own_files_safe, own_files_saved_at, doing, done, total, why }`, times in milliseconds and sizes in bytes, each where it is known. `own_files_safe` says whether [the tab could be closed](files.md) without losing anything of one's own.
- `layout` is `phone`, `tablet` or `desktop`, as [the views](desktop/views.md) say, and `front` the front window's `id`.
- `windows` counts the open windows and `programs` the programs that haven't ended. `questions` holds the records.
- `space` is the part of the desktop that can be seen beside the dock, the bars and the keyboard: `{ x, y, width, height, zoom }`, in the same measure as `arrange`. Notices, and the label of whoever uses the desktop, lie over it and don't count. `zoom` is 1 for 100%.

### Look

`{ text, things, errors, parts, handed_out }`:

- Headings in `text` start with `#`. A page that is only a drawing says so, because nothing in it can be read.
- `things` lists what can be used: `{ handle, kind, name, value }`, with `for: "person"` when it is for the [person alone](permissions.md). Buttons that show only while the pointer is near them count too.
- `errors` holds what went wrong inside its page since it was loaded, the newest 20, each `{ message, where, times }`.
- **A long one gives its headings first.** If there are more than 200 things or 8,000 characters, `parts` lists its headings as `{ part, title, things }`, and `text` and `things` hold only what is before the first of them. `look` with one of these as `part` gives that part. A part that is too long itself is cut into numbered ones.
- `find` with `window` and `words` gives `{ things, lines }`, those that have all of these words, in all of its parts, with `lines` as a list of texts.
- All of this works inside an app's page too. In a window that has only just opened it waits until there is something to see, for 5 seconds at most.
- `handed_out` is there if the app has [handed out files](apps/handing-out.md) since the same asker last looked at that window: `[{ name, bytes, path }]`.

## What is for the person alone

An AI works in the workspace that it was let into. [Permissions](permissions.md#for-the-person-alone) lists what only the person can do, and [Records](things/records.md) which fields only the person changes, such as whether an app starts again after a crash and where it hands out files. These are the exceptions to the rule that the actions can do everything a click can.

## Inside an app's page

To look inside an app's page, which the browser keeps apart from the desktop, a small script is put into every page that a program serves.

- It gets into HTML only. For anything else, such as plain text, `look` says so.
- It answers four messages from the desktop, and nobody else's: what is here, press this, fill in that, and this key was pressed.
- It tells the desktop what would otherwise never leave the page: that it has loaded and what its title is, that it was clicked, so that the window comes to the front, that somebody is using it, at most once a second, that Ctrl+K or Ctrl+wheel was used, that it wants to go to a port on `localhost`, and that somebody [downloads a file](apps/handing-out.md).
- It lets a link that leads away from the program open in a new browser tab, because most sites can't be shown [in a window](desktop/windows.md).

## Opens into

- [Actions](controls/actions.md): everything that can be done, and the rules for all of it.
- [An AI that arrives](controls/arriving.md): how an AI that opens this page finds its way.
- [Assistant](controls/assistant.md): an AI in a window of the desktop.
- [An AI on your own computer](controls/outside.md): letting Claude and others in.
