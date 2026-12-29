Start: node try/start.js
Packs: plain-javascript, plain-words, static-page, phone, ships-log

This folder is the part `stack`. `try/start.js` puts a Harbour OS together (finished Starting from `../starting` or
`../parts/starting`, stand-ins for the rest, a pretend engine), builds it and serves it on `PORT`; the page is `/stack`.
The first build fetches npm packages. It builds into `DATA_DIR` if that is named, else into a temporary folder.
Tests: `node --test test/page.test.js`; `node --test test/page.browser.js` needs Playwright 1.63.0.

## Packs
Named by the pages: plain-javascript, plain-words. Chosen: static-page (words are in the HTML), phone, and ships-log only
for its Inter font (the drawing's letters, so nothing is fetched from Google). Its look was not used.
Not used here: node-in-a-tab and through-a-relay, which belong to other parts.

## The decisions everything rests on
- `page.html` is the drawing's words and structure with `stack-` classes; `page.css` its styles under `#stack-page`.
- `page.js` alone makes buttons, movement and ship work before any desktop; `index.js` takes over once Starting is ready.
- At /stack the window is opened behind the page as soon as the desktop is ready, at the drawing's place if new. The
  page moves into it only when put away or made a window.

## What another part does for it
- **Starting** (`build.js`, `stackPage`) puts the title and description of `head.html` in place of its own.
- **Desktop**'s `home()` opens the app list, and on a phone or tablet leads to the home screen.
- **Desktop**: `view` with `window` is relied on if Stack's window was left out of sight.

## What the pages left open or got wrong
- The drawing puts "phone" at 640px and hides the middle button there; views.md says under 600px (or under 450 high).
  views.md, and the chosen view, were followed. Tablets count as phones.
- Type sizes follow the window's width (cqw), also the headline, where the drawing uses the browser's.
- The fonts arrive with the desktop's style file; until then the system's letters show.
- `interactivity: inert` keeps the keyboard off the desktop behind the page. Browsers that don't know it yet leave it open.
- "Look around" is a link to `/`, so that it does something without scripts.

## Not seen, or not working
- Tried in headless Chromium, with stand-ins and with the real parts: not on a real phone, not with letters twice as large, not on a real `stack.harbour.cat`.
- The stand-in Desktop's `view` doesn't move, so bringing an out-of-sight window into view was not seen.
- Programs that come back after `ready` might come in front of Stack; not seen either way.
