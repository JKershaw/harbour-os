# The Store

A screen for finding apps, putting them on this computer, and looking after them.

- It takes the name of an npm package, the address of a GitHub project, the address of a package file that ends in `.tgz`, or a folder or single file dropped in from the real computer.
- Any other words first show what is installed and what is on our list and has one of these words in its name or in what it is, under "On our list, tried here", each with **Open** or **Install**.
- Below that is what [npm has](#searching-npm), under "From npm, made by others". So whoever types "claude code" sees ours first, and not a package by somebody else with nearly the same name.
- The runtime's npm can't fetch a package file by itself, because it sends headers that ordinary web hosts refuse from a web page ("socket hang up"). A plain request for it works wherever the host allows web pages, as GitHub Pages does. So fetch it first, and install it from the file.
- What is installed comes first. Below that is a list we have tried ourselves, [in groups](list.md), and then the person's own projects, or the button that connects GitHub.
- As soon as an app is there, its button says **Open** wherever it is shown, also in a search and right after installing.
- A single file can be an app. An HTML file is served as it is. A React file, `.jsx` or `.tsx`, has the packages it uses found and installed, and is built and served.
- Pressing **Install** does all the work there and then, with one line that says what is happening. "Installed" means that every file is there and the exact version has been written down. It means the same when an AI asks.
- If installing fails, show the reason and **Try again**, and leave nothing behind. If updating fails, the old version still works.
- **A project on GitHub is installed as it was at one moment.** `github:OWNER/PROJECT#NAME` takes a branch, a tag or a commit, a whole one or its first seven letters and more. Which commit it was is always written down whole, so that the same can be fetched again.
- An app that has only a native program inside can't run here. Say so before installing it, with what [works in its place](works-here.md) if something does. In a terminal the runtime says it when the program is started.
- Each app's page shows its version and source, its settings, its commands, how much room it takes, what it is allowed to do, and the sites that its maker says it uses, with a word that nobody checks this. It also has the switch **[Start again after a crash](../programs.md#by-itself-again)** and **[What it hands out](handing-out.md)**. **Open**, **Update** if there is something newer, and **Uninstall** stand together at the top.
- Uninstalling stops the app's programs, waits for them to end, then deletes its code. The person is asked whether to keep its data and settings.

## Before installing

Beside the button, in our own list and in what a search finds:

- how much there is to download and how much room it takes, as far as npm, GitHub or our list knows. For a project on GitHub that is the size GitHub names, "about 170 MB".
- the sites that its maker says it uses
- for one that [we have tried](works-here.md#what-has-been-tried): which version, on which day, and how far. "Tried on 27 December, version 2.1.112: it starts, does its job, signs in, and comes back after a reload."
- for any other: "Nobody has tried this here yet."

## Searching npm

- Type words, such as "markdown slides", and the ten best answers from npm's own search appear below the box: name, version, what it says about itself, and how often it was downloaded last week.
- If a package is called exactly what was typed, it comes first.
- Those with something to start come before the others, and the others say that they are a library.
- Each has an **Install** button, or **Add to a project** if it is a library, and installing asks the same question as typing its name. Finding something says nothing about whether it is safe or works here, and a line under the results says that.
- When npm finds nothing or can't be reached, say which of the two it is.
