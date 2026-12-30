Start: node --test test/*.test.js
Packs: plain-javascript, plain-words

# Desktop: notes

`index.js` exports `create(os)`. `views.js` is Phone and Tablet. `sizes.js` is Larger and smaller. `place.js` and `steps.js` are only sums. `running.js` is the upper half of Activity, `handing.js` what an app's page hands out. `saving.js` is what isn't saved and what waits to be fetched again, as `files.state()` in parts.md has it. `needs.json` has xterm.js 5.5.0 and two of its add-ons.

Desktop doesn't run by itself. The start line runs the tests that need nothing. The browser tests are `test/desktop.browser.js` and `test/views.browser.js` (stand-ins for the other parts), `test/keyboard.browser.js`, and `test/sizes.browser.js` (larger and smaller, refused requests, the 44px of a finger). They serve themselves with `test/server.js`, and need esbuild, xterm.js and Playwright.

## What the pages left open, and what was decided

- **Starting line.** "One line that says what is happening" is on the page of Starting, so Starting draws it, and the card when starting fails. Desktop is the first thing in `<body>`, so whatever Starting puts there with a `position` lies above it. Until things are ready, the app list says the stage and opens nothing.
- **Welcome** closing by itself is left to Starting for the same reason. New windows are placed as if Welcome weren't there.
- **The +** stands still and so can't be the middle of a growing row. It has a fixed place left of the middle, and the tiles grow to its right.
- **The Assistant's window** is 380 wide and as high as there is room, because 640 would leave no room beside it in a tab of 900. It is a window on the desktop like others, so it moves when the desktop is moved. If a page needs room beside its main window there, the main window moves, and not the desktop.
- **`at.below`** in `appMenu` and `askUninstall`: `true` opens downwards from `y`, `false` upwards, a number is where "below" starts when `y` is where "above" ends, and without it it goes where there is room.
- **`open` with `args`** and without `new` starts another one, because otherwise the words would be ignored.
- **What a phone or a tablet doesn't have** is refused with the code `failed`.
- **A page that led to another port**: the page loaded something by itself just as the port opened, or somebody pressed something in it in the 10 seconds before. The desktop can't see a frame's address, so this is as close as it gets.
- **A page without HTML** counts as loaded when nothing more has arrived in its frame for 3 seconds. If such a server needs longer than that for its first answer, it is called loaded too early.
- **Errors of a page that loads itself again**: only those from the last 3 seconds stay, because nobody says when the loading began.
- **Many crashes**: each within 2 seconds of the one before is one burst and one notice, whatever else is running. A failure notice with a button from another part, such as "Restart the runtime", takes its place.
- **A terminal whose shell calls itself `~`** has that as its title, as the pages say, but a crash and the sign-in strip then say "Terminal".
- **Closing every window that has nothing running in it** means programs that have ended. Screens stay.
- **Ctrl+K** in a terminal opens the command list, so the shell doesn't get that key.
- A minimised window that was maximised comes back maximised. A window whose terminal was chosen although it has a page comes back that way after a reload.
- Holding a finger on a tile shows the title as the first line of its menu, and not as a second thing besides.
- `Put them back` isn't an action. An AI can do the same with `arrange`.
- Notices: no more than six at once. The oldest goes.
- **A phone's keyboard** counts as up when the tab has lost more than 120px of height at the same width while a field, a terminal or a page has the keyboard. While notices stand under the title bar then, what the window shows begins below them. Otherwise they would cover the first lines, which is where a fresh shell is typed into. They take at most 45% of the height, and scroll.
- A notice about several crashes goes when each of them has been closed or started again.
- **A tile** goes to the program's next window only if the one in front can be seen: at least half of it, at 75% or more. Otherwise it first brings that one into view.
- **A cross in Show all**: a finger has 44px around it, also over the gap and the edge of the window beside it. In its own window it gets at most the upper right quarter, so the rest of even a small one leads to it. A mouse has at least 20px.
- The names of the buttons beside the zoom are the browser's own labels (`title`), which pictures of the page don't show.
- Values it keeps in the workspace are listed at the top of `index.js`.
- **Larger and smaller** is for pages and terminals, not for screens. A page's size is kept for each app, and the terminals' text size is one for all of them, both in `harbour-os-3-desktop` (`sizes.js`). A terminal's figure is in pixels. While "As on a computer" is on, Smaller, the figure and Larger are off. The old value `desktop-text`, one size for each window, is no longer read.
- **A refused request** (`remedy` in `activity.js`): only a line that says "refuses web pages" gets a button. It is **Allow** if this person's server can reach the site and it only has to be put on the list or taken off it, **Look at the sites** if something else is in the way, and nothing if the server has no relay or the site is let through by now. The button is `data-person`, so no AI can press it.
- With a title bar of 32px under a finger, what answers for its buttons reaches 6px into the window below.

- **The strip for signing in**: until it is known which page it is to be, **Open the page** is there and can't be pressed. An address without a `state` isn't waited for. Once somebody has pressed, nothing changes any more.
- **An empty window**: only something that can be read counts as shown. Codes for the screen don't, and Claude Code sends some long before its first letter. That is why its window stood empty without a word. An answer that the terminal gives by itself isn't typing.
- **A terminal that shows its end goes on showing it**, when a program clears the screen or the strip comes and goes. xterm.js took the browser's own moving for the person's scrolling, and "Login successful" stood below what could be seen. Only what comes after a wheel, a finger or a key counts as scrolling now.

- **Keyboards that change the field** (`keyboard.js`): xterm.js keeps the real keys. Everything else is found by comparing its field with what the program has of it. Two functions of xterm.js 5.5.0 that nobody promises, `_handleAnyTextareaChanges` and `_finalizeComposition`, are replaced in the running terminal. `keyboard.browser.js` fails if another version doesn't have them.
- With a finger as the main pointer, letters go to the program while a word is still being composed, because nearly every word is, and Claude Code's list after `/` needs them. With a mouse, a word goes when it is finished, as with Japanese before. Until then it is shown by xterm.js.
- What xterm.js itself puts into the field, which is the selected text on Linux and Android, isn't typing.
- To begin anew, the field is emptied. While something is being composed with a mouse, it isn't, or the word would be lost.
- An Enter that comes as a new line in the field is an Enter. Several lines at once are pasted.
- `os.programs.onType(id, fn)` tells that something is typed, by whomever. Without it Desktop can't know that an AI typed.

## Changed on 27 December 2026, with the new `files.state()`

- The mark showed nothing for `without packages`, and `not saved` had no notice, names, numbers or buttons: Desktop was built for the older state. Now: `saving.js`, `notices.standing`, and the panel in `dock.js`.
- A card pushed up with a mouse in Open took no pointer capture, and a cancelled push left it pushed away.
- Not decided here: "Fetching its packages again" in a window is Programs' (`fetchAgain` with `onStage`). Desktop has nothing for it in parts.md.

Tried in headless Chrome with `test/stand-ins.js` and a small stand-in for xterm.js, because Playwright, esbuild and xterm.js weren't there. So the `*.browser.js` tests weren't run, the ones added to `desktop.browser.js` neither.

In that Chrome, after a two-finger pinch, holding an app in the list over a page lost its menu when the finger was lifted, because the page took the focus. Without the pinch it stayed. It hasn't been seen on a device.

## Phone and Tablet

- `d.compact` is true for Phone and Tablet, `d.phone` only for Phone. `d.view` stands still there, and `views.js` says which windows are on the screen. The window with the highest layer is the front one, as on the desktop. Home, the pair and where its line stands are in the value `desktop-shown`.
- Whatever comes to the front by itself is shown, a moment later, so that a window which Programs puts behind straight away stays behind.
- Back counts one history entry for "not at home", and one for each menu or panel. On a phone and a tablet a page is loaded again with `location.replace`, so that it adds no entry.
- While the keyboard is up and the width is the same, the view stays. Turned with the keyboard up, the width alone decides until it goes.
- Closing what is in front leads to its pair, or to its program's main window, or home.
- A card pictures a terminal by its last lines, as text. A page of another site can't be pictured, so it has its icon.

## Wrong, missing or impossible

- **Two fingers on a page are the page's** (desktop/touch.md, firm), so they don't bring a window's page closer. desktop.md now says "pinch beside the pages".
- **Back in a page that has moved by itself** goes back inside that page first. The browser does that, and the desktop can't see or prevent it.

- **The runtime's shell takes back one code point for each DEL**, and not one letter: `👍🏽` needs two, a flag too, and a family of three needs five. That is so with a computer's keyboard too. When a phone's keyboard changes something before such an emoji, the shell's line isn't right any more. Claude Code counts as the page says.
- Emoji joined from several people, or with a colour of skin, are drawn wider by xterm.js than Claude Code thinks, so remains of the line can stay on the screen. What Claude Code has is right.

- Nothing tells Desktop when `bringBack` has ended, so it goes by each window. An empty shell is back when it runs, an app or a line when its pages are there again. From then on a new page comes to the front. Only a program that never shows its page again is waited for, for 2 minutes after `ready`.
- Beside the Assistant, a page that finishes loading brings its window to the front, and that can cover the title bar of one opened in the meantime.
- Nobody says when a page was pressed if our script can't get in, such as in plain text. The first press still brings the window to the front, because the frame gets the keyboard.
- "Nothing opens over the Assistant" isn't kept when less than 360px would be left beside it, as when it has been made very wide.
- The new text size of a terminal, a half's old size and the chosen side aren't in a window's record, which is firm. They are in values of Desktop's own.

## Not true yet, or not tried

- Phones and tablets were only imitated: touch, holding, pinching and scrolling were sent to Chromium, and keyboards were played. A real keyboard, notches, a phone's edge gesture for Back, and two beside each other on a real tablet weren't tried. If a keyboard says nothing but the code 229 when something is to be deleted in an empty field, nothing happens, because that can't be told from other keys.
- iOS and Firefox weren't tried.

## Tried with the real parts

On 27 December 2026, with the finished Records, Controls, Programs, Apps, Assistant and Settings from `parts/`, stand-ins for Runtime, Permissions, Files and Starting, and the real page script in the served pages, in all three views. A window that `tmux` asked for through the real Programs stood under Also open. Runtime and Starting weren't there, so `real.browser.js` wasn't run.

## Changed on 27 December 2026, with the newer pages and the new Settings and Programs

- Added: what is running in Activity, files that an app hands out (`onPage` with `download`), **Stop it**, **Connect GitHub**, holding the notice for one that starts again by itself, dots in the tab's title, `touch-action` of the home grid and the cards.
- Mended: on a touch screen the rows of the home screen were squashed when the apps didn't fit, because every button there has `min-height: 44px !important`. The grid now has `grid-auto-rows: max-content`.
- Waits for others: Programs has no `figures()` (no process counts) and starts nothing again by itself; Records refuses `type: 'file'`; Controls never calls `label()` for a script, so it has no **Stop it**, and hears of no `download` from a page. `look`'s `handed_out` has no way from Desktop to Controls in parts.md.
- Tried in headless Chrome with the finished Records, Controls, Programs and Settings, stand-ins for the rest and for xterm.js, without a build. A download from a real app page, a real shell, a real device, and the `*.browser.js` tests were not tried.

## Changed on 28 December 2026, with the newer parts.md and the newer finished parts

- **Stop it** did nothing for an AI or a script: `using` dropped `from.stop`, and only `label`'s was called. Now the label calls it (`notices.js`), also from the phone's menu.
- `went` from `onPage` was never called, so `look` had no `path` for a file kept in a folder. `pages.js` passed on only four fields of the news. Now `handing.js` calls it with the path, or with `null` for "to this device", **Don’t**, a closed panel or a dismissed notice. It is looked up late, because Controls may put it on the news after Desktop has heard of the file.
- The rest of what changed in parts.md needed nothing here.
- Waits for others, with the parts in `parts/` today: Controls and the Assistant don't use `onStop`, and Stop it in Controls only ends actions that are running (and, for scripts, later ones). So between two actions the Assistant goes on. Programs has no `figures()`, so Activity shows no process counts.
- Tried in headless Chrome, driven over its debugging protocol, with the finished Records, Controls, Programs, Apps, Assistant and Settings, the real page script, and stand-ins for Runtime, Permissions, Files, Starting and xterm.js. The `*.browser.js` tests weren't run: Playwright isn't there. What was seen and what wasn't is in `lines.json`.

## Changed on 28 December 2026, with the names for screen readers

- Buttons of windows, tiles, cards, questions, notices and Activity name what they belong to (`numbered` and `label` in `dom.js`, `nameAll` in `windows.js`). `title` stays short. `d.said` is the one line for screen readers (`.desktop-said`).
- The app menu says **Open with words…**.
- Tests take nothing from another part any more: `test/server.js` is Desktop's own. `test/real.js` and `test/real.browser.js` were to go, because they need the real runtime, and parts.md names no way for a test to serve it. So a real shell and real servers aren't covered by a test.
- Nothing in Desktop had to change for `left`, `/works-here`, or the newer Controls, Programs and Assistant.
- Not tried: the `*.browser.js` tests (no Playwright, esbuild or xterm.js), Node 22 (25.9 is here). `keyboard.browser.js` and `desktop.browser.js` were edited for the new names and words and not run.
- Seen and not settled: in Chrome driven over its debugging protocol, a window with a page that was dragged out of a half lost the release of the mouse (`drag` is null in `windows.js` on the next drag). The code from before does the same, and a terminal window doesn't. Not known whether a person's mouse does it.

## Changed on 28 December 2026: Try again, and names that begin with what is written

- A program with `not_fetched` has **Try again** in the line under its terminal, in the crash notice, in its tile's menu and in the phone's menu (`againWords` in `dom.js`).
- Names are the written words, a colon and whom they belong to: `windows.js` (ended, starting, phone keys, sign-in), `running.js` (Activity), `notices.js` (**Go there**). A question's buttons have its first sentence (`firstSentence` in `dom.js`; it ends at the first `.`, `?` or `!` with a space after it, so "e.g. x" would cut early).
- The newer parts.md (`ask` of the Assistant, how `npm test` of the whole runs) needed nothing here.
- Programs in `parts/` has `figures()` now, so Activity shows process counts (seen with a stand-in runtime). It never sets `not_fetched`: when fetching fails, its window says why and offers Start again. That is for Programs.
- `test/real.js` and `test/real.browser.js` are still here, although the notes above meant them to be gone. `serve.js` has no `/real-runtime.js` for them, so they can't pass. Not touched.
- Tried in headless Chrome over its debugging protocol, computer and phone size, with the finished Records, Controls, Programs, Apps, Assistant and Settings from `parts/`, and stand-ins for Runtime, Permissions, Files, Starting, Outside and xterm.js. The `*.browser.js` tests weren't run (no Playwright or esbuild), nor Node 22, a real phone or a screen reader.
- Seen and not settled: on a phone the crash notice lies over the line under the terminal until it is dismissed.

## Changed on 28 December 2026: what somebody found by using it

- `presses.js`: after a press on a button, a different one that has come to that spot takes none for 500 ms. One that was drawn anew under the same name counts as the same.
- `pull` in `windows.js` follows one pointer at a time. A second one on the same element gives the move up. This also mends the lost release of a mouse noted further up.
- Also: Show all goes by one zoom; a half's own size survives maximising; zoom buttons are said; pages ignore any held pointer (`desktop-held`); titles reach the dock; turning over only with one window; dot files are found; the keyboard is asked for corrections; one text size for terminals; a page as on a computer ends where it is drawn to end (`.desktop-page`); 44px on any touch screen (`.desktop-finger`); one notice and a **Crashed** list in Activity for a burst; who "came last"; programs named by their line; `inSight` in `place.js` keeps an edge of every window; `pressed` from a page is heard.
- Left as they were, because other parts have to do it:
  - **Settings** (`parts/settings/ais.js`) writes `ais.json` from a `setInterval` of 5 s for ever. It should only look when something has said that it changed.
  - **Starting's build** (the stop for unknown names) should find `var(` in any case of letters, and refuse one whose name isn't written out, such as `var(--${n})`.
- Left as the pages say: a pinch that begins on a window doesn't zoom the desktop (desktop/touch.md, firm).
- Tried: the unit tests, and Desktop's own code with `test/stand-ins.js` in a pretend page made in node, without layout, real touches or a real browser. The `*.browser.js` tests weren't run (no Playwright, esbuild or xterm.js); `sizes.browser.js` was edited for where the text size is kept. The CSS for the 44px, the clipping of a nearer page, and pages ignoring the pointer weren't seen anywhere. Some browser tests may press different things at one spot faster than `presses.js` allows.

## Changed on 28 December 2026: saying that Automatic changed the view

- Cause: nothing told anybody; the line was new. `measure` in `index.js` now knows whether somebody asked for the view (`layout`, the button, another tab), and `tell` in `views.js` says it when Automatic did it alone. What has been said is `told` in `harbour-os-3-desktop`.
- **Two fingers on a page** (desktop.md, "pinch, to zoom") stay as they were: desktop/touch.md gives them to the page. See `lines.json`, line 4.
- For Settings, and parts.md: `layout` tells nobody of a change. If Settings is open when **Back to … view** is pressed, its View still marks Automatic until it is drawn again. `layout` should have a way to hear of changes, and `parts/settings/view.js` should use it.
- Tried in Playwright's Chromium with `test/stand-ins.js`, native modules instead of esbuild and a stand-in for xterm.js, so no real parts, terminal or device. `views.browser.js`, `desktop.browser.js` and `sizes.browser.js` run that way: 3 of 12, 8 of 25 and 4 of 6 fail, the same ones as with the code from before; why wasn't looked into. The new test in `views.browser.js` passes. `keyboard.browser.js` needs the real xterm.js and wasn't run.


## Changed on 28 December 2026: notices on the home screen, and addresses of pages

- **A notice lay over the apps.** Nothing told the home screen how high the notices were. Now they stand at its top, and `makeWay` in `views.js` moves field and apps down by their height.
- **The notice about the view stayed**, because any notice with a button did. It is `brief` now, and `views.hush` is called where something is opened.
- **Addresses** (`pages.js`): the path was kept on the page's object, under its window. It went with the page when the port closed, and went along when the page took another port. Now it is `kept` per program and port, and emptied when the program ends.
- From the same cause: with a `#` in the address, **Load the page again** only moved within the page. The frame is emptied first (`fresh`).
- **Two fingers on a page** were left: the pages now say what Desktop does.
- Seen in the code and not changed: a program that asks to open a port whose window the person has closed gets nothing, because `asked` waits for a port that is there already. And a question above the bar covers the last apps of a long home screen.
- Tried in Playwright's headless Chromium over its debugging protocol, with `test/stand-ins.js`, native modules and a stand-in for xterm.js, and `test/address.test.js`. The `*.browser.js` tests weren't run (no Playwright or esbuild packages), and no real parts, Canon, device or screen reader.

## Changed on 28 December 2026: a page that is on its way goes first

- Cause: `arrived` (`pages.js`) loaded the bare address into the pressed page's frame the moment it saw the new port. Now the window waits (`page.coming`). `load` comes only if the page stayed.
- "Gone" is: the page says it is on the new port, or something new arrives in the frame and says within 1 s nothing of being on the old one. A page that reloads itself, or changes its title, has stayed. That also mends the older mistake that such a reload just as the port opened counted as going.
- From the same cause: the old port closing took the page away while it was on its way; and **Open** or a link for a port that was waited for made a second window with the bare address.
- **Still so**: a terminal's program gets its pages looked at 0.5 s late. **Open** for the port in that half second makes a window of its own, which closes when the page gets there.
- A new server that takes longer than 2 s to answer is still loaded over, as the page says. The desktop can't see that a frame is leaving. Controls' script knows (`beforeunload`) and doesn't tell.
- **Load the page again** after a page has gone by itself gives the bare address, without its `#`: the desktop never learns it. Controls would have to tell the whole address with `loaded`. As before.
- Tried: the unit tests (`test/coming.test.js` is new), and in Playwright's headless Chromium over its debugging protocol with `test/stand-ins.js`, the real page script and Controls' `pages.js` from `parts/`, and a stand-in for xterm.js. The `*.browser.js` tests weren't run (no Playwright or esbuild packages). No real Canon, Programs, runtime or device.

## Changed on 29 December 2026: words for saving, and questions above the bar

- **Words of its own** (`dock.js`, `saving.js`): the mark, its tooltip and the panel made their own words from `saved` and `typed`, so the panel said "Saved in this browser" while a save was under way. All of it, and the notice about packages, is `files.state().words` now. An open panel is drawn again at each change, whatever the state (before, only while `not saved`).
- **A question covered what was under it** (`notices.js`, `views.js`): the things above the bar are laid over the screen, and only notices on the home screen and with the keyboard up told anybody how much they take. Now `makeRoom` also says what questions take at the bottom (`below`): the home screen, Open and the windows end above it.
- With the keyboard up the questions were put at the bottom, over the line being typed. They stand under the notices now.
- The panel now opens with the keyboard on the first button that can be seen (`popup.js`).
- **For Files:** `words.sentence` has to say what files.md and files/room.md ask for: when the last save was, that the last good one is still whole, what closing the tab would lose, and where everything is saved. Desktop no longer says these itself.
- **For Settings** (`parts/settings/words.js`, `savedness`) and **Controls**: parts.md says they show `words` and have none of their own. Settings has its own. Not changed here.
- Left: notices lie over the bottom of a window or of Open until they go. The pages only ask for room on the home screen and above a question.
- Tried: the unit tests, and headless Chrome over its debugging protocol with `test/stand-ins.js`, native modules and a stand-in for xterm.js. The changed and new steps of `desktop.browser.js` and `views.browser.js` were replayed that way; the test files themselves weren't run (no Playwright or esbuild packages). No real Files, parts, phone, keyboard or screen reader.

## Changed on 29 December 2026: closing a page with typed text, slow pages, the line between two

- **Close** (`index.js` `close`, `pages.js` `askToLeave`). Cause: the frame was taken out of the document, which asks a page nothing. Now it is first sent to `about:blank`; a page with `beforeunload` that somebody has been at gets the browser's question, and the window closes when the frame has left. Stay is never heard of, so nothing has to be undone. What was decided is in `decided.jsonl`.
  - A frozen page that has a `beforeunload` handler never leaves, so Close does nothing to it (seen for 14 s). Stop in Activity ends it. Nothing tells a frozen page from one whose question waits.
  - Still ask nothing, and weren't changed: **Start again** and uninstalling take a page away with what was typed in it.
  - After Stay, Controls' page script counts the page as busy for up to 30 s (`goingSince`), though it stayed. Controls should forget that when the page is still there.
- **20 seconds** (`pages.js` `expect`): a page that the desktop asked for and of which nothing has come offers **Load the page again**.
- **The `#`**: an address announced with a `#` lost it (`new URL('', address)`). Load the page again also judged by the address of the port before.
- **Line between two** (`views.js` `placeLine`): it ran on under a waiting question.
- **For Controls (and parts.md):** a slow page that goes by itself is still loaded over after 2 s, and after it has gone its `#` isn't known. Controls' script should tell the desktop through `onPage`, as soon as a page starts to leave (`beforeunload`, `navigate`), that it is going, and with `loaded` the whole address, not only the origin. parts.md has no kind for the first and says origin for the second, so both pages change. Desktop would then wait for one that is going, and keep the whole address.
- Tried: the 31 unit tests, and Playwright's headless Chromium over its debugging protocol with `test/stand-ins.js` (each port given an origin of its own), Controls' page script and `pages.js` from `parts/`, and a stand-in for xterm.js. The `*.browser.js` tests weren't run or extended (no Playwright or esbuild packages). No Safari, Firefox, phone, screen reader, or real Programs, runtime or Controls actions.

## 30 December 2026: Keep as an app

- The menu of a window, the command list and a notice call `os.apps.keepForm`, where `os.apps.canKeep(program)` says so. The notice comes once in a workspace, which the value `desktop-keep-offered` remembers.
- "A slow page is asked for twice" was partly the runtime: before it says that a port has opened, it asks for `/` once itself.
