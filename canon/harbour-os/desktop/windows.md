# Windows

A window has a title bar, and under it whatever it shows.

- The title bar is 32px high (44px on a phone or a tablet, where [the views](views.md) say what is in it). The title is on the left. On the right, as thin line icons, are: load the page again, show the terminal, minimise, maximise, close. The first two are there only when the window has a page.
- A new window is 640 by 480 unless its app asks for another size, and always fits the tab with 20px to spare. The smallest is 200 by 150.
- **On a phone and a tablet** there is one in front at a time, or two on a wide tablet, and [the views](views.md) say how they are laid out. None can be moved, sized or made smaller there, so a title bar has no button for that. For all of them:
  - A page that comes up when somebody has gone on to something else stays behind.
  - A page whose window is out of sight, here or minimised, can notice it as pages do, with an `IntersectionObserver`. So a game can rest.
  - The phone's keyboard comes up by itself only for Terminal, and nothing that is being typed into lies under it.
- It opens in the part of the desktop that the person can see, as near to its middle as there is room without covering another window. If there is no such room, it opens in the middle.
- An extra page opens beside its program's main window, without covering it if there is room. The desktop may slide a little to make both fit, and the extra page may be narrower than usual, down to 480px. That is enough on a laptop that is 1280 wide.
- If a new window of any kind would cover 60% or more of another one, that one slides 30px away, upward and to a side that isn't always the same, or another way if there's no room. So an edge stays visible, like papers on a table, as long as there is room for that.
- The [Assistant](../controls/assistant.md)'s window stands at the right, and nothing opens over it as long as the tab is at least 900px wide. The part next to it is then the part that can be seen, for everything that opens.
- Two windows that don't fit there side by side lie over each other instead, with the title bar of the lower one in sight. The person can still put any window anywhere.
- Drag the title bar to move a window, and an edge or a corner to size it. Double-click the title bar to maximise it or put it back.
- The edges you can grab are 8px wide for a mouse and 16px for a finger, measured on the screen whatever the zoom. While a terminal is in front, a mouse can grab only the corners, so that selecting text doesn't size the window.
- A maximised window fills the space above the dock, and goes on filling it when the tab changes size or the desktop moves.
- A click anywhere in a window brings it to the front, and the click also does its job inside.
- Closing a program's main window stops the program, without asking first, unless somebody has typed something into its page that the page itself says would be lost, as pages do with `beforeunload`. Then it asks once. The window goes at once and stays closed. If the program can't be stopped, a notice says so, as [Programs](../programs.md) says. If the program had ended already, closing just clears it away.
- Everything can be done from the keyboard: see the command list in [Dock](dock.md).
- A screen lays itself out by the width of its window, not of the browser.
- The browser tab's title is the front window's title, then the workspace's name if there are several, then "Harbour OS", with dots between them: "Notes · Garden · Harbour OS".

## Larger and smaller

What is in a window can be made larger or smaller, apart from the zoom of the whole desktop.

- **Smaller**, the size as a figure, and **Larger** stand behind the three dots of the title bar on a phone and a tablet. In the view called Desktop they are in the menu that a press with the right button on the title bar opens.
- In every view they are in the [command list](dock.md#the-command-list), for the window in front. Pressing the figure goes back to where it started.
- For a page the steps are 50, 67, 80, 90, 100, 110, 125, 150 and 200%. The page is laid out again in the room that it then has, as when one zooms in a browser, and isn't just a stretched picture. For a terminal it's the size of the text.
- **As on a computer**, in the same place, is for pages on a phone or a tablet. The page is laid out as if its window were 1280 wide, and shown small enough to fit. Pressing it again goes back.
- **Larger** then brings it closer without laying it out again, and one finger moves it. Two fingers on a page go on doing what [the table](touch.md) says.
- All of this is remembered for each app and for this device, also after a reload, and each window of the app opens that way. The browser's own zoom isn't touched.

## Pages in windows

A page inside a window has rules of its own. These are firm.

- A page is never taken out of the document or moved inside it, because that reloads it and loses the person's work. The order of windows is a number, not their order in the document.
- Minimised windows are hidden, not removed, and with `display: none`, because that is how the page inside learns that nobody sees it and stops drawing.
- A page swallows every movement of the pointer. While something is being dragged, all pages ignore the pointer.
- A page has a real address of its own on another site. The desktop can't look inside it, except through the small script described in [Controls](../controls.md).
- The menu of a window whose program can be [kept as an app](../apps.md#keeping-what-runs) has **Keep as an app…**, and so has the command list while that window is in front.
- A page that is still on its way isn't loaded a second time because its server is slow. Only when nothing at all has come for 20 seconds does its window offer **Load the page again**, which keeps the whole address, with what stands behind the `#`.
- The address that a page was opened with is kept whole, with its path and what stands behind the `#`, for as long as its program runs. When the page has to be made again, because its port closed and opened or was announced twice, it gets that same address. So a program that hands its page a secret word in the address isn't asked for it a second time.
- An address belongs to one port of one program. When another page takes its place in the window, that one never gets the path or the `#` of the one before.
- **A page that is on its way goes first.** When a program opens another port soon after somebody pressed something in its page, that page often goes there by itself, with a secret word in the address that nobody else knows. So the desktop waits up to 2 seconds for it. If the page goes, its window counts as showing the new port, and the desktop loads nothing. Only if it stays where it was does the desktop open the new port in that window.
- Only programs' pages go in windows. Any other address opens in a new browser tab, because most sites refuse to be shown inside another page.
