# Apps

An app is a folder with a `package.json`. Anything on npm or GitHub that can be started is an app already.

- How it starts is looked up in this order, whatever its source: its `bin` command, its `start` script, its `main` file. For a package from npm the `main` file doesn't count, because nearly every library has one.
- The program is started directly and not through `npx` or an installer, so that it has a real terminal. A `start` script that is one simple command is taken apart into a command and its words. A more complicated one is started with `npm run start`.
- **If none of the three is there, but a script that starts something is,** the first of `dev`, `serve`, `preview` and `develop` counts. Before installing, the Store says so: "It doesn't say how it is started. Its script `dev` looks right." The person can choose another of its scripts there, and later in the app's settings. The action `install` takes that one and says it in `note`.
- A folder or a project without a `package.json` that has an `index.html` is an app too, and is served as it is.
- If there is nothing to start, say that it is a library and offer to add it to a project from the terminal. The action `install` answers `bad_input` then.
- It may say more about itself, as described below. Without that it gets a name made from its own: `@acme/log-viewer` becomes "Log viewer".
- Each app has one folder, `/home/me/apps/ID`, for its code and its data. Data belongs in files, because the browser's own storage is lost when the app's address changes.
- An app from npm or from an address is a package inside that folder: a `package.json` of ours, and the app with everything it needs in `node_modules`. One from GitHub or from the real computer lies in the folder itself, with its packages in its `node_modules`.
- What is there when installing has finished is the app's code, and everything that comes later is data. An update replaces the code and leaves the data.
- An app that keeps its data somewhere else in the home folder, as Harbour does, keeps it through an update as well. When it is uninstalled, that is [data like any other](#what-can-be-done-with-an-app).

## Its commands work in Terminal

- As soon as an app is installed, the commands in its `bin` work in every Terminal, also in one that was open already. When it is uninstalled, so are they.
- They come after ours and the runtime's in `PATH`, so installing an app can never change what `grep` does.
- They start in the folder that somebody is in, with the app's settings except the secret ones. A key never goes into a Terminal by itself, so there the program says itself what it lacks. What it has signed in to by itself, it finds.
- If two apps bring the same command, it is the one that was installed first. The other one's page in the Store says "`serve` starts HTTP Server", with a button that makes it start this one.
- Its page in the Store names its commands. `which NAME` says where one lies, and `type NAME` in our `bash` says which app it belongs to.

## Keeping what runs

Somebody writes a program in a terminal, its page opens, and it works. One press makes an app of it.

- **Keep as an app…** is in the menu of every window whose program was started from a terminal and still runs: at the page behind the three dots or a right click on the title bar, and at the terminal too. It is in the command list as well. The first time that a program from a terminal shows a page, a notice offers it, "Keep this as an app?", once in a workspace and never again.
- It asks three things in one small form, all filled in already: the **name**, from the `package.json` or the folder, the **command** that started it, as the runtime's `figures()` names it for the process that opened the page, or without a page for the one that the shell started, and an **icon**, which is the first letter on a colour, or a picture chosen from the folder.
- The folder in which it was started, from the same place, is the app's. It is copied to `/home/me/apps/ID` like any app that comes from a folder, with its files as data and code, and the form says how large it is. The folder itself stays as it is, and nothing in it is changed.
- If it has no `package.json`, the app gets one with that name and command. If it has one that starts something else, the command that the person kept is the one that counts.
- The home folder itself can't be kept. If the program was started there, the form names the file that the command starts, and keeps only that one, with whatever else the person ticks.
- Afterwards the app starts in the same window, from its new place, and the notice says "Kept. It is in your apps now." The running program from the terminal is ended for that, because both would want the same port.
- **An AI does the same** with `install` and `source` as `program:ID`, where `ID` is the program's, with `name` and `command` if it wants others. The person is asked as for any app from a folder. The descriptions of `install` and of `run` say so, and also that `file:PATH` installs a folder.

## What can be done with an app

The same small menu wherever an app is shown, so that nobody has to know where something is.

- In the Store's list a button with three dots stands beside **Open** and gives it. In the app list and on a tile in the dock it is a right click, or holding a finger.
- It has **Open another**, **Open with words…**, which takes words to add after the command, **Settings**, **Update** if there is something newer, and **Uninstall…**. An app that came with Harbour OS has no Update.
- **Uninstall…** asks one question right there, "Uninstall `NAME`? It is running and will be stopped.", with a box for also deleting its data and settings, how much room each takes, and **Uninstall** and **Keep it**. A notice says when it is gone.
- The question waits half a second for the count, and what comes later finds its place below the buttons, so that nothing moves under a finger.
- **What an app has left outside its folder** counts as its data too, here and wherever their room is counted: what has the app's name, or that of its package or its command, in `.local/share`, `.local/state`, `.config` and `.cache`, or directly in the home folder with a dot in front. Such are `.local/share/canon-app`, and `.claude` and `.claude.json`.
- The question names these places. What two apps share the name of stays. Nobody is told that something was deleted before it is.
- Sheep, Notes and Hello can be uninstalled as well. They stay away, also after a reload, and the Store has them on our list again, each in its group, for whoever wants them back.
- Terminal and the screens can't be uninstalled, and their menu says that they belong to Harbour OS.
- Whoever deletes an app's folder in Files is asked the same question, because the app goes with it. Nothing that was called deleted comes back by itself.

## Your projects

Once [GitHub is connected](settings/github.md), the Store lists the projects that were chosen there, by name, the last changed first, with what each says about itself. With more than ten there is a field to find one. Until then there is the button **Connect GitHub** in its place, with one sentence.

- **Get** fetches a project with our `git` into `/home/me/NAME`, without a window, and the Store says how far it is. Then it opens the folder in Files.
- If the project has a folder `canon`, the Store stays in front instead, with **Open in Canon** as the button that stands out.
- If something with that name is there already, it says so and changes nothing, and the button is **Open**.
- One that can be started as an app has **Install** as well, which is the same as typing its address.
- **Open in Canon** stands beside a project that has been fetched and has a folder `canon`. It opens Canon with that project, and installs Canon first if it isn't there.

## What an app can say about itself

In a `harbour` part of its `package.json`. All of it is optional, and the names are firm.

| Name | Meaning |
| --- | --- |
| `name`, `about` | What people see |
| `icon` | A picture file in the app's folder |
| `width`, `height` | The size of its first window |
| `settings` | A list of `{ name, about, secret, optional }`: what it needs from the person. Each becomes an environment variable with that name |
| `sites` | A list of the sites it uses, so that the person can see them [before installing](apps/store.md#before-installing). Each is `{ "host": "api.example.com" }`, with `"relay": true` if it refuses web pages |

- A site with `relay` may be reached [through our server](settings/sites.md) from the start for an app on our own list. For any other the question comes.
- An app that needs a setting it hasn't got opens on its settings first, and says what is missing. One that is `optional` is offered there and never stands in the way.
- `GITHUB_TOKEN` never stands in the way either, because the question about the account comes when the app starts. After a "Not now" the app starts without it.

## Built in

- As screens: Welcome, Files, Store, Settings, Activity and the [Assistant](controls/assistant.md).
- As apps: Terminal, Hello, a small web server that needs no packages, [Sheep](apps/sheep.md), a small game for when you need a break, and [Notes](apps/notes.md), for lists and what you don't want to forget. Their ids are `terminal`, `hello`, `sheep` and `notes`. [Stack](apps/stack.md) stands among them, although it is a page of the desktop's own, like a screen.
- One that isn't there from the start: [Doom](apps/doom.md), with the id `doom`. **Install** in the Store writes its folder, as it does for one that is brought back, and then fetches the one package that it needs from npm.
- Doom's page there says what that package is, how large, and whose. If fetching fails, nothing is left behind, as with any other. When Harbour OS carries a newer one, its code is replaced and its data stays.

## Opens into

- [The Store](apps/store.md): finding an app and putting it on this computer.
- [Our own list](apps/list.md): the apps that we have tried, and what each needs.
- [What works here](apps/works-here.md): what is as on any computer, what isn't, and which real programs we have tried.
- [What an app hands out](apps/handing-out.md): files that go from an app to a person, and back.
