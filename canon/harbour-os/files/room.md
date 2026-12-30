# Room

What happens when this browser has no room left, or something can't be saved for another reason. One's own work comes first, always.

## When there isn't room for everything

What somebody made comes before what can be fetched again. All of this is firm, except for the wording.

- **What can be fetched again** is three things. Everything else is somebody's own: files, notes, settings, what apps have written, the history in `.git`, and the windows.
  - Each folder `node_modules` that has a `package.json` beside it.
  - npm's own store of packages, `/home/me/.npm/_cacache`.
  - **The code of an app** that was installed from npm, from GitHub or from an address, as long as it is as it was when it was installed. In the app's folder, what the app has written since and what somebody has changed is their own. An app from a file or a folder has no other place to come from, so its code is somebody's own too.
- An app's code goes by folders. One in which nothing was changed, added or taken away since installing is left out as a whole. In any other one the folders below it are looked at in the same way, and the files that lie in it directly are saved. `package.json`, `package-lock.json` and what we keep about the app are saved always.
- So a new note is safe in a browser with 20 MB of room, also right after an app of 170 MB from GitHub was installed. **Whatever has been installed, one's own work is saved.**
- When the browser has no room for a save of everything, Harbour OS saves at once without what can be fetched again. So a workspace of 100 MB of packages and one new note is saved in a browser that has room for 20 MB more.
- Both come from one save of the runtime, which gives those folders [apart](../runtime.md#saving). So nothing is written twice, and a save of everything takes no more room than what is in it.
- From then on saves are made that way, and work as quickly as others. One of everything is tried again at the next start, when a folder of packages was deleted, and when somebody presses **Try again**.
- A save that goes on without packages is finished that way, whatever has been moved or deleted meanwhile. Another try with everything is a save of its own, and if there is no room for it either, it isn't repeated until one of those three happens again. An app being put in place after installing it is no reason for one.
- The mark in the dock says "saved without packages", and pressing it says which apps and folders that means, how large they are, and that they are fetched again when they are needed. A notice says it once.
- **An app that is installed and one that is kept are two things.** Right after installing, and on its page in the Store for as long as it is so, stands: "Installed. There is no room to keep it here, so after a reload it is fetched again, 174 MB." What answers an AI's `install` says the same.
- What was saved before stays whole until the smaller save is complete. If even that has no room as long as the earlier one is there, the packages in the earlier one are given up first, and never anything of somebody's own.
- **After coming back,** an app whose packages or code weren't saved is there with its name, its settings and its data. When it is opened, or was open, its window says "Fetching its packages again" or "Fetching it again", with how far it is, and then it starts.
- **It is the very same code.** From GitHub that is the commit that was installed, and not what the project has become since, and from an address the same file, known by its hash. What is fetched is put in only where something is missing, so no file of somebody's own is written over. If it is there no longer, the window says so, offers the newest one, and touches nothing of the app's data.
- Packages are the versions that were there before, as the `package-lock.json` beside them says. If they can't be fetched, the window says why, with **Try again**, and nothing of the app's data is touched.
- In a folder of somebody's own, nothing is fetched by itself. The Files screen says at that folder that its packages weren't saved, with a button **Fetch them**.

## When there is no room to start

The browser can be so full that Harbour OS finds no room even to begin. All of this is firm, except for the wording.

- It gives up packages before it gives up starting: those in the last save go first, one's own files never.
- If that isn't enough, it opens all the same, without saving. Everything that was saved is there to be read and copied, and a notice that stays says that there is no room, that nothing new is saved, and what can be done: **Take a copy**, or make room and **Try again**.
- If it can't even open, the card says that this browser has no room left, and has **Take a copy** beside the button that loads the page again. That gives the last save as a `.zip`, without starting anything.

## When something isn't saved

It can happen that even somebody's own files find no room, or that the browser's storage doesn't work. All of this is firm, except for the wording.

- The screen then says what isn't saved, by name if it is up to five files and otherwise by folder and number.
- It also says when the last good save was, that this one is still whole, and what would be lost if the tab were closed now.
- It stays in sight as long as it is so, as a notice and in the mark in the dock, which says "not saved".
- It has two buttons. **Try again** saves at once. **Download what isn't saved** gives a `.zip` with only the files that are new or different since the last good save.
- As soon as a save succeeds, the notice goes and the mark says so.
- **The reason is the one that happened.** Only when the browser says that there is no more room, as `QuotaExceededError`, does it speak of room. Any other failure is told in its own words.
- **The numbers are those that are known:** how large the workspace is now, and how large it was when it was last saved. What the browser says it allows isn't shown anywhere, because Chrome names up to 10 GB more than there is.
- Closing or reloading the tab while something isn't saved makes the browser ask first.
