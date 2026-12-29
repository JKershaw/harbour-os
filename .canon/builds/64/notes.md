Start: npm install && node server.js
Packs: plain-javascript, plain-words

# Doom

The `doom` part: the app's folder. It listens on `PORT` (3000 if unset) and saves into `DATA_DIR`, or `data/` here.
`npm test` runs the quick tests, `npm run test:browser` plays it in Chromium (needs Playwright).

Packs: both are named by `harbour-os.md`. It also names `through-a-relay`, which this part has no use for. I chose none myself.

## Decisions the rest rests on

- The package is left as it is. Our page starts its engine with our own two config files.
- The engine hears nothing from the browser. The page translates keys and thumbs and passes them on, and writes turning into the engine's memory.
- The page reads and sets a few places in the engine's memory (`page/engine.js`): in a level, menu open, alive, start a game, save. The addresses hold for tizendoom 0.1.6 only, and I found them by taking the engine apart. **Another version needs them found again.**
- Going on where one left it is the game's own saving, into an eighth place that its menu doesn't show.
- The page wraps the browser's clock and sound, so that the game can stand still, or go slower, without leaping.

What I decided that somebody would notice is in `decided.jsonl`.

## Not true

- **Doom is not in the Store's list** (line 5). The finished Apps part has no entry for it and was not mine to change. Apps needs:
  - an entry in `list.js`, id `doom`, under a fifth group "For a break" with Sheep (the list has four groups, so Sheep's group is missing too),
  - a way to write this folder (`package.json`, `server.js`, `icon.svg`, `LICENSE`, `page/`) and then run `npm install` in it, as apps.md says for Install,
  - Starting, or whoever builds, to serve the folder, as it does Sheep at `/sheep-app/`. `parts.md` says nothing of Doom there.
- **No music.** The engine froze the page with it on. The page allows that ("if the engine can play it here").

## Not tried

- Only headless Chromium, with made touches and mouse movements. No real phone, finger, mouse or speaker, no Firefox or Safari.
- Not inside Harbour OS or WebContainers. The mouse needs the desktop's frame to allow pointer lock.
- Whether a browser holds sound back until the first press: the headless one doesn't.
- Moving on to a second level, the end of the episode, and coming back from either.
- A tab that the browser throws away without warning loses up to 15 seconds.

## In the pages

- `parts.md` lists Doom as a part, but the finished Apps part was made without it.
- "Fits any window from 320 by 320" and "the controls lie over the picture only where there is no room beside it": at small or nearly square sizes there is no room, so the buttons cover part of the view. They stay above the bar with health and ammunition.
