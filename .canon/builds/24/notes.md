# Notes on Files

Built from `canon/harbour-os/files.md`, `parts.md`, and what Settings, Controls and Runtime say about files, workspaces and the `.zip`.

- `node --test test/files.test.js`: decisions, pieces, `.zip`. Two seconds.
- `node test/files.browser.js`: everything in a real browser, with a runtime in memory. Ten seconds.
- `node test/runtime.browser.js`: on the real runtime, after `npm run build`. 20 seconds. `BIG=50` makes it 500 MB.
- `node test/stand-in/serve.js 3400` shows it with stand-ins. `os.desktop.open({ screen: 'files' })` in the console opens the screen.

## Measured

- On 24 December 2026 in the built desktop, on a busy computer with 4 processors. Before: steady typing wasn't saved at all until it paused, for up to 15 seconds. After: with a letter every 0.1 seconds, a reload lost 0.1 to 0.4 seconds, in an empty workspace and in one with 23,000 files and 271 MB. Twelve seconds of writing in Notes lost 11.7 seconds before and 0.1 after.

On Node in a tab, on 26 December 2026: saving a project of 3,000 files and 100 MB took 0.5 s, a small change after it 9 ms, and coming back 0.6 s.

On WebContainers, which were the runtime before, with stand-ins for the rest and a browser that keeps things on disk:

- With 500 MB of packages, saving a change to one small file took 24 ms, and with 100 MB 9 ms. The first save of the 500 MB took 9 s.
- After a reload, the first save reads everything once more: about a second for each 500 MB, more on a busy computer.
- 10,000 files: 6 s to pack into a `.zip`, under 1 s to check it, 8 s to put back.

## Decided

- **How a small change stays quick.** `runtime.save()` gives one Blob, and a Blob doesn't tell what it is made of. So `pieces.js` replaces `Blob` in the page by one that behaves the same and remembers the parts. Parts seen before aren't read. The rest is cut into pieces of 1 to 4 MB, and only new ones are written, all in one transaction. If the runtime doesn't make its Blob out of the same parts, it still works, but every save reads everything.
- **When it saves** (`saver.js`): 0.3 seconds after the first change, and writing on doesn't put it off. After a save there is a pause: twice as long as it took if that was up to 0.1 seconds, and otherwise ten times as long, 15 seconds at most.
- **Quick saves.** With many files a whole save takes about 0.3 seconds, so its pause is 3. Meanwhile quick ones go on, `runtime.save({ quick: true })`, which take only the small files that were told to have changed. If that is too much, or something may have been missed, it gives null, and the change waits for the next whole save. That one also takes in what the quick ones had. parts.md and runtime.md don't have `quick`.
- **`state()`** says `saving` from the moment something changes, and not only while it is written, so that Starting can ask before the tab closes. `not saved` is only for a failure, with a notice for the first one in a row. It is tried again every 15 seconds.
- **`save()` before `startSaving()`** does nothing and doesn't fail: the last save is still the good one.
- **`lock()`** draws its own card over the page, and so does a tab that had to let go. While the card is up, `lock()` waits. If the other tab is closed or can't save, the card says so.
- If the first tab can't save, it keeps the workspace and starts its programs again. The second can try again or take over anyway.
- **`workspaces.download()`** hands the file to the person itself, and gives `{ name, bytes }`, not a Blob.
- **`bringBack`**: `instead` is true or false. The whole file is checked before anything changes. "In place of this one" keeps this one's name, and until the first save of the new one both are in the list. A name that is taken gets a number.
- **The `.zip`** has `harbour-workspace.json` and a folder `home`. Text typed and not saved is in the `.json`, and so are Activity and the bin's contents, since they are part of the workspace. Runtime's `files` say nothing of links and "may be run", so a small Node program is run inside to list them and to put them back.
- **The number of files** in `list()` is counted at most once a minute, and when a workspace is left. After a tab is closed suddenly it can be a minute old.
- **An address with a workspace that is gone** opens the one used last, with a notice.
- **`persist()`** is asked once per browser, after the first save in which a program was started or a file was changed in the screen or by an action.
- **Erase** also removes everything in `localStorage` that starts with `harbour-os-3`, light or dark too.
- **The bin** is `/home/me/.harbour-bin`, so it is saved, counts as room, and programs such as `grep -r` see it. It is looked through at a start and at most once an hour. `write_file` puts a copy there and writes over the file in place, so its "may be run" mark stays.
- **Paths**: `read_file` and the others also take `notes.txt` and `~/notes.txt`. Outside `/home/me` they say that a terminal can reach it.
- **The screen**: `.harbour-os` is shown pale. Texts up to 5 MB can be edited. A file keeps its Windows line ends. After a conflict, the one that wasn't kept goes to the bin. Below 520 pixels the tree and the file take turns. Tab types a tab or two spaces, and Esc and then Tab leaves the text.
- New folder, rename, upload and emptying the bin go straight to the runtime and not through Controls, because there is no action for them. So they aren't in Activity.

## Wrong, missing or unclear in the pages

- `parts.md` doesn't say what `download` gives, or what `instead` is in `bringBack`. See above.
- It doesn't say who draws the mark in the dock. I took it to be Desktop, from `state()` and `on`.
- `runtime.md` counts on parts of a Blob being "the ones from last time", but gives no way to see them.
- `open` keeps the window's first `about`. After a reload the screen goes to the file that was open last, from its own value `files`.

## Doesn't work, or not tried

- Moving something to another folder in the screen. A terminal can.
- Files whose line ends are mixed get one kind when they are saved. The screen says so.
- After an attempt to bring back a workspace whose tab was closed halfway, that workspace stays in the list, and opening it tries again.
- Not tried with the real other parts, on a real phone, or with a disk that is really full. A failing save was tried with a pretend error.
- A tab that was taken over without answering counts as "not saved", so the browser may ask before it is reloaded.

## Folders of apps

- Deleting one in the Files screen asks Desktop's question before uninstalling (`desktop.askUninstall`), and nothing goes to the bin. The action `delete_file` refuses it and points to `uninstall`, although controls.md says that it goes to the bin: there an app would be half gone. The folder `apps` itself and Terminal's can't be deleted.

## What isn't shown, saved or named

- What begins with a dot is hidden at every level, and the line counts what is hidden in the folders that are open. Whether it is shown is kept with the workspace. Whoever makes, renames or opens such a file gets them all shown.
- On a phone the menu also has **Edit as text** for a picture that is text. Its last entry says "Move to the bin", and the button on a large screen says "Delete" still.
- Uploads, `read_file` and the search in the app list still know them.
- `.txt` goes to every text whose name has no ending, so `Makefile` becomes `Makefile.txt` and `.env` becomes `.env.txt`. The file here keeps its name.
- The notice after a download is for the Files screen. The browser doesn't tell a page whether the file has really arrived.

**A copy for the version before.** `loadFiles` hears from `restore` that the files were saved while WebContainers were the runtime. Then `keepAsItWas` puts the same pieces and records under a new id, before anything is saved here. It costs the browser the room of one more save.
