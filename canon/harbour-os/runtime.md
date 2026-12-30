# Runtime

What runs the programs and holds the files. Everything else talks to it only through the calls below, so that it can be swapped for another. All of this is firm.

It is [Node in a tab](https://github.com/JKershaw/node-in-a-tab), a project of its own. `runtime/version.json` names its repository and the one commit that is used, as `{ repository, commit }`. `npm run build` fetches and builds that one, once, and nothing of it is changed here.

| Call | What it does |
| --- | --- |
| `start({ name, onStage })` | Starts it, with `/home/NAME` as the home folder. Calls `onStage` with a sentence for each step, in the words that [Starting up](starting.md) has for it, and none about how the runtime is made. Fails after 30 seconds with a reason a person can read |
| `run({ command, args, folder, env, size, record })` | Starts a program and gives a promise of it, as below, kept as soon as it is alive. `record` is the `id` of its record, if it has one, for a question that is asked for it. `size` is `{ cols, rows }`. `env` is added to the runtime's own. The command `shell` is the shell that people type into, whatever the runtime calls it |
| `onPort(fn)` | `fn({ port, open, address, program })` each time a port opens or closes, except one that answers [426](programs.md#whose-page-is-it). `program` is what `run` returned, however deep inside it the server is, or `null` if that can't be known |
| `onLink(fn)` | `fn(address)` when a program asks for a link to be opened |
| `files` | `read(path)` gives bytes, `write(path, data)`, `list(path)` gives `{ name, folder }` for each thing in it, where `folder` is true or false, `makeFolder(path)`, `rename(from, to)`, `remove(path)`, `watch(path, fn)` |
| `save({ apart })` and `restore({ pieces, apart })` | The whole home folder as `Blob`s, and back again, [as below](#saving) |
| `onPageError(fn)` | `fn({ port, kind, message, where })` when something goes wrong inside a page that a program serves. `kind` is `error`, `promise` or `logged`, and `where` is the file and line, if known |
| `onNoAnswer(fn)` | `fn({ host, program, why })` when a program's request gets no answer. `why` is `refuses` if the site is there and refuses web pages, and `gone` if nobody is there |
| `addToPages(script)` | Puts a script at the start of every page that programs serve from now on |
| `stop()` | Shuts it down. After that, `start` works again without reloading the page |

What `run` returns:

| Part | What it does |
| --- | --- |
| `onOutput(fn)` | Text as it is printed, normal output and errors together, from the very first piece |
| `write(text)` | Types into the program. Safe to call from several places; the pieces stay whole and in order |
| `resize({ cols, rows })` | Tells the program the size of its terminal |
| `ask()` and `force()` | Ask it to stop, or make it. Both include everything it started. The promise of `ask` is done when all have been asked, and after it `ended` waits for all of them |
| `pid` | The number of its own process, as `figures()` has it |
| `ended` | A promise of `{ code }`. A command that doesn't exist ends with 127. One that ends well and leaves a server behind goes on until that has ended too |
| `itself` | A promise that is kept when its own process has ended, also when what it left behind goes on |

## Rules

- Every call except the ones that take a function gives a promise. When a call fails, the promise is rejected with an `Error` whose `code` is the one Node uses, such as `ENOENT`.
- Every call that takes a function gives back another function, which ends it.
- Functions and scripts that were given to it before `start` count, and go on counting after `stop` and another `start`.
- Every program gets `HOME`, and the environment that [What the desktop does for the commands](commands/desktop.md#at-the-start) lists. Until the commands are in place, it works without them, and it looks at each `run` whether they are.
- It takes out of what a program answers the rules that [Programs](programs.md#whose-page-is-it) says.
- What `list` doesn't tell, such as sizes, days, links and what may be run, a part finds out with a small program of its own.
- Paths are always full paths, such as `/home/me/notes.txt`.
- Writing into a folder that doesn't exist makes the folder.
- A file written from the page can be read by a running program straight away, and the other way round.
- Bytes stay bytes. Nothing is turned into text on the way.
- `watch` says only that something changed under a folder. Go and look.
- A missing exit code counts as a failure, never as success.
- What any program sends to one of [the sites](settings/sites.md) that may be reached through [our server](starting/relay.md) goes through the relay.
- The runtime gets the list of them, and the page's side of the relay as its `module`, when it starts, as Node in a tab's page about its network says: `relay: { hosts, module, answer, refused }`. If the list isn't there after 2 seconds, it starts without one.
- When a program wants a site that isn't on the list and refuses web pages, Permissions decides, and the request waits for that. Before each connection the page's side asks Permissions again, so that a site which has been taken off the list is out of reach at once.
- Every program's output is read from its first moment, even if nobody is looking.

## Saving

- `save` gives `{ pieces, apart }`. `pieces` is a list of `Blob`s with everything but the folders that `apart` names, and the `apart` that comes back is a list of `{ folder, pieces }`, one for each of them that is there. So one save serves both, somebody's own work alone and all of it.
- Folders are named with full paths, as everywhere here. Node in a tab gets them as it [wants them](https://github.com/JKershaw/node-in-a-tab/blob/main/canon/node-in-a-tab/files.md#keeping-them), below the home folder. A folder that can't be left out is an error and never ignored, because then somebody's work could seem saved and not be.
- Each piece in which nothing changed is the very same object as last time, so that whoever keeps them only has to write the others.
- `restore` takes what `save` gave, in any form that a browser can keep, and any of `apart` can be missing. It leaves alone what is there already under other names. What earlier versions of Harbour OS saved is a list of pieces without `apart`, and comes back too. Node in a tab itself takes one thing, `{ pieces, apart, without }`, and nothing else, so such a list becomes its `pieces`.
- It answers `{ older: true }` if it was saved while WebContainers were the runtime.
- Links and the "may be run" marks survive. `.harbour-os` isn't in it.

## For Activity

- `figures()` gives a promise of `{ memory, most, programs }`: how much memory all of it uses and the most it can have, in bytes, each `null` if the browser doesn't tell, and for each process `{ pid, parent, command, folder, since }`, `folder` being the one in which it was started.
