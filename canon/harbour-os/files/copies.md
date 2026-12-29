# Copies

A workspace, or what somebody made in it, as one file on the real computer. It is there to have it back after the browser has lost everything, and to go on somewhere else.

They are made and brought back in [Settings](../settings.md), under **This workspace**.

## Two kinds

- **Everything** is this computer as it is now: all files with their packages, the records of the apps, of the programs that have a window, and of the windows, and the chat with the Assistant. What isn't there at that moment, such as packages that weren't saved, is named as left out.
- **Only your own work** leaves out [what can be fetched again](room.md#when-there-isnt-room-for-everything). Of the apps it has a list with their versions, their settings and their data. Their code is in it only where nobody could fetch it again: an app that was dropped in from a file or a folder, or made here. The chat with the Assistant is in it too.
- Before the download each says, with numbers, what is in it, what is left out, which is packages and not apps, and what has to be connected again afterwards: "Your files, 4 MB. The list of 6 apps with their data. Not in it: their packages, 119 MB, which are fetched again. To connect again: GitHub, and the key of the Assistant."
- **Accounts and keys** are never in either, and the screen says so. It also says that files are taken as they are, and names the files in which it recognises a key that some program wrote there, without showing the key. It recognises the keys that are kept here, and by how they begin those of the services on our list and of GitHub, such as `sk-ant-` or `ghp_`.
- Each is one `.zip` file that a real computer can open too. The records are in `harbour-workspace.json` in it.
- It works with ten thousand files as well as with ten, and says how far it is.

## Bringing one back

- **Bring back** reads either kind, into a new workspace or in place of this one. The second says what will be lost, and asks first.
- First it says what is in the file: which kind, the day on which it was made, the apps, and what has to be connected again.
- With the small one the apps are fetched again by themselves, in the versions that they had, and their data is there. For one from GitHub the commit is written down, and for one from an address a fingerprint of the file. If that very one is gone, the newest is offered, and the window says so. One that can't be fetched is there with its data, and its window says why, with **Try again**.
- The old workspace is kept until the new one is completely in. If the tab is closed halfway, what was half brought back is cleared away at the next start.
- What apps were allowed to do isn't taken from the file, so they ask again. None of its programs starts by itself the first time, because the file may be somebody else's.
- When it is done, one notice lists what still has to be connected, each with a button that leads there.
