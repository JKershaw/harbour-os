# Phone, tablet and desktop

The same computer, laid out for what somebody holds. On a phone it feels like a phone and on a tablet like a tablet, and on both the desktop is one choice away. Only the layout differs: the files, the apps, the programs and the records are the same, and changing the view stops nothing and loads no page again.

## Which one

- **View** in [Settings](../settings.md) offers Automatic, Phone, Tablet and Desktop. It is kept for this device, and not in the workspace, because the same workspace is opened on several.
- **Automatic** goes by two things: whether the main way of pointing is a finger (`pointer: coarse`), and how wide and high the tab is.
  - Under 600px wide or under 450px high it is Phone, with a finger or without, because nothing else fits.
  - With a finger and more room than that, it is Tablet.
  - Everything else is Desktop. So a small window on a laptop never turns into a tablet.
- When the tab is turned or changes size, the view follows. While the phone's keyboard is up, only the width counts, so that typing never changes the view.
- When Automatic changes the view by itself, a notice says so once, and where everything is now: "This is the phone view now. Home has all your apps and the Store." It has a button that goes back and stays with that view. It goes away by itself after 8 seconds, although it has a button, and at once when something is opened.
- What was in front stays in front. Coming back to Desktop, each window has the place and the size that it had there. One that was opened in another view gets them as if it were opened then.

## The home screen

Phone and Tablet begin with it. It is what the desktop's surface is in the other view: what is behind every app, and never a window.

- The apps stand in a grid, with their name under them, in the order of the [app list](dock.md#the-app-list): first the apps, and then the screens. If they don't all fit, the grid moves up and down.
- There are four in a row on a phone held upright, six on one held sideways or on a tablet held upright, and eight on a tablet held sideways. The icons are 60px, and what a finger can press is the whole field with the name.
- Above the grid is one field, **Find an app, a file or a command**, which is the [command list](dock.md#the-command-list). The keyboard stays away until somebody touches it.
- An app that is running has a green dot beside its name, a crashed one a red dot, and one that waits for an answer an amber one. If several programs of one app are running, a small number says how many.
- Pressing an app opens it, or goes back to it if it is open.
- If several of its programs are open, it shows them to choose from, with their titles and **New**. That is how several terminals are told apart, and Terminal shows them as soon as there is one.
- Holding a finger on an app offers what can be done with [an app](../apps.md#what-can-be-done-with-an-app). A window that belongs to no app in the grid, such as one that [a program opened](../programs/opens-another.md), stands after the apps under **Also open**, with its title.
- After a reload it comes up with what was in front before. On the first visit Welcome is in front.

## One app at a time

- On a phone an app fills everything above the bar at the bottom. Its own title bar is 44px, with the title and one button with three dots. That has in words what the desktop has as icons: load the page again, show the terminal or the page, start again, close. Beside them is [how large](windows.md#larger-and-smaller) it is shown.
- An app comes up from the place of its icon in 0.25 seconds, and going home sends it back there. With less movement asked for, it is there at once.
- The bar at the bottom takes the place of the dock. It is 48px high, and has three buttons in words and icons: **Home**, **Open**, with the number of windows that are open, and the state of saving, which leads where it always does. It gives way while the phone's keyboard is up.
- **Open** shows all the open windows as cards, the one used last first and in sight, wherever the row was left before, each with its title and a picture or, if there is none, its icon. It takes the place of Show all.
- Pressing a card goes to it. Its cross closes it, and so does pushing the card up. After the last one the home screen is there.
- **Back.** The browser's own way back, which on many phones is a push from the edge of the screen, goes one step back here: from a menu to what it stood over, from Open or an app to the home screen. On the home screen with nothing open over it, it does what it does on every site.
- Every step forward is one entry in the browser's history. A page in a window can add steps of its own there. Then Back goes back inside that page first, as on any site, and after that here.
- Pushing sideways and up on an app belongs to the app and to the phone. We take none of it.

## Two beside each other

On a tablet that is at least 900px wide, two apps can share the screen.

- The three dots of a window have **Put another beside it**. That leads to the home screen, and the next app that is pressed takes the right half. If one is there already, it is exchanged.
- Between them is a line that a finger can drag, to a third, a half or two thirds.
- What was used last has the keyboard, and **Home** sends both away together. Going back to either brings both.
- Closing one gives the other the whole room.
- When the tablet is turned so that there is no room for two, the one used last fills it, and the other is in Open. Turned back, both are there again.

## What stays as it is

- On the home screen a notice never lies over the apps or the field that finds them. They move down for as long as it is there.
- Notices, crashes and questions behave as [Telling you things](telling.md) says, and stand above the bar. A question about a program that isn't in front names it, and leads there. If both are there, the notices stand above the question, and neither covers the other.
- While a question waits there, the window or the home screen ends above it, so that nothing lies under it out of reach.
- While the phone's keyboard is up they stand at the top, right under the title bar, so that they never lie over the line that is being typed.
- The notice that a script is using the desktop stands in the bar, before the saved state, so that it never covers anything. Pressing it says it in full, with **Stop it**.
- On a phone it only names who it is, and the saved state is only its dot meanwhile, which a screen reader still hears in words. While the keyboard is up there is no bar, and the teal outline tells it.
- The keys under the terminal, and how a phone's keyboard behaves, are as [Terminal](terminal.md) says.
- To an AI and to scripts, everything is the same as on the desktop, except what can't be done here, such as moving a window. `status` says which view it is.
