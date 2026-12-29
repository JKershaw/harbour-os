Start: node test/serve.js
Packs: plain-javascript, plain-words, phone

# Stack

This folder is `harbour-os/stack/`. The start command serves `/stack` on `PORT` (or 3000) between stand-ins for Starting,
Desktop, Controls, Records and Files (`test/`). **The finished Starting leaves Stack out, so put beside the finished
parts there is no landing page yet.** See below.

Tests: `node --test test/stack.test.js`, and with Playwright installed `node --test test/stack.browser.js`
(run here with 1.66.1, not the 1.63.0 that parts.md names).

`harbour-os.md` names plain-javascript and plain-words. I chose phone. The words are the drawing's, not mine.

## What the rest rests on
- `page.html` is one element with the words in it. Every copy in a window is made from it.
- `page.js` works without the desktop: ship, copying, the two buttons, the movement. `index.js` adds the window.
- The buttons "Open Harbour OS" are links to `/`, so they lead there without a script or when Harbour OS can't run.
- The window is opened when the button is pressed, not before. Stack waits for `starting.state().ready`.

## Starting has to do this (not changed here)
`parts/starting` has nothing about Stack. It should, as parts.md says:
1. Add `stack` to the build's parts, and make and begin it in `main.js`.
2. At `GET /stack`, give the page of `/` with `stack/page.html` first in the body, `stack/page.css` in a style, and
   `stack/page.js` as an ordinary script. Same headers as `/`. (Today: 404, tried.)
3. Send any path on the host `stack.harbour.cat` to `https://os.harbour.cat/stack`. (Today: 404, tried.)
4. Not open Welcome at `/stack`. (Stack's window closes it, through Welcome's own rule, but until then it is there behind.)
5. Give `blocked` in `state()`. (Stack also reads Files' and looks for `.starting-card`, so it manages without.)
6. Draw its ship and line at `/stack` only once the page is a window. (Until then Stack's page covers them.)

## Missing or wrong in the pages
- parts.md gives Starting the element and the style only, so there is no way for the title, description and picture to
  get into the head. I added `head.html` and `ship.png` (1200 by 630). Starting should put the first into the head of
  `/stack` in place of its own title and description, and serve the second at `/stack-ship.png`. Its addresses say
  `os.harbour.cat`, so a server of one's own shares that picture.
- "No version numbers and no counts" against the drawing's firm words: "four tools", "Node 22 or later", "all 8 fields
  won". I kept the drawing's words. "Gives the visitor no tasks" sits uneasily with "Read how any part is meant to work,
  change it, and build your own", which I kept too.
- The drawing sizes its large headings by the browser's width; here they go by the window's, as windows.md says of screens.

## Not tried, or not so
- Line 6 isn't true with the finished Starting. Lines 8 and 9 are true only with a Starting that does the above.
- Never tried with the real Desktop, Controls, Records or Files: only stand-ins. In particular that `open` takes the
  screen `stack`, that `view` and `arrange` answer as I read controls/actions.md, and that the element `draw` gets has
  a height.
- No real phone, no Safari, no letters twice as large (the drawing's sizes are in pixels). Google Fonts were blocked in
  every try, so both mine and the drawing were seen with system fonts.
