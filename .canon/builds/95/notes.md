Start: npm start
Packs: node, storage

# Notes on Sheep

Built from `canon/harbour-os/apps/sheep.md`, with `apps.md`, `look.md`, `touch.md`, `things.md` and the packs.

`npm start` runs it on `PORT` (4321 if there is none). `npm test` is quick; `npm run test:browser` plays it in Chromium in about half a minute.

## What the pages left open, and what was chosen

- **Clock**: it starts at the first whistle, or the first step of a led dog. Before that no sheep goes through the gate.
- **Fields**: eight. More sheep, then a stream with stones to cross on, a stubborn sheep called Moss, wind, two flocks, and all of it together. It gets dark after 2 to 3 minutes. Winning a field opens the next.
- **The view**: 280 by 210, as in the first game, with the pen outside the fence. So the dog can't get into it. In a tall window the picture is turned a quarter, and clockwise stays clockwise.
- **The dogs' numbers** are the page's. "Circles at" grows with a large flock, or the dog would run through it. "Walks up to" is measured to the nearest sheep, and Walk up is slower than running. A dog that lies down frightens sheep from about half as far.
- **The group**: while the dog works it stays with the same sheep and whoever joins them. When all of those are home it chooses at once.
- **Two whistles at once**: the newest counts.
- **Changing dogs**: in the menu, or with the dog at the top. A best day gets the dog that was there when the last sheep went in; one chosen after that doesn't count.
- **Leading**: the dog comes to the mouse after the first press on the field, so that crossing the field to the menu starts nothing. A finger leads while it is down. The three buttons are gone then, because they would do nothing. Changing between whistling and leading starts the round again.
- **Lessons**: only in the first field, until it is won once.
- **Files**: `best-days.json` and `remembered.json` (dog, sound, letters, fields reached), both in the app's folder. They don't come with the app; they are made while playing. One that can't be read is renamed to `.broken`, not written over. A day also keeps its date, which shows when pointing at the time.
- **For an AI or a screen reader**: a line of hidden text says which whistle helps now. A press without an end, from a script, is a whistle of one second. The browser test plays by that text alone.
- **When hidden**, or with the menu open, the round and its clock stand still.

## Where the pages disagree

- `look.md` says "It makes no sounds", `sheep.md` describes sounds. The game has them, because its page is the more exact one. They are on until turned off.
- `touch.md` says nothing else sets `touch-action`. That is about the desktop's own document. In the game's page the field and the three buttons need `none`, or holding them would scroll or be cancelled.

## Tried

- Every field can be won with every dog, by a pretend shepherd who reacts in a third of a second. It needs about 15 to 100 seconds. A person will be slower, so "a minute or two" is a guess until people have played.
- In a real WebContainer (`@webcontainer/api` 1.6.1), in a frame: it serves, plays, writes its files and stops when asked.
- Light and dark, 720 by 628, a phone of 390 by 760 with touch, and 320 by 320.

- 2026-12-27, headless Chrome on a Mac: whistled a first-field round to the end by its hidden text, kept a day, the six keys, R, hidden and out of sight, the sound choice after a reload, leading by arrows, 320×320, 390×760, wide and low. `test:browser` wasn't run then, because Playwright wasn't there.

## Not known, or not done

- Nobody has listened to the sounds. They were only checked not to cause errors.
- Not tried on a real phone, in Safari or in Firefox, or inside Harbour OS itself, which is being made at the same time.
- How hard it feels to a person. The numbers to change are in `public/game/fields.js` and `public/game/dogs.js`.
- Two open games share the files safely, but each shows the other's best days only after it is loaded again or has kept a day itself.

## Held sideways

- In a window at least 480 wide and at most 420 high, the field has the whole height, and the line at the top, the hint and the whistles stand beside it. Below 280 the hint lies on the field, because there is no room for it beside.
- There the field's name has a line of its own, above the menu, dog and sound buttons, so that it isn't cut off.
- It rests with its window minimised, or on a phone behind another one. That needed the desktop to move such a window out of sight.
