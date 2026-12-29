# Doom

The first episode of the game from 1993, for a louder kind of break.

- It is the real game, with the nine levels that were always free. It opens on the game's own title, and one press starts it.
- **Neither the engine nor the levels are ours,** and Harbour OS doesn't carry them. Installing it fetches the npm package `@nicejsisverycool/tizendoom`, version 0.1.6, 2.8 MB, and changes nothing in it. The package says ISC, but the engine in it is Chocolate Doom, under the GPL 2, and the levels are id Software's shareware, which may be passed on unchanged and for nothing.
- The app's page in the Store says who made what, and under which licence. What we make around the engine is under the GPL 2 as well, with the licence in its folder.
- It isn't there from the start. [The Store's list](list.md) has it, under "For a break".

## Playing

- The picture is as large as fits, never stretched, with sharp points, and black around it. It fits any window from 320 by 320.
- **With keys,** W, A, S and D or the arrows to walk, with ← and → to turn, the space bar to fire, E or Enter to open, Shift to run, 1 to 7 for the weapons, Tab for the map and Esc for the menu. The mouse turns and fires too, once somebody has clicked into the picture, and Esc gives it back.
- Nothing in the game is on Ctrl or Alt. Ctrl and W together would close the tab, in the middle of a fight. These keys are firm.
- **With two thumbs,** on anything without a mouse. Wherever the left thumb comes down, a stick appears under it: up and down walk, to the sides steps aside. Moving the right thumb turns. **Fire** is large and lies under the right thumb, and somebody who holds it can go on turning. **Open**, the next weapon, the map and the menu are smaller, round about it.
- The same controls get through the game's menus: the stick chooses, **Fire** takes it, and the menu button goes back.
- Upright, the picture is at the top and the controls have the room below it. Sideways, the picture has the whole height, and the controls lie to its left and right, over it only where there is no room beside it. Nothing lies under a finger that has to be seen.
- Two or three things can be held at once. A finger that slides off a button, a call or another window lets go of everything, so that nobody runs on by themselves.
- The first time, the names of the controls are shown until each was used once.
- It has its sounds, and its music if the engine can play it here. A button turns them off, and that is remembered. Sound begins with the first press, because browsers don't allow it before.

## Going on where one left it

- Whoever comes back is where they were, at most a minute earlier, with the same weapons and health, without a question. That goes for closing the window, for a reload, for a phone that put the tab away, and for another day. It never saves somebody who has just died.
- The game's own menu saves and loads as it always did, in its six places, and what goes on by itself never writes over one of these.
- All of it is in files in the app's own folder, so it goes along with the workspace, and is deleted with the app's data.
- While nobody can see it, the game stands still and is silent.

## How it is made

- It is an ordinary [app](../apps.md): a folder with a `package.json`, that one package, and a small server that reads its port from `PORT`. The server gives out the page, the engine's files as they are, and what was saved.
- The page is ours. The package has one too, but it fetches a font from elsewhere, prints its log over the picture, and knows no touch.
- It runs smoothly, 35 pictures a second, as the game was made. On a computer that can't keep up, the game gets slower, and a window beside it can still be moved and typed into.
- If the engine can't start, one sentence says why, with **Try again**.
