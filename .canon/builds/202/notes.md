Start: node test/stand-in/serve.js 3400
Packs: node, storage

# Notes on Files

Built from `canon/harbour-os/files.md`, `parts.md`, and what Settings, Controls and Runtime say about files, workspaces and the `.zip`.

- `node --test test/files.test.js`: decisions, pieces, `.zip`. Two seconds.
- `node test/files.browser.js`: everything in a real browser, with a runtime in memory. About five minutes, mostly because Chrome takes half a minute to believe that there is less room.
- Nothing here tries the real runtime. `runtime.browser.js` was taken away on 28 December 2026: it took its server from Runtime's tests, and `parts.md` says that a test takes nothing from another part's folder.
- `test/runtime.browser.js` is there for trying with the real runtime. It needs a built `runtime/`, and wasn't run here.
- `node test/stand-in/serve.js 3400` shows it with stand-ins, and needs no other part. `os.desktop.open({ screen: 'files' })` in the console opens the screen.

## Measured

- On 24 December 2026 in the built desktop, on a busy computer with 4 processors. Before: steady typing wasn't saved at all until it paused, for up to 15 seconds. After: with a letter every 0.1 seconds, a reload lost 0.1 to 0.4 seconds, in an empty workspace and in one with 23,000 files and 271 MB. Twelve seconds of writing in Notes lost 11.7 seconds before and 0.1 after.

On Node in a tab, on 26 December 2026, before saves were made with `apart`: saving a project of 3,000 files and 100 MB took 0.5 s, a small change after it 9 ms, and coming back 0.6 s.

On WebContainers, which were the runtime before, with stand-ins for the rest and a browser that keeps things on disk:

- With 500 MB of packages, saving a change to one small file took 24 ms, and with 100 MB 9 ms. The first save of the 500 MB took 9 s.
- After a reload, the first save reads everything once more: about a second for each 500 MB, more on a busy computer.
- 10,000 files: 6 s to pack into a `.zip`, under 1 s to check it, 8 s to put back.

## Decided

- **How a small change stays quick.** `runtime.save({ apart })` is called once for each save, and gives Blobs in which what didn't change is the same object, so it isn't read again. The rest is cut into pieces of 1 to 4 MB, and only new ones are written, all in one transaction. `restore` gets back Blobs cut where they were (`parts` in the row). `pieces.js` also still replaces `Blob` in the page to remember what one was made of.
- **Somebody's own first** (`write` in `index.js`). One `runtime.save`. If a package folder changed, the row gets everything else at once, with the folders as they were saved before. The new packages are then written 16 MB at a time, and the row takes them in one step. Between two parts, what has changed meanwhile is saved. An earlier folder whose `package-lock.json` differs is marked `behind`: it isn't put back, it is in `waits` and is fetched. Pieces that no row names are taken out at the next start. A save from before `apart`, and a copy being brought back, are still written in one.
- **After a save of packages that took long**, the next save of packages waits, and somebody's own work doesn't.
- **How far** is `state().progress`, `{ doing, done, total }`, `null` in the first 3 seconds. `done` and `total` are `null` until the runtime's `save` has answered, and `doing` says what goes on: "reading your files", "saving your work", "saving packages". Reading and writing each count for half. It is approximate after a reload, when unchanged packages are read once more.
- **One account** (`words.js`): `state().words` is `{ mark, sentence }`. The sentence says whether the tab can be closed. The mark stays short and the answer is in the sentence. "Saved in this browser" is in it only when all is saved. Files tells through `on` whenever the words change, also while `saved` stays the same. Its own cards (another tab taking over) say the same about one's own.
- **One's own is safe** (`state().own`): `safe` when nothing has been changed since the last look that was saved, and nothing typed was refused by the browser. Typed text that is kept doesn't make it unsafe, since closing loses nothing. `at` is when the last of it was taken. While npm writes packages it can't be told from one's own changes (`watch` gives no path), so it then says "not yet".
- **A save that has never happened** isn't called `saved`: before the first one of a new workspace it is `saving`.
- **Another try with everything** is settled as a save begins (`look` in `index.js`), and never inside one. A folder that was left out and is gone is a reason once. It isn't one if it has only got another place: the same `package.json` and `package-lock.json` in a folder that wasn't there like that before, or `apps/.installing-ID/…` found as `apps/ID/…`. What goes to the bin counts as deleted.
- **No room to start** (`claim` in `index.js`): what was half written goes, then the packages of the last save. If this tab still can't be written down as the holder, it opens all the same: `not saved`, and a notice with **Take a copy**. The first save that succeeds writes the holder.
- **Whole or not** is one answer: the mark's from `state()`, and the list of workspaces takes the same for the open one. A tab that isn't whole holds the lock `harbour-os-3-files.unsaved-ID`, so that the lists in other tabs say so. Text typed and not saved counts too.
- **The question before closing** is asked at `not saved`, and when something typed couldn't be kept.
- **When it saves** (`saver.js`): 0.3 seconds after the first change, and writing on doesn't put it off. After a save there is a pause: twice as long as it took if that was up to 0.1 seconds, and otherwise ten times as long, 15 seconds at most. There are no quick saves any more: the runtime's `save` has no such thing.
- **`state()`** says `saving` from the moment something changes, and not only while it is written, so that Starting can ask before the tab closes. `not saved` is only for a failure; the notice for it is Desktop's. It is tried again every 15 seconds.
- **`save()` before `startSaving()`** does nothing and doesn't fail: the last save is still the good one.
- **`lock()`** draws its own card over the page: when another tab has the workspace, when the address names one that isn't here (`workspace.missing`), and in a tab that had to let go. While the card is up, `lock()` waits. **New workspace** on a card can't ask for a name, so it is "New workspace", with a number if need be. If the other tab is closed or can't save, the card says so.
- If the first tab can't save, it keeps the workspace and starts its programs again. The second can try again or take over anyway.
- **`workspaces.download({ kind, onStage })`** hands the file to the person itself. A function alone is taken as `onStage`, which is how Settings calls it.
- **What `whatIsIn` and `read` give**: numbers and lists of names (`decided.jsonl` says which names). `read` adds `name`, `kind` and `made` in milliseconds. `connect` is a list of words, `keysIn` paths under the home folder. A key is recognised by `permissions.hide` changing the text, or by how it begins (`keys.js`). Files of any size are looked through, a piece at a time, git's settings too, but not packages or `.git/objects`. Packages that are being fetched at that moment are left out of the copy and named.
- **The small copy** (`carry.js`, `again.js`) leaves out packages, and the files that an app's `.harbour-app/code.txt` names if it came from npm, GitHub or an address, is Doom, or is one that is put in at every start. `package.json` and `package-lock.json` stay. Of the apps that are put in at every start, `.harbour-app/app.json` is left out too: Apps writes their files only if it doesn't say that they are there. Code from GitHub or an address is a `waits` line with `code`, its version, so that Programs' `fetchAgain` brings it, with the window and **Try again** that packages have.
- **One notice has one button**, so with several things to connect it leads to Settings.
- **`bringBack`**: `instead` is true or false. The whole file is checked before anything changes. What was half brought back is cleared at the next `lock()`. "In place of this one" keeps this one's name, and until the first save of the new one both are in the list. A name that is taken gets a number.
- **The `.zip`** has `harbour-workspace.json` and a folder `home`. Text typed and not saved is in the `.json`, and so are Activity and the bin's contents, since they are part of the workspace. Runtime's `files` say nothing of links and "may be run", so a small Node program is run inside to list them and to put them back.
- **The number of files** in `list()` is counted at most once a minute, and when a workspace is left. After a tab is closed suddenly it can be a minute old.
- **`persist()`** is asked once per browser, after the first save in which a program was started or a file was changed in the screen or by an action.
- **Erase** also removes everything in `localStorage` that starts with `harbour-os-3`, light or dark too.
- **The bin** is `/home/me/.harbour-bin`, so it is saved, counts as room, and programs such as `grep -r` see it. It is looked through at a start and at most once an hour. `write_file` puts a copy there and writes over the file in place, so its "may be run" mark stays.
- **Paths**: `read_file` and the others also take `notes.txt` and `~/notes.txt`. Outside `/home/me` they say that a terminal can reach it.
- **The screen**: `.harbour-os` is shown pale. Texts up to 5 MB can be edited. A text keeps its line ends line by line (`ends.js`). After a conflict, the one that wasn't kept goes to the bin. Below 520 pixels the tree and the file take turns. Tab types a tab or two spaces, and Esc and then Tab leaves the text.
- New folder, rename, move, upload and emptying the bin go straight to the runtime and not through Controls, because there is no action for them. So they aren't in Activity.

## Moving, and line ends

- **Move** is a drag in the tree onto a folder, or below the last row for Home, and **Move to…** in the menu of a row. The list to choose from leaves out where it is, itself, the insides of `node_modules` and `.git`, hidden folders unless they are shown, and stops at 2,000. If the name is taken it asks: **Replace** (the old one goes to the bin), **Keep both** or **Cancel**. What holds the thing that is moved, and an app's folder, can't be replaced. Apps' folders, `apps` itself, `.harbour-os` and the bin can't be moved.
- **Line ends**: a text field has one kind, so `keepEnds` puts them back from the text before the change, by where the caret is. A line that is split or typed after hands its kind to the new one; an empty line put in above a line gets that of the line above. The last 100 states are remembered, so that undoing brings the ends back.

## The code of an app (`code.js`)

- Apps from GitHub or an address. From npm it is all packages. When a record gets a new `source` or `version` while saving is on, `.harbour-app/installed.json` is written: size and SHA-256 of each file that `code.txt` names. The highest folders that are still so go into `apart`. The app's own folder never does, and files directly in it are always saved, since the runtime takes only folders apart.
- Folders are looked at again when what a save gives for them differs, and once after each start. That reads every file of such an app once; later only those with another size or time.
- An app without `installed.json`, as every one installed before 29 December 2026, is saved whole: nothing says what was changed in it. Installing or updating it writes the note.
- In the row, a folder of code in `apart` has `code` (the version). In `waits` an app has one line, for its own folder.
- While an app is installed, the folders in `.installing-ID` aren't written at all, and while its code is fetched, those that weren't there before.

## When there isn't room

- **One save, two parts.** The row keeps the runtime's `pieces` and, beside them, `apart`. When there is no room beside the last save, its `apart` is taken out: that is how its packages are given up without touching anything else. A row from before has no `apart`; it may have `lean`, a second list without packages, which is still used until its next save.
- **Package folders** are found by walking the home folder at each whole save (`fetched.js`). Their sizes are those of the Blobs that the runtime gives for them, so a little more than the files.
- **What isn't saved** is found by time of change (`changedSince` in `carry.js`), since the last good save or the last restore. A moved folder is told by its own change time. It is looked for when a save fails, so it can be 15 seconds old.
- **The times come from a small program in the runtime.** If it fails, or gives no answer within 10 seconds, every file of one's own is named and handed out instead (`ownFiles`), and the download's notice says so. `files.list` and `files.read` are enough for that. All who ask meanwhile share one look.
- **A taken-over tab** packs what isn't saved before it stops its runtime, and keeps that `.zip` for its button and for `downloadUnsaved`. What is typed there afterwards isn't stored (`drafts.js` looks who holds the workspace).
- **Files gives no notice about saving.** Desktop says it from `state()`.
- A renamed project loses its line in `waits`; its packages can be installed by hand.

## Wrong, missing or unclear in the pages

- `parts.md` doesn't say under which name Permissions keeps what `git` may do. A copy takes all values of Records along, so that may go with it, although `copies.md` says that what was allowed isn't taken from the file. Not checked: Permissions isn't here.
- `copies.md` wants one notice with a button for each thing to connect, and `desktop.notice` has room for one.
- A small copy made before 28 December 2026 has `app.json` of Terminal, Hello, Sheep and Notes without their files, so they come back empty.
- **A version from GitHub** is written down as the short commit that the app's record has.
- It doesn't say who draws the mark in the dock. I took it to be Desktop, from `state()` and `on`.
- `runtime.md` counts on parts of a Blob being "the ones from last time", but gives no way to see them.
- `open` keeps the window's first `about`. After a reload the screen goes to the file that was open last, from its own value `files`.

## For other parts, seen on 28 December 2026

- **Runtime** (or Node in a tab): the owner saw no file named and nothing downloaded with no room left. Files does that when the listing program fails or never answers, which is how it was reproduced here. Why it would do so with no room couldn't be tried: a small program should run then, too.
- **Desktop**: "saved without packages" has to be said in a notice once, not again at each start. `state()` doesn't tell whether it was said before.
- **Desktop**: while something from the real computer is held over the empty desktop, another window such as Settings, or the dock, nothing is said (`files/screen.md`). It has to say that nothing happens. Files says its own words over its window only.
- **Apps**: over the Store it says "Drop it here to install it" (`store.js`), where `files/screen.md` has "Install as an app".

## For other parts, seen on 28 December 2026 (later)

- **Desktop** draws the mark and its sentence. It has to word both from `state()` alone, in the order of `files.md`: `saving` is never worded as saved. `typed.length` gives "1 file to save", and `progress` gives "saving, 40 of 75 MB". The owner saw "Saved in this browser" while it was saving. Files had two moments that said `saved` then, both mended. Whether Desktop has one of its own couldn't be seen: it isn't here.
- **The page of a program** (Notes, or any served page) is closed to Files, and `parts.md` gives no word for text in it. A page that holds text that it hasn't saved has to ask by its own `beforeunload`. Tried: inside this page, such a frame does make Chrome ask.
- **Starting and Runtime**, for "If it can't even open": the card is Starting's. **Take a copy** there needs the files of the last save without a runtime. Only Runtime knows the form of the saved `pieces`, so it needs a way to read them without starting, and Files would make the `.zip` of that. Neither is in `parts.md`.
- **Controls**: `status` has no word for typed and unsaved files, so it says `saved` while the mark says "1 file to save". `controls.md` gives it only the four words.

## For other parts, seen on 29 December 2026

- **Desktop**: the mark and the panel must show `state().words.mark` and `.sentence`, have no words of their own (`pressSaved` in `desktop/dock.js`), and draw an open panel again when `files.on` tells. The button to the copies goes with `saved === 'saved'` and nothing in `typed`.
- **Settings** (`words.js`, `savedness`) still words it itself, so it says "it is being saved now" and never how far. It must show `words.sentence`, and draw it again on `on`.
- **Controls**: `status.saving` takes `own_files_safe` and `own_files_saved_at` from `state().own`, and `doing`, `done`, `total` from `progress`. `about` takes `words`.
- **Runtime**, for "If it can't even open": a call that reads what a save holds without starting anything, such as `read(saved)`, taking what `restore` takes and giving `[{ name, bytes, link, run, time }]`, also for saves of earlier versions. `parts.md` has to name it. **Starting** then has **Take a copy** beside its reload button, and Files makes the `.zip` from that call. Files can't read the pieces itself: their form is the runtime's.
- `parts.md` gives `state()` a `blocked`, for while a card of Files waits for the person. Files doesn't give it yet. It wasn't among what was to be mended here.

## Doesn't work, or not tried

- Moving by touch: a finger can't drag in the tree, so **Move to…** is the way there. Dragging was tried with a mouse in headless Chrome only, not in Firefox or Safari.
- The code of an app was tried with the stand-in runtime and pretended git, with 3 MB of code at most. Not with the real runtime's `apart` Blobs, a real app from GitHub, or 170 MB.
- On 29 December 2026, after moving, line ends and the code of apps: 43 browser tests and 17 unit tests passed on Node 25, with headless Chrome 1260 and a small substitute for Playwright, not kept.
- After an attempt to bring back a workspace whose tab was closed halfway, that workspace stays in the list, and opening it tries again.
- **Aborting a fetch** takes away `node_modules` and, for an app's code, what `code.txt` names and wasn't there before. Tried with pretended npm and git only.
- On 29 December 2026 all 38 browser tests and 17 unit tests passed on Node 25. Playwright's library wasn't there, so its headless Chrome was driven by a small substitute, not kept. Node 22 wasn't tried. Some take over 30 seconds each.
- Not tried with the real runtime (`save({ apart })`, `npm ci`, `git`), with the real Desktop, Programs or Apps, with 500 MB, on a real phone, or with a disk that is really full. No room was tried with Chrome's quota override.
- Fetching an app's code again was tried only with pretended programs. A private project on GitHub isn't given an account for it.
- A copy made with `read` only counts what is listed in the `.zip`; `bringBack` checks every file.
- In a private window Chrome doesn't soon count what was deleted, so giving up the earlier packages doesn't help there at once.
- Earlier changes of 28 December 2026 were tried without Playwright and without `runtime/`: with a small substitute for Playwright, not kept, and the stand-in runtime. Settings from `parts/` was drawn over Files that way. `test/runtime.browser.js` wasn't run.
- A tab that was taken over without answering asks before it is reloaded, as long as it holds changes that aren't saved.

## For other parts, seen on 29 December 2026 (later)

- **Apps**: after installing, and on the app's page, call `files.keeps(app)` and say "Installed. There is no room to keep it here, so after a reload it is fetched again, 174 MB." when `kept` is `false`; `install` answers the same (`files/room.md`). Neither does yet.
- **Apps**: an app from an address leaves `package.tgz` directly in its folder, where it is saved as one's own. In a folder of its own, such as `.package/`, it could be left out, if `code.txt` names it.

## For screen readers

- The Files screen has one line of its own (`files-heard`) that says what a press changed, and also what its visible message says.
- Where two buttons would have one name, each says the folder: in the tree, in the bin and at **Fetch them**.

## Seen on 28 December 2026, and left

- The stand-in server and the unit tests ran on Node 25. Node 22 isn't on this computer. The browser tests ran with headless Chrome and a small substitute for Playwright, not kept: all 20 passed, the last four after the substitute was mended, run one by one.
- `parts.md` says that the Store and Files both use `appMenu`. The Files screen never calls it. That line said so before too.
- npm's store that wasn't saved isn't named as left out of a copy of everything after a reload: it fills again by itself.
- Settings, in `parts/`, still says "Not in it: NAMES, SIZE, to be fetched again", and not "the packages of".

## Folders of apps

- Deleting one in the Files screen asks Desktop's question before uninstalling (`desktop.askUninstall`), and nothing goes to the bin. The action `delete_file` refuses it and points to `uninstall`, although controls.md says that it goes to the bin: there an app would be half gone. The folder `apps` itself and Terminal's can't be deleted.

## What isn't shown, saved or named

- What begins with a dot is hidden at every level, and the line counts what is hidden in the folders that are open. Whether it is shown is kept with the workspace. Whoever makes, renames or opens such a file gets them all shown.
- On a phone the menu also has **Edit as text** for a picture that is text. Its last entry says "Move to the bin", and the button on a large screen says "Delete" still.
- Uploads, `read_file` and the search in the app list still know them.
- **Copy here** is what **Upload here** was called in a folder's menu, and at a file it goes into the file's folder. **Install as an app** is offered for a folder with a `package.json`, and for `.tgz`, `.html`, `.htm`, `.jsx` and `.tsx`.
- `.txt` goes to every text whose name has no ending, so `Makefile` becomes `Makefile.txt` and `.env` becomes `.env.txt`. The file here keeps its name.
- The notice after a download is for the Files screen. The browser doesn't tell a page whether the file has really arrived.

**A copy for the version before.** `loadFiles` hears from `restore` that the files were saved while WebContainers were the runtime. Then `keepAsItWas` puts the same pieces and records under a new id, before anything is saved here. It costs the browser the room of one more save.
- No room to start was tried with Chrome's quota override once (packages given up, then not saved with the notice), and in the tests with writes made to fail. A disk that is really full wasn't tried. The card for "can't even open" has no **Take a copy** (above).
- With no room to start, the tab isn't written down as the holder. A tab that was taken over while frozen could then still save, if there were room for it.

