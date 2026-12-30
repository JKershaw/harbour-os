# Parts

Where Harbour OS is cut, so that each part can be thrown away and made again by itself. The other pages say what it is. This one says only how the parts fit together, and all of it is firm.

## The parts

Each has a folder in `harbour-os/`, named in small letters. In brackets: its actions.

- **Records**: [What things are](harbour-os/things.md) and its pages
- **Controls**: [Controls](harbour-os/controls.md) and its pages (`about`, `status`, `list`, `look`, `wait`, `use`, `press`, `reload`)
- **Permissions**: [Permissions](harbour-os/permissions.md) (`answer`)
- **Desktop**, with Activity: [Desktop](harbour-os/desktop.md) and its pages (`open`, `close`, `arrange`, `view`, `read_terminal`)
- **Runtime**: [Runtime](harbour-os/runtime.md)
- **Programs**: [Programs](harbour-os/programs.md) and its pages (`run`, `stop`, `start_again`, `type`)
- **Files**: [Files](harbour-os/files.md) and its pages (`read_file`, `write_file`, `delete_file`)
- **Apps**, with Store and Hello: [Apps](harbour-os/apps.md) and its pages, except those of the parts below (`find`, `install`, `uninstall`)
- **Sheep**: [Sheep](harbour-os/apps/sheep.md)
- **Doom**: [Doom](harbour-os/apps/doom.md)
- **Notes**: [Notes](harbour-os/apps/notes.md)
- **Stack**: [Stack](harbour-os/apps/stack.md)
- **Settings**: [Settings](harbour-os/settings.md) and its pages (`change`)
- **Assistant**: [Assistant](harbour-os/controls/assistant.md) and its pages
- **Outside**: [Outside](harbour-os/controls/outside.md)
- **Starting**, with Welcome: [Starting up](harbour-os/starting.md) and its pages
- **Commands**: [Commands](harbour-os/commands.md) and its pages

Made elsewhere than the page suggests:

- Runtime: what [the desktop does for the commands](harbour-os/commands/desktop.md) for every program and about stopping.
- Programs: the queue for typing, and answering [`tmux` and `open`](harbour-os/commands/desktop.md#tmux-and-open-asking-for-a-window), and the folder with [the apps' commands](harbour-os/apps.md#its-commands-work-in-terminal).
- Desktop: what windows do with pages, how long an app has been without its page, `onLink` with its wait, and `onPageError`.
- Permissions: keeping secrets, answering `git`, and with that [GitHub](harbour-os/settings/github.md) and [Sites](harbour-os/settings/sites.md) in Settings.
- Controls: `find` with a `window`. Without one it is Apps'.
- Files: workspaces, their [copies](harbour-os/files/copies.md) and erasing.
- Settings: `ais.json`, from what Apps, Assistant and Outside say.
- Starting: `/llms.txt` and the first lines of the page, and Controls: `about`.

## How they meet

- `index.js` exports `create(os)`, and what it gives, usable right away, is `os.FOLDER`. Starting calls every `create`, then every `begin()`. Only from then on does a part use the others. Sheep, Notes, Doom and Commands have neither. Only Permissions imports from another part: `commands/for-desktop.js`.
- `records`, `desktop`, `hide`, `text`, `state`, and Programs' `start` and `startAgain` answer at once. Await the others.
- What takes a function to call whenever something happens gives one that ends it. Except in Runtime, what fails is an `Error` with a `code` from Controls and a `message` for the person.
- What a part keeps in the browser is called `harbour-os-3-FOLDER`, or after what it is, as `harbour-os-3-look`, `-layout` and `-sites` are. The top of its `index.js` says in what form.

**`records`**

- `all(kind)`, `get(kind, id)`, `add(kind, fields)`, which makes a missing `id`, `change(kind, id, fields)`, `remove(kind, id)`, and `on(fn)`: `fn({ kind, id, record })`, before the change returns, with `null` for removed.
- Records are read-only, and one that isn't there is `undefined`. Changing one that isn't there fails, and so does changing an `id`. A field given as `undefined` goes away, and a change that changes nothing tells nobody.
- `value(name)` and `setValue(name, value)` keep the rest of a workspace, and `on` tells of these too, with `values` as the kind and the name as the `id`.
- `log({ type, text, from, app, program, site })` adds to `activity`. `type` is `program` or `site` (Programs), `page` or `file` (Desktop), `install` (Apps), `question` (Permissions) or `action` (Controls).
- A line of `activity` is `{ id, type, text, at, times, from, app, program, site }`, times are in milliseconds, and `all('activity')` has the oldest first.
- The records are the ones in [Records](harbour-os/things/records.md). `apps` is written by Apps, but `allowed` in it by Permissions and `serves` by Programs. `programs` is written by Programs, `windows` by Desktop, and `questions` by Permissions, but `ticked` by Desktop.
- An app's `icon` is a full path. An app without one has none.
- `snapshot()` and `load(snapshot)` are for Files. A snapshot is `{ apps, programs, windows, activity, values, last }`, each a list of records but `values`, which goes by name, and `last`, which sees to it that no `id` is given twice. It has no questions, extra pages' windows, `loaded` or `errors`.
- Programs with a window are in it without `pages`, those that were alive as `stopped` and the others as they ended, so that a crash comes back as a crash.
- Desktop keeps the places of extra pages in a value of its own, by the `id` of the program's main window.

**`controls`**: `do(name, input, from, { signal })`, `actions` (`{ name, description, input, changes }`, `input` as JSON Schema), `handle(name, fn)`, `onPage(fn)`

- `from` is `{ by, name, mayAnswer, onStop }`. `onStop`, if there is one, is called when the person presses **Stop it**: the Assistant ends its answer then, and Outside its connection. `by` is `person`, `assistant`, `outside` or, if missing, `script`. A button calls `do` as `person`, straight from the click. If `use` pressed it, Controls puts in who did.
- `fn(input, from, signal)` gives the answer's fields, or throws. Other fields of the `Error`, such as `question`, go into the answer. It never calls `do`.
- Controls writes all descriptions, checks input, and calls `guard`, `hide` and `using`. Waiting times stand only in the schema of `seconds`, where Outside changes them.
- `onPage` gives `{ window, kind, title, address, port, path, delta, x, y, name, blob }`. `address` is the origin of a page that has `loaded`. `kind` is `loaded`, `clicked`, `find` (Ctrl+K), `pressed`, as soon as the pointer goes down, `zoom`, at `x` and `y` in the page's pixels, or `download`, with `name` and `blob`, or `address` if only the browser can fetch it, and `went`, a function that Desktop calls with the path at which the file is, or with `null` if the person didn't want it. With `leads`, the page wants to go to `path` at `port` on `localhost`, where the browser itself would find nobody.

**`permissions`**

- `ask({ app, text, for, box }, { signal })` gives `{ allow, ticked }`, and remembers nothing. When the signal is aborted, the question goes away and nobody has said no: the promise fails with `ended`. `app` can also be a source or an AI's name. If its program ends, that is a no. `allow(app, name, yes)` changes `allowed`. With `git:OWNER/NAME` as the name, for reading a project on GitHub, it is kept for the whole workspace.
- `env(app, program)`: the app's settings with secrets, and `HARBOUR_ASK`. Programs asks for it before each start, and says `waiting` as long as there is a question `for` that program.
- `secrets`: `get(name)`, `set(name, text)`, `remove(name)`, `names()`, `drop(workspace)`, `clear()`. Names are `github`, `github-renew` for what renews it, `ai`, and `app:ID:SETTING` for the open workspace.
- `hide(text)` covers secrets. Records and Desktop use it too. `hideForNow(text)` has something covered as well for a quarter of an hour, such as a code or the `state` of a sign-in, also where a terminal breaks it over lines.
- `github` is the one account. `state()` gives `{ account, app }`, `account` being its name or `null`, and `app` whether the server can sign people in. `on(fn)` tells of a change.
  - `connect({ choose })` is called straight from a click, opens GitHub's page, and is done when it is connected. `choose` is for choosing other projects. `useToken(text)` and `disconnect()`.
  - `projects()` gives a list of `{ name, about, address, changed }` with `name` as `OWNER/NAME`.
  - `git()` gives [what `git` may do](harbour-os/settings/github.md#what-git-may-do), as `[{ project, send }]`, and `takeBack(project)` takes one away. They are kept in the workspace.
  - It keeps the token fresh, and whoever gets it gets the one that is good now.
- `sites` is about [the sites](harbour-os/settings/sites.md) that go through our server. `state()` gives `{ choice, only, except, server, owner }`:
  - `choice` is `none`, `only`, `except` or `all`, `only` a list of `{ host, apps }`, `except` a list of hosts, and `server` the hosts that the server's relay names for everybody.
  - `owner` is whether it goes further for this person, which the server says along with the word.
  - `set({ choice, only, except })` changes what is given, `on(fn)` tells of every change, and `localStorage` has it as `harbour-os-3-sites`.
  - The sites that our own apps need come from Apps' list, by each app's `sites`, as far as they refuse web pages: `{ host, relay: true }` there. Those that only the server names stand in `only` as well, with an empty `apps`, and `github.com` with `git` in it.
  - `hosts()` is a promise of those that go through the relay without a question now. Runtime gives them to Node in a tab.
  - `may({ host, program })` is a promise of `true` or `false`, and asks if it has to. `program` is the `id` of its record, which Runtime has from `run`, and is left out if there is none. Runtime gives this to Node in a tab as `refused`. One "Not now" counts for that program until it ends. Several requests for one host wait for one question.
  - `word({ host, old })` gives the word that opens the relay for that host, or fails with `ERR_HARBOUR_SITE` and a sentence for people if the host isn't allowed now. `old` is a word that isn't taken any more. It sends the account's token along when one is connected.
  - Starting's page's side of the relay asks it for each connection, through the runtime's `answer`: its `ask` takes one thing, so it is `ask({ host, old })`.

**`desktop`**

- `screen(name, { title, about, icon, draw })`: `name` is the title in small letters, `about` one sentence for the list of apps, `icon` SVG text. `draw(element, about)` gives a function that ends it, and is called afresh for another `about`: a path in `files`, an app in `store`, or `ID#settings` for its settings there, and in `settings` one of its headings: `workspaces`, `this`, `github`, `sites`, `ais` or `your-projects`.
- `open(shows, { instead })` gives its `id`. `instead` is one to reuse. It then shows exactly what `shows` says, so without `about` the Store goes back to its list. The action `open` shows an app that lacks a needed setting as `{ screen: 'store', about: ID }`, `GITHUB_TOKEN` never being one.
- Pages' windows follow `pages` by themselves. A window is `loaded` from Controls' `loaded`, or, without HTML, when Desktop judges so, until its page is fetched again.
- What an app [hands out](harbour-os/apps/handing-out.md) comes from `onPage` with `kind` `download`, and Desktop does the rest.
- `close(id)`, `windowOf(program, port)`, `title(id)`, `element(id)`, `frame(id)`, `reload(id)`, `space()`, `screens()`, `notice({ text, bad, button, press, person })`, which gives a function that takes it away, and with `person` has a button that only the person can press, `using(from, window)`, where `from` also has `stop`, which **Stop it** calls, `label(name, stop)`, without a name to remove it
- [One that can only press what it sees](harbour-os/controls/arriving.md#one-that-can-only-press-what-it-sees) counts for every part, and whoever draws a button gives it that name. Desktop draws those of windows, of tiles and of questions, and has the one line for screen readers that says what a press on them changed, such as "Store closed". A part that draws a screen says there what a press in it changed.
- `appMenu(app, at)` opens an app's menu, whose words are those of [Apps](harbour-os/apps.md), **Open with words…** among them, and `askUninstall(app, at)` asks whether it is to go. `at` is `{ x, y, below }`. The Store and Files use both, so that there is one of each.
- `home()` shows what one can start from: the list of apps, and on a phone or a tablet the home screen. What was open stays open.
- `layout(value)`, or none to ask, which gives `{ chosen, now }`. `localStorage` has it as `harbour-os-3-layout`: `automatic`, `phone`, `tablet` or `desktop`, and `now` is one of the last three. Settings asks and sets it, and Desktop does what [the views](harbour-os/desktop/views.md) say. The root of the desktop has it as `data-layout`.
- `look(value)`, or none to ask. `localStorage` has it as `harbour-os-3-look`: `light`, `dark` or `system`. From it Starting's page, and later Desktop, sets `data-look` on `<html>` to `light` or `dark`.

**`programs`**

- `start(app, { args, folder, line, instead })` has Desktop open the window, and gives `{ program, window }`, as `startAgain(id)` does.
- `stop(id)` is done when it has ended, and fails, after a notice, if it won't. `stopAll()` never fails. `figures()` is the runtime's, and each of its processes also has `program`, the `id` of the record that it belongs to, or `null`. The runtime's `parent` leads to it.
- `bringBack({ start })` starts again, in their windows, those alive at `stopAll()` or when the tab closed, except as Files says. Programs keeps in a value which those are. With `start: false` it forgets them. It is done when each is alive, has failed or waits for the person.
- `type(id, text)`, `resize(id, size)`, also before it is alive, `onOutput(id, fn)`, kept text first, `onType(id, fn)`, each time before something is typed into that program, whoever types it, and what it gives back ends it, `text(id)`, without colour codes
- It writes the line in Activity for a request that got no answer, `type` being `site` and `site` the host, which `log` takes along. Desktop puts the button on it.
- `guard(promise)`, for whatever waits for the runtime, fails once that has gone.
- [Signing in from a program](harbour-os/programs/signing-in.md): `isSignIn(address)`, whether an address that a program opens comes back to `localhost`, and `onSignIn(fn)` with `{ program, signIn }`. Desktop draws it.
  - `signIn` is `{ port, site, address, withCode, lastStep }` as long as it waits and `null` afterwards. `withCode` is the address whose page shows a code, once it is known.
  - `lastStep` is `{ host, by, relay }` for a service that is known to refuse web pages, with `relay` as `null` until our server has answered. So `fn` is called again when one of them comes.
  - `finishSignIn(id, text)` takes what the person pasted.

**`files`**

- `lock()`, `loadFiles()`, `loadRecords()`, which gives `{ welcome, strange }` (`strange`: just out of a `.zip`), `startSaving()`, `save()`. `loadFiles` ends saving until `startSaving`.
- `state()`: `{ saved, why, at, typed, bytes, savedBytes, waits, unsaved, progress, own, words, blocked }`. `on(fn)` tells of a change, also for workspaces. Desktop shows this in the dock and as the notice, and Settings shows the numbers.
  - `saved` is `saved`, `without packages`, `saving` from the first change on, or `not saved`. `typed` are the files with something typed in the Files screen that nobody has saved.
  - `bytes` is how large the workspace is now, and `savedBytes` how large it was when it was last saved, each `null` if it isn't known.
  - `waits` is a list of `{ folder, app, bytes }`, what [can be fetched again](harbour-os/files/room.md#when-there-isnt-room-for-everything) and wasn't saved, with `app` as the `id` of the app or `null`. For an app whose code waits, `folder` is the app's own folder.
  - `progress` is `null`, or `{ doing, done, total }` while a save takes longer than three seconds: `doing` in a few words, and the sizes in bytes or `null`. `own` is `{ safe, at }`: whether everything of one's own is saved, and since when the last of it is.
  - `words` is `{ mark, sentence }`, what the mark in the dock says and what is said when it is pressed, with whether the tab can be closed. Desktop, Settings and Controls show these and have none of their own, and draw them again when `on` tells of a change.
  - `blocked` is `null`, or `{ why, choices }` while its card waits for the person, `choices` being the words on the buttons.
  - `unsaved` is `null`, or `{ files, more }` while something isn't saved: up to five paths, and how many others there are.
- `keeps(app)` is a promise, done when the first save after installing it is, of `{ kept, bytes }`: whether all of that app was saved, and how much waits. The Store and `install` say what comes of it.
- `tryAgain()` saves everything at once, and `downloadUnsaved()` hands over the `.zip`.
- `fetchAgain(folder, onStage, { signal })` gets the packages of such a folder, or the code of such an app with its packages, and is done when they are there. When the signal is aborted it stops, and leaves nothing half there. Programs calls it before it starts an app of which `waits` names the folder.
- `persisted()`, and `show(path)`, which has the Files screen that is open go there.
- `workspace`: `{ id, name }`, from `/?workspace=ID`, and `missing` with that `ID` if this browser has none of it. Then nothing is opened until the person has chosen.
- `workspaces`: `list()` of `{ id, name, bytes, files, apps, opened, saved, whole, running, open }`, `open` being `here`, `elsewhere` or `null`, `saved` when, `whole` whether everything in it is, and `running` the names of what ran then.
  - `make(name)`, `open(id)`, `duplicate(id)`, `rename(id, name)`, `remove(id)`, and `erase()`, which also calls `removeSmall` of the Assistant and `clear` of the secrets.
  - `whatIsIn({ kind })` says what a copy would hold, `kind` being `all` or `own`: `{ files, bytes, apps, left, leftBytes, connect, keysIn }`. `download({ kind, onStage })` hands the file to the person and gives `{ name, bytes }`.
  - In both, `files`, `bytes` and `leftBytes` are numbers, and `apps`, `left`, `connect` and `keysIn` lists of names. What `left` names are the apps and folders whose packages aren't in it, and Settings says it so: "Not in it: the packages of Canon and shop, 119 MB, which are fetched again."
  - `read(blob)` says the same of a copy, and also its `name`, its `kind` and when it was `made`. `bringBack(blob, { instead, onStage })`, `instead` being true for in place of this one, drops `allowed` and every `{ secret: true }`. `make` and `bringBack` open it too.

**`apps`**

- `list()` gives our own list, each app with its `name`, `sites`, `good_for` and `signed_in`, the settings or files by which one sees that somebody is signed in.
- The file `relay.json` in its folder holds the sites on it that have `relay: true`, as a plain list of hosts, and a test compares the two. The server's relay goes to those as well as to the ones in `RELAY`, and `GET /relay/` names both.
- `tried()` gives [`tried.json`](harbour-os/apps/works-here.md#what-has-been-tried). Starting serves the page `/works-here`, with what Apps draws in it.
- `setUp()` puts in the built-in ones, and makes every record agree with its folder, even an older one.
- `change(id, { settings, extraArgs })` gives `restart`. It hands a secret to `secrets` and writes `{ secret: true }` in the record. Settings refuses secrets in the action `change`, before it gets here.
- `commands()` gives `[{ name, app, others }]`, which app each command starts and which others bring one of that name, and `prefer(name, app)` changes it.
- `keep({ program, name, command, icon })` makes [an app of what runs](harbour-os/apps.md#keeping-what-runs), and gives `{ app }`. `keepForm(program, at)` opens the form for it, and `canKeep(program)` says whether that program can be kept. Desktop has it in the menu of a window, in the notice and in the command list, and draws those three.
- `newer(id)` gives the version to which it can be updated, or `null`, and `room(id)` what it takes, in words: `{ code, data, places }`, `data` being `null` if it has none and `places` the folders outside its own.

**`assistant`**: `panel(element)`, `removeSmall()`, `ready()`, a promise of `{ service, small, why }`, the first two as `state` in [`ais.json`](harbour-os/settings/ais.md#for-other-programs), and `ask(which)`, `which` being `service` or `small`: it asks that one once for one word, for **Try it**, and is a promise of `{ ok, text, why }`. **`outside`**: `panel(element)`, `who()`. Each draws its part of Settings, as `draw` does, without the heading, which Settings has.

**`starting`**: `state()`: `{ version, stage, ready, blocked }`, `blocked` from its own card or from Files, `on(fn)`, `installer()`, the event with which the browser offers to install, or `null`, `restart({ unsaved })`, which fails if saving does, unless `unsaved`, and `relay()`, a promise of the list of hosts that the server's relay reaches.

**`stack`** has `page.html`, the whole of its page as one element with the `id` `stack-page`, `page.css`, and `head.html` with the title, the description and what a shared link shows, with its picture `ship.png`. There is one copy of the words, and it is this one.

- Starting's build puts that element, and the style, into the page that `/stack` gives, in front of the same page as at `/`. Until the desktop is there it is an ordinary web page. All its buttons work from the first moment, by a few lines of Stack's in `page.js`, which Starting puts in as well. The title and the description of `head.html` take the place of those of `/`, so that the page has one of each.
- In `begin()` Stack registers the screen `stack` with Desktop, whose `draw` takes that very element into the window, or a new copy of it where there is none. At `/stack` Stack opens this screen, and does the movement itself: from the whole tab to where Desktop's `element(id)` is.
- Starting doesn't open Welcome at `/stack`, and draws the ship there only once the page has become a window.

## Starting and restarting

`lock`, `runtime.start`, `loadFiles`, the commands, `loadRecords`, `setUp`, `ready`, `bringBack`, `startSaving`. A restart is `stopAll`, `save`, `runtime.stop`, then the same without `lock` and `loadRecords`.

## On the screen

- What is for the person alone has `data-person`: `answer` on a question's buttons.
- A field for a secret is a password field or has `autocomplete="one-time-code"`, and no answer to an AI holds what stands in one of those.
- Classes start with the folder's name. A second one that says how something is at the moment, such as `front` or `busy`, needn't. Desktop styles plain headings, buttons, fields, `primary` and `muted`.
- The list of looks is `desktop/look.css`: `--desktop`, `--window`, `--bar`, `--raised`, `--text`, `--muted`, `--border`, `--accent`, `--good`, `--warning`, `--bad`, `--font`, `--mono`, `--shadow-window`, `--shadow-panel`, `--corner-panel`, `--corner`, `--corner-tile`, `--corner-small`.

## For the build

- A part has `.css` files, packages in `needs.json` (`{"NAME":"VERSION"}`), and tests in a folder `test`, as `*.test.js` and `*.browser.js`. Nothing in that folder is built. They pass with Node 22, and with the finished parts beside it as well as with stand-ins for them. So a test takes what it pretends from its own part's folder and never from another part's, and uses of another part only what this page names. `npm test` of the whole runs the tests of all parts together. A part with a `package-lock.json` of its own has the libraries in it, all of them there before the first test starts, because the tests run side by side. Nothing else that a part's own `package.json` adds is there, so a test that puts a stand-in in the place of a finished part does so itself. Node 22 has no `CloseEvent`. A test in a browser uses Playwright 1.63.0. Where it isn't there: `npm install --no-save playwright@1.63.0`, and `npx playwright install chromium` if its browser is missing too. What a part takes from another one is tried with a stand-in that refuses what the other one's page doesn't promise, and never answers as if it had done it. Hello is inside Apps' code.
- Everything that a part makes lies in its own folder, and whoever makes one can change nothing outside it. At the top of `harbour-os/` lie, besides the parts, only `server.js` and `build.js`, each with one line that imports the file of the same name in `starting/`, and `package.json`, into which the build writes what the parts' `needs.json` ask for, with its `package-lock.json`, and the `LICENSE`.
- Starting makes `starting/server.js` and `starting/build.js`. The build takes in the parts' styles, except those of Sheep, Notes and Doom, and puts `harbour.do` and `harbour.actions` into the page.
- The server gives out `outside/harbour-bridge.mjs`, with its own address as a browser says it in `Origin` in place of `__HARBOUR_ADDRESS__`, the small AI's library as the [Assistant](harbour-os/controls/assistant.md#the-small-one-in-this-browser) says, and for Apps Sheep at `/sheep-app/`, Notes at `/notes-app/` and Doom at `/doom-app/`, each with a `files.json` that lists the paths that it gives out there. What begins with a dot, tests and stand-ins aren't among them.

## The server

- **At `/auth/github/`**, for Permissions: `GET /` with `{ ready }`, and `GET /start` and `GET /start?choose=1` by going to GitHub.
- `POST /renew`, given `{ renew }`, answers `{ token, renew, ends }` or `{ error }`.
- `POST /narrow`, given `{ token, project, send }`, answers `{ token, ends }`, a key that GitHub has made for this one project, or `{ error }`.
- `GET /callback` is a page that puts the same object as `renew` into the `BroadcastChannel` called `harbour-os-3-github` and closes itself. If it wasn't opened as a small window, it puts it into `sessionStorage` under that name and goes to `/`, where Permissions takes it out.
- **At `/relay/`** answers what [The relay](harbour-os/starting/relay.md) says. Starting serves it, writes `relay.json` once the runtime is ready and before a word ends, and gives Programs its `hosts` as `starting.relay()`. The page's side of it, with rustls, is Starting's too.
