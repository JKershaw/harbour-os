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

## What another part should do (nothing was changed for it here)
- **Starting** (`build.js`, `stackPage`): it removes the first `<meta name="description">` after putting `head.html` in,
  which is Stack's. So `/stack` carries the desktop's description; `og:description` is right. It should remove the
  page's own before putting the head in. Line 9 is therefore left open.
- **Desktop**: there is no call that opens the app list, so Stack presses Ctrl+K with a made key event. Desktop must
  take it (or offer a call). On a phone or tablet Stack asks `arrange` for `size: 'minimised'`; Desktop should take
  that as going home. If it refuses, Stack uses the browser's Back, when opening the window added a step.
- **Desktop**: `view` with `window` is relied on if Stack's window was left out of sight.

## What the pages left open or got wrong
- The drawing puts "phone" at 640px and hides the middle button there; views.md says under 600px (or under 450 high).
  views.md, and the chosen view, were followed. Tablets count as phones.
- Type sizes follow the window's width (cqw), also the headline, where the drawing uses the browser's.
- The fonts arrive with the desktop's style file; until then the system's letters show.
- "Look around" is a link to `/`, so that it does something without scripts.

## Not seen, or not working
- Line 9, see above.
- Tried only in headless Chromium, with stand-ins for Desktop, Controls, Files and the rest: not with the real Desktop,
  not on a real phone, not with letters twice as large, not on a real `stack.harbour.cat`.
- The stand-in Desktop's `view` doesn't move, so bringing an out-of-sight window into view was not seen.
- Programs that come back after `ready` might come in front of Stack; not seen either way.
