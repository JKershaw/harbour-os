# Dock

A bar along the bottom that shows what is open, with a button for opening something else. Phones and tablets have [a home screen and a bar of their own](views.md) in its place.

- It is 56px high with 40px tiles in the middle.
- The first tile is a teal **+**. It opens the app list, and closes it when it is open. It stands still: when tiles come and go, only the others move.
- After it comes one tile for each program and each open screen, in the order they were opened. Tiles come and go by themselves. Nothing can be pinned.
- A tile shows the app's icon. An app without an icon gets one made from its name, and no two apps look alike. Pointing at a tile, or holding a finger on it, shows the title of its window, which is there for screen readers too. That is how several terminals are told apart.
- A running program has a soft green glow, a crashed one a red glow, and one that is waiting for an answer an amber dot.
- Choosing a tile brings its window to the front and into view, wherever it was. If a program has several, it is the one used last.
- If that one is in front already, choosing the tile goes on to its next window, and a program with only one is turned over, from its page to its terminal and back.
- A crashed program's tile does the same. It doesn't restart anything.
- A right click on a tile, or holding a finger on it, gives a small menu: its other windows, **Stop**, **Start again** and **Close**, and below them what can be done with [its app](../apps.md#what-can-be-done-with-an-app).

## The app list

- A small panel just above the dock, 360px wide, always in the same order, so that a finger finds again what it knows: first the apps, as they came, and then the screens. Each entry says in a few words what it is for, the screens as well, such as Files: "Everything that is kept here".
- Typing filters it. On a phone the keyboard stays away until the person touches the search box.
- Choosing an app that is already open goes to its window. If its program has ended there, it starts again in that window. Terminal always opens another one.
- A right click on an app, or holding a finger on it, offers what can be done with [an app](../apps.md#what-can-be-done-with-an-app).

## The command list

Ctrl+K opens the app list from anywhere, with the search box ready, and there it finds more than apps.

- It finds open windows, pages being served, and files, by their names.
- It lists what can be done to the front window: move, size, minimise, maximise, the left or right half, turn over, close. Move and size use the arrow keys, until Enter.
- Text that starts with `>` is run as a command in a new terminal.
