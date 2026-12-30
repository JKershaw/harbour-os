# Files

Every workspace has a home folder, `/home/me`. Everything in it is still there after a reload.

- Everything means everything: hidden files, packages in `node_modules`, folders called `build`. Only when [there isn't room for everything](files/room.md#when-there-isnt-room-for-everything) do packages wait, and that is said.
- Nothing is left out quietly, except `/home/me/.harbour-os`, which holds the system's own commands and is made afresh at every start. `/home/me/.harbour` belongs to an app, which keeps its data there.
- Saving happens by itself. What was changed in a few small files is safe a second later, also while somebody goes on writing, so a reload loses the last second at most, or as much as the next line says.
- **One's own work never waits for packages, or for the code of an app.** When folders that [can be fetched again](files/room.md#when-there-isnt-room-for-everything) have changed as well, as after installing or updating something, everything else is saved first and whole, and they come in a save after it.
- A save that takes longer than three seconds says how far it is: "saving, 40 of 75 MB", or what it is doing where the total isn't known. What was changed meanwhile isn't called saved.
- **"Can I close this tab?" always has an answer.** While something is being saved, whatever says so also says whether everything of one's own is safe already and only packages are on their way, or since when it isn't. That it is saved in this browser is said only when it is.
- After a save that took long, the next one waits ten times as long as it took, up to 15 seconds, so that a program that never stops writing doesn't slow everything down.
- The tab being hidden is a reason to save at once. A change that arrives during a save causes another one.
- Large projects are ordinary. A workspace with 500 MB of packages is saved and comes back, and in it a change to one small file is saved as quickly as in an empty one.
- What any version since 26 December 2026 has saved is brought back, with everything in it.
- Work that was saved while WebContainers were the runtime is brought back too. The version before this one can't read what this one saves, so the first time, a copy of the workspace stays as it was, called `NAME (before the new runtime)`. The version before opens it like any other, and here it can be deleted. If there is no room for it, a notice says so.
- A small mark at the end of the dock, or in a phone's bar, says how it stands: the first of these that fits is "not saved", "1 file to save", "saving", "saved without packages" and "saved". Pressing it says that in a sentence, with when the last save was. If all is saved, it says where: "Saved in this browser, on this computer. To go on somewhere else, take a copy with you", with a button that leads to [the copies](files/copies.md).
- "1 file to save", or how many, means that something was typed into a file and nobody has saved it. Pressing it goes to that file.
- There is one account of this and not several. The mark, what it says when it is pressed, Settings with its list of workspaces, the copies, `status` and `about` all take it from the same place, and never say different things at the same moment.
- If a save fails, the mark says [what isn't saved and why](files/room.md#when-something-isnt-saved).
- A save is swapped in whole, all its pieces at the same moment. If the tab closes halfway through one, the save before it is still there.
- `/tmp` works, and is empty after a reload.

## Coming back

- The files, the apps, the windows with their places and sizes, and the position and zoom of the desktop all come back. While they do, no window pushes another one aside.
- Programs are started again. They don't carry on from where they were, and what their terminals said is gone.
- **A line that was given to `run`** is run again only if that line itself was still running and was serving a page, because it may be something that mustn't happen twice. One that has ended isn't, also if a program that it left behind serves a page. Otherwise its window comes back with **Start again**.
- If the line has ended, it is never run again, also when something that it left in the background was serving a page. That isn't started either. Whoever needs it starts it. Programs hears from the runtime's `itself` that a line has ended.
- A line that was typed is never run again: a terminal comes back as a fresh shell.
- The window of an extra page opens again, in the place and size it had, when its program serves that page.
- What comes back is what the person had open, not what happened to be alive. An app that had crashed or finished keeps its window, with a **Start again** button.
- All the windows appear first. Then the programs start, without waiting for one another. If one fails, the others carry on.
- Nothing is saved until everything is back, so that a half-restored desktop never replaces a good one. If a program takes longer than two minutes to come back, saving begins without it.
- A program's settings, port and address are never part of what is saved about the open windows. They are worked out again.
- The browser can delete all of this if the person clears its data, or by itself when the disk is nearly full. The Welcome screen says that it lives only here.
- So ask the browser once, after the first real work, to keep it, with `navigator.storage.persist()`, and say in Settings whether it agreed.

## One tab at a time

The runtime would happily run twice, but the second save would wipe out the first.

- So a second tab with the same workspace says that it is open in another tab of this browser, and offers three things: **Take over here**, **Open another workspace**, which gives [the list](settings/workspaces.md), and **New workspace**. Nothing is open there yet, so closing it loses nothing, and whoever asks is told so.
- After **Take over here** the first tab answers at once, stops its programs, saves, lets go and says so.
- If it gives no answer within 5 seconds, the second offers **Take over anyway**. From then on nothing the first one does can be saved, even if it wakes up. Then it says so, and which changes are lost, and not that it saved them.
- Two tabs can have two different workspaces open.

## Opens into

- [Room](files/room.md): what happens when there isn't any left, or when a save fails.
- [Copies](files/copies.md): taking a workspace with you, and bringing it back.
- [The Files screen](files/screen.md): looking at files and changing them.
