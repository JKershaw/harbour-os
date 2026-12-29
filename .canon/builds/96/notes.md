Start: npm install && node server.js
Packs: plain-javascript, plain-words

# Doom

The `doom` part: the app's folder. It listens on `PORT` (3000 if unset) and saves into `DATA_DIR`, or `data/` here.
`npm test` runs the quick tests, `npm run test:browser` plays it in the full Chromium, by keys and by touch (needs Playwright 1.63.0; its small headless browser didn't give the page the mouse).

Packs: both are named by `harbour-os.md`. It also names `through-a-relay`, which this part has no use for. I chose none myself.

## Decisions the rest rests on

- The package is left as it is. Our page starts its engine with our own two config files.
- The engine hears nothing from the browser. The page translates keys and thumbs and passes them on, and writes turning into the engine's memory.
- The page reads and sets a few places in the engine's memory (`page/engine.js`): in a level, menu open, alive, start a game, save. The addresses hold for tizendoom 0.1.6 only, and I found them by taking the engine apart. **Another version needs them found again.**
- At a question or message in the game's menus the thumbs' menu button sends Esc, not Backspace, which the engine ignores there. `page/engine.js` reads that from one more place in memory.
- Going on where one left it is the game's own saving, into an eighth place that its menu doesn't show.
- The page wraps the browser's clock and sound, so that the game can stand still, or go slower, without leaping.

What I decided that somebody would notice is in `decided.jsonl`.

## Not true

- **No music.** The engine freezes the page with it on (tried again). The page allows that ("if the engine can play it here").

## Not tried

- Only headless Chromium, with made touches and mouse movements. No real phone, finger, mouse or speaker, no Firefox or Safari.
- Not inside Harbour OS or WebContainers, so neither Install from the Store nor the desktop's frame. The mouse needs the desktop's frame to allow pointer lock.
- Whether a browser holds sound back until the first press: the headless one doesn't.
- Moving on to a second level, the end of the episode, and coming back from either.
- A tab that the browser throws away without warning loses up to 15 seconds.

## In the pages

- "Fits any window from 320 by 320" and "the controls lie over the picture only where there is no room beside it": at small or nearly square sizes there is no room, so the buttons cover part of the view. They stay above the bar with health and ammunition.
