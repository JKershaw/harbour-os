Start: node --test test/records.test.js
Packs: node, storage

# Records: notes

`index.js` holds the records, `copy.js` the read-only copies, `ids.js` the numbering, `activity.js` the rules for Activity.
No screen, no actions, no packages, no `begin()`.
The fields of the records are in `things/records.md`. Records holds whatever it is given and checks no field.

Tests: `node --test test/records.test.js` and `node test/records.browser.js`.

## Decided where the pages were silent

- Ids are a letter and a number (`p3`, `w4`), from one count. Apps keep the ids Apps gives them.
- The highest number is also kept in `localStorage['harbour-os-3-records']`. `last` in the snapshot is not enough for
  "not even after a reload": a tab can close before the save.
- `add` with an id that is there fails (`failed`). `remove` of what isn't there does nothing. An unknown kind fails (`bad_input`).
- A listener that changes the same record again: those still waiting hear only the newer state, never the older one after it.
  A listener that throws is logged, and the others still hear.
- Activity: only errors inside pages (same text, same app) and requests that got no answer (`site`: same text, app and site)
  are folded into one line. The line moves to the newest end with the new time. Two equal actions are two lines. A line is cut at 2,000 characters, after secrets are covered. `log` gives the line.
- `load` gives programs `pages: []` and windows `loaded: false, errors: []`, turns anything that claims to be alive into
  `stopped`, drops questions and extra pages' windows, and tells listeners of each difference once all of it is in.
  The file may be somebody else's `.zip`.
- `snapshot` also leaves out a main window whose program has no record.
- A program saved as `stopped` because it was alive loses `exit` and `why`. `since` and `asked` stay as they were.

## Not right or not tried

- Activity takes lines of the type `file` (an app handed out a file). Each is a line of its own. In the Desktop that was
  there to read, nothing logs them yet and Activity has no filter for them.
- `parts.md` says Starting calls every `begin()`. Records has none, so Starting has to do without it here.
- `node test/records.browser.js` was not run after the `file` change: there was no Playwright.

- Secrets are covered only as they are logged. A key that becomes known later stays readable in older lines of Activity,
  unless whoever shows them calls `hide` again.
- Tried with the real Apps (`setUp`, `change`, uninstall, a built-in put back, save and load), with stand-ins for the runtime,
  screen and permissions. The other parts only as stand-ins. Nothing on screen: the Store was not drawn.
