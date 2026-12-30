Start: node --test test/*.test.js
Packs: node

# Programs: notes

`index.js` is the way in. `runs.js` takes a program from start to end; `tmux.js` reads what `tmux` asks in `/tmp/.harbour-tmux/ask`; `packages.js`, `pages.js`, `processes.js`, `typing.js`, `gone.js`, `kept.js`, `output.js` and `words.js` each hold one decision.

Tests, from this folder: `node --test test/*.test.js` (half a minute, a pretend runtime) and `node --test test/programs.browser.js` (half a minute, real programs in the runtime, after `npm run build`; it imports `runtime/test/with-runtime.js`, which the finished runtime doesn't have).

That import is against parts.md, "For the build": a test takes nothing from another part's folder. It is still there: a harness of its own needs the runtime, a browser and the packages, and none could be run here.

The start line above runs the tests. Programs is one part of Harbour OS and has no server of its own.

## Packages and code that weren't saved

- `packages.js` asks `files.state().waits` before every start, whichever way it was asked for, and calls `files.fetchAgain(folder, onStage, { signal })` for each folder of that app, one after another. The program stays `starting`. Two programs of one app wait for one fetching.
- The window says it in the terminal, since this part draws nothing: one line, written over with what `onStage` gives. Files says how far it is after the same words ("…: 3 of 40 packages"), and names an app whose code it fetches first.
- If it fails, the program is `crashed` (it never managed to start), and `why` is one sentence that `whyNotFetched` in `words.js` makes from what npm or git said. All that Files said is in the browser's console. A new kind of failure is a line in `NOT_FETCHED`.
- Its record then has `not_fetched: true` (things/records.md), so that the button can say **Try again**. It does what Start again does.
- Desktop draws that button. `parts/desktop/dom.js` reads `not_fetched` for it.
- **Code or packages.** Files lists an app's code as the app's own folder, and packages as a `node_modules`. By that the window says "Fetching it again" or "Fetching its packages again", also in the sentence about a failure.
- **Open, in Files:** how far a fetching of code is. `parts/files/again.js` says only "Fetching it again" while it clones, downloads or builds, so the window has nothing to count until the packages. It should hand `onStage` how far it is, as "Fetching it again: 3 of 12 MB".
- **Stop** during a fetching ends the program at once, and aborts the signal once no program waits for that folder any more (also by closing the window and by `stopAll`). The next start waits until the old one is over before it asks again, and shows its stages meanwhile.
- A terminal opened in a folder of somebody's own whose packages wait, or below it, says so in one line (files.md). `waits.folder` is read as the folder or its `node_modules`, full or from the home folder.

## What a program is started with

- An app's `start.env` comes with every start. The person's settings count over it, and `PORT`, `HOME`, `PATH` and ours for npm count over both (`environment.js`).

## The list of processes (`processes.js`)

While a program is alive, `runtime.figures()` is read every 1.5 seconds. It is used for two things.

- **Died without a word.** A program whose `pid` isn't listed twice in a row, and whose end was never said, is a crash (stopped, if somebody had asked). It was seen 2 to 3 seconds after `kill -9`. If something that it started still answers on one of its ports, it was only the way to start a server, and goes on as that server for as long as anything of it is listed.
- **Stop.** What is listed below a program is remembered, also after the process in between has ended. What is still there 5 seconds after the asking is ended by a tiny `node` program with `SIGKILL`, after the runtime's `force()`. A program that ended by itself and left something behind is ended in the same way when its window is closed.
- **Not covered:** a process whose parent ends within 1.5 seconds of starting it, before it was ever seen. And what `ask()` doesn't reach is only forced, never asked: asking it here could ask others twice.
- **Not covered:** a program that dies before `run` has given it, and one that dies but stays in the list.
- A server that was only started by a command that has ended, and closes its port while it restarts, stays, because it was seen to serve before. If that restart happens before anybody saw it serve (3 seconds), it is taken for dead.
- **For Runtime:** `ask()` and `force()` should reach everything a program started, also what is `detached` or whose parent has ended (runtime.md: "Both include everything it started"), `ended` should be done when a process dies in any way, and a dead process should be gone from `figures()`.

## Sessions that `tmux` opens

- A session is a program of Terminal whose line is in no record. `run.session` and `session: true` in the value `programs` mark it. Its name goes into its output as a terminal title, so Desktop needs nothing new for the title.
- `screen` is answered through `controls.do('read_terminal', …)` as the person, because only Desktop has a terminal that knows what it shows. As a script it would be marked as in use.
- The window is put behind by changing `layer` in the windows' records. `desktop.open` has no way to ask for that; if it gets one, `putBehind` goes. With `front: true`, which is `open`, it stays where `desktop.open` put it, in front. The keyboard stays either way.
- `{ do: "show", path }` brings up the Files screen. One that is open is brought to the front and told with `files.show(path)`; its `about` isn't changed, which would draw it afresh.
- **Saying nothing about an ended session.** `tmux kill-session` lets the holder end with 0 first and asks `close` afterwards. So a session that ends with 0 or 129 without anybody here having asked gets its line in Activity 2 seconds later (`CLOSE_WAIT`), and none if `close` came.
- `{ do: "type" }` goes into the typing queue through `type`, not through Controls, so nobody is shown as using the desktop and Activity has no line. It is answered once the queue has handed all of the text to the program.
- **`open` with a web page** asks with `front: true`. The record then says `opened: 'page'`, and Desktop puts the page in that program's own window.
- **A request that got no answer** (`runtime.onNoAnswer`) becomes a line of type `site` in Activity. Desktop finds what can be done by the words "refuses web pages", so they stay. A runtime without `onNoAnswer` is left alone.

## Started again after a crash, reloads, and what apps bring

- `again` in the app's record: `againByItself` in `runs.js` puts a new program in the window at once, which waits 2 seconds. Opening the window for it makes Desktop forget the crash notice. The third crash within 60 seconds stays. What was counted goes when the switch is off, so it counts from when it was turned on. Desktop counts for its notice by itself, per window, and doesn't hear of the switch: after off and on within a minute it may tell of a crash that is still started again. Lines and sessions are left out; see `decided.jsonl`.
- After a reload, windows of programs that have `opened` are closed and their records removed.
- `/home/me/.harbour-os/apps` is last in every `PATH`. Apps writes what is in it.
- `programs.figures()` is the runtime’s, with `program` on each process: the record of the run whose `pid` is that process or one above it, following `parent`. A process whose chain of parents is broken before it gets there has `null`. Once the runtime has gone it fails at once, so that Activity’s looking brings no notice back.
- `tmp/use.mjs`, outside `made/`, signs in from start to end, once with a code and once with a pasted address: `node tmp/use.mjs`. Real: this part and processes. Stand-ins: the runtime, records, desktop, Permissions.

## Decided, because the pages leave it open

- **A session that ends while text still waits** for it: the request is answered `ok: false`.
- **`programs`, a value of the workspace**, holds the words, the folder, `alive` and `serving` for each program with a window. Its form is at the top of `kept.js`.
- **Coming back gives a new program** in the old window. After a reload the old record goes. After a restart without a reload it stays, as things.md says.
- **Typing.** What is typed goes to the program at once, because the terminal keeps what nobody has read yet. A line that came after an Enter in the same piece goes when the program has printed nothing for 150 ms, or after 1.5 seconds. Ctrl+C jumps the queue, and lines that wait are kept. A text and its Enter go 30 ms apart, because full-screen programs take both together for a paste.
- **Ctrl+C** counts as asking if the program ends within 5 seconds of it, or with 130.
- **"Not now"** to a question before the start gives `stopped` with a reason, not `crashed`.
- **A shell that fails before anybody typed** is a crash. Leaving one never is.
- **`serves`** isn't kept for Terminal, and goes back to false only if the program ran 10 seconds or ended by itself.
- **When everything dies**, the programs become `stopped` with a reason. By the table they would be `crashed`, but then every one would show a crash.
- **Stopping** ends when the program has ended and its ports are closed. `force()` also comes 5 seconds after the asking for a program that ended in time, for children that hold no port: one program at a time, and not during a save.
- **Forced and still alive** after 5 more seconds means "did not stop". From then on its record is `stopped`, with a `why` that says that it may still take memory, and whatever it does later isn't heard. `stop` fails all the same, once, as parts.md says. **Start again** then starts the new one beside it, instead of failing.
- **`npm install -g`** goes into `/home/me/.npm-global`, which is last in `PATH` but for the app's own `node_modules/.bin`.
- `NPM_CONFIG_GLOBALCONFIG` is set here too, in case Runtime doesn't.
- `run` in a folder that isn't there fails before a window opens. A line that never started answers `failed`.

- **Signing in** (`sign-in.js`). The port that it comes back to is never in `pages`, so no window, no `serves` and no `wait` for a page know of it. Desktop hears of it from `onSignIn(fn)`, with `{ program, signIn: { port, site, address } | null }`, and hands over what was pasted with `finishSignIn(program, text)`. `isSignIn(address)` says whether an address is one, so that Desktop doesn't open it. A link waits 30 seconds for its port.
- A sign-in takes `serves` back from its app, as long as this run has shown no page.
- **`lastStep.relay` and the sites.** It is `false` with None, and with All except these if the host is left out, without waiting for the server. A change of the sites tells `onSignIn` again, also where `relay` stays.
- **Content** means an answer below 400, also one that leads elsewhere, which is what Claude Code gives. What it says after an error is shown without the values that were in the pasted address.
- `localhost:PORT/…` without `http://` is taken too, because some browsers show it like that.

## Wrong or missing in the pages

- **Half a second isn't enough** for a page to find out that it is none: the runtime tells of a link about two seconds after a program asked. Runtime tells it itself now, see there. Where a link still comes late, the page goes again and the terminal comes back.

- **The simple question isn't always enough.** Short of memory, one WebContainer still listed files but started nothing. So after an error without a code, such as `unreachable`, or when everything crashed together, a tiny `node` program has to run as well.
- **The memory limit in packs/webcontainers.md** (`ulimit -d 2100000`) didn't make Node-RED's install fail here. With 1.9 to 2.0 million, it sometimes failed with `EIO` and the runtime lived on; repeated `export`s then killed it.
- **`ps -ef` goes on listing a command that never existed.** The pack's way of matching programs with numbers by their order is then off by one. It is also wrong when a program ends while `ps` runs. Both matter to Runtime.
- **Starting the shell in a folder that isn't there** gives no error, only an exit code of 1, so the folder is looked at first.
- `ask()` doesn't say when its promise is done. Both readings work here: when the program was asked, and when all of it has ended.
- `log` has a `from`, but `start` isn't told who asked. The lines here leave it out; Controls' own line has it.
- "Its window says how long it has been" and waiting 30 seconds for an address are left to Desktop, which has `since`, `serves` and `onLink`.

## What doesn't work

- **Several lines at once, while a program runs that reads what is typed**: the second goes to that program, as in every terminal, and not to the shell.
- **A program that prints all the time and also reads whole lines** has the same trouble.
- A line that goes ahead to a program that reads and ignores it is gone, as in any terminal.
- `text(id)` doesn't know the terminal's width, so a full-screen program reads untidily.
- **The end of the runtime**, which says nothing, is told of after about 15 seconds if something failed oddly, and otherwise about 35 seconds after something began to wait: 20 that programs.md gives, and 15 of silence (`gone.js`). The window has words all that time. A program that ends by itself is not this: it is shown at once, also without a word of output.
- **A start that never answers while files are still listed** is never taken for the end of the runtime. While something waits, `gone.js` asks for the list of the home folder, but programs.md says to try a tiny program. The window says "Starting", later the longer words with **Start again**. Not changed: starting a program during a large install on a phone may take longer than the 15 seconds of silence, and then everything would be declared dead. It needs the real runtime to choose the time.

- What can't be ended goes on taking memory until the runtime is restarted. Seen with Claude Code 2.1.112, three of them beside each other. `ps` goes on listing them.

## Not tried

- Node in a tab, for all of `processes.js`: that `figures()` keeps the `parent` of a process whose parent has ended, drops one that died, and what looking every 1.5 seconds costs. If `parent` is changed to something else, only what was seen before is known. It was tried with real processes and servers on this computer and a runtime of my own (`tmp/processes.mjs`), Node 25.
- Code fetching with the whole of Files: `parts/files/again.js` was run with real `node` from an address (`tmp/fetch.mjs`), not from GitHub, and not the npm step after it.

- Canon and Node in a tab. `tmp/harness.mjs` runs the real Desktop, Controls page script and this part in Chromium (Playwright 1.66.1), with a stand-in for the runtime, the terminal (no xterm) and the other parts. What made Canon's page load a second time was not seen; an announced port is one way that does exactly what was reported.
- With the finished starting, runtime, files and settings: `runtime/index.js`, `files/fetched.js`, `files/disk.js` and `starting/sequence.js` were run with this part in Node, on an engine of my own with real processes: a fetch that failed, one that worked, a restart and `stopAll`. The rest of Files and Starting was only read where it meets this part, and Settings reads only records.
- Fetching in a browser: with the real runtime, the whole of Files, or Desktop's window. npm here was this computer's, with Node 25, not the one in a tab.
- Node 22, which isn't here. The tests ran with Node 25.
- `figures()` with the real runtime and on the Running screen. `parts/desktop/running.js` was read.
- `test/programs.browser.js`: it needs a runtime and a browser that aren’t here.
- Desktop, runtime and Commands of `parts/` were read where they meet this part, not run.
- Ports and requests without an answer were announced by that stand-in, not by a runtime.
- Apart from that, the other real parts. Everything else here ran against stand-ins.
- The restart behind the message. The button was checked to call `starting.restart`, but no real runtime was restarted.
- `pnpm` and `yarn` beyond printing their versions, and those without this part's settings.
- There was nothing to look at: this part draws nothing. Its two messages are Desktop's notices.

## Signing in with a code

- What `onSignIn` tells gets two more fields as soon as they are known: `withCode`, the address whose page shows a code, and `lastStep`, `{ host, by, relay }`, only for services that are known to refuse web pages. `relay` is null until our server has answered. So `fn` is called several times for one sign-in.
- The second address is looked for in what the terminal shows, and counts only if everything it has in common with the first is there whole. If it has less in it than the first one, it has to be followed by something else.
- A code goes in as a paste, with the marks for it if the program wants them. Enter follows when the program has drawn it. On a busy computer Claude Code took the Enter for a part of the paste, and nothing happened. So it is pressed again if nothing is drawn within 1.5 seconds, three times at most.
- A code with `#` in it has to end in the `state` of this sign-in. Otherwise a sentence says that it isn't whole or belongs to another one.
- **No answer to an AI holds them**: the program itself prints the address, so `state` and the code are covered in every answer for a quarter of an hour (`permissions.hideForNow`, also when a terminal breaks them over lines).
- Claude Code printed its address 2.8 to 4.4 seconds after the strip came, on a busy computer, so the 8 seconds of the page are enough.
- With a certificate that isn't right, Claude Code replaces our sentence by its own about SSL and `NODE_EXTRA_CA_CERTS`, as on any computer.
- `onType(id, fn)` calls `fn` before anything typed goes into the queue, whoever typed it. Desktop needs it for phones' keyboards. parts.md doesn't have it.

## Open in other parts

- **Desktop, a page that is made again loses its address** (`desktop/pages.js`). `load` takes the path and `#` of a link out of `paths` and keeps them only on `win.page`. When the port goes, `leave` drops that, and `show` builds the page from the origin alone. So if the runtime announces the port again while the page is on its way (closed and open, or open twice; this part then loads afresh, as programs.md says), a secret word that the page has already taken out of its address is gone. It should keep the whole path for as long as the program is alive, and use it when the port's page is made again.
- **Desktop, an address is handed to the next server.** In `arrived`, a new page that takes the place of another keeps `led.page.path`. If the link to it had no path, it is loaded with the old server's path and `#`, secret word and all. The path should go when the port changes.
- Both changes were tried on a copy of Desktop in `tmp/`, since removed, and then the address arrived whole each time, and nothing was carried over: in `follow`, before `gone`, `const was = winWith(record.id, port)?.page.path; if (was && ALIVE.has(record.state)) paths.set(port, was);`, and in `arrived`, `if (led.page.port !== port) led.page.path = undefined;`.
- **Desktop, the strip with the sites on None** (`desktop/windows.js`). It still says "doesn’t answer web pages. With an API key it works", as without a relay. It should look at `os.permissions.sites.state()`: with `choice` `none`, or `except` with `lastStep.host` in `except`, say that nothing goes there because it is switched off under Sites, with a button that does `os.desktop.open({ screen: 'settings', about: 'sites' })`. `onSignIn` is called again at each change of the sites, so drawing then is enough.
- **Runtime, a relay that can’t be reached.** When the module at `relay.module` (`/relay/connect.js`) can’t be loaded, the program gets the engine’s "Failed to fetch dynamically imported module … Access-Control-Allow-Origin". It should be an `ERR_HARBOUR_RELAY` in words, as `starting/relay-page.js` has them once it is loaded: "HOST: The relay of Harbour OS can’t be reached, and without it this service doesn’t answer programs in a web page."
- **Runtime and Starting, a program’s own TLS settings.** `connect()` of `starting/relay-page.js` takes only `certificates`, which count beside the usual ones. Node in a tab should hand over the call’s `ca` and `rejectUnauthorized`, and Starting’s side and `tls/lib.rs` should take them. `http2.connect` through the relay is Runtime’s.
- **Commands, the sites on None** (`lib/for-node.cjs`). `inWords` there says nothing if `relay.json` names the host, also when the person switched it off, so the program gets the bare error. sites.md wants "switched off here".

## 30 December 2026: a line that has ended

- Since jobs outlive their shell (Commands, 29 December), a line that had ended but left a server behind counted as running, and after a reload it was run again, with whatever it had sent. With the runtime’s `itself` it is let go of as soon as the line has ended.
