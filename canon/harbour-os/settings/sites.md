# Sites

Most sites a program talks to answer web pages, and it reaches those by itself, as far as a web page can. Nothing here is about them, and the screen says so in one sentence. Some refuse web pages, and those can only be reached through our server's [relay](../starting/relay.md). For them there is one choice:

| Choice | What a program can reach through our server |
| --- | --- |
| **None** | Nothing. What needs it, such as signing in to Claude Code or sending to GitHub, says that it's switched off here |
| **Only these** | The sites on the list. For any other, a [question](../permissions.md) comes, and **Allow** puts it on the list. This is what it starts with |
| **All except these** | Every site but those on the list, without a question |
| **All** | Every site, without a question |

- There are two lists, one for each of the choices in the middle, and changing the choice changes neither.
- The first starts with the sites that the apps on our own list need, and with those that the server names for everybody in `RELAY`, because whoever runs it has chosen them. So nobody is asked before a `git clone` whether GitHub may be reached.
- It says for each what it is for: which app, or `git` for `github.com`.
- A site can be added by typing its name, and taken off again. Only what the person added and what they took off is kept, so a new app of ours brings its sites along, and one that was taken off stays off. `example.com` means that name and not what stands before it.
- It is kept for the whole browser and not for one workspace, and counts at once, for requests that begin after the change.
- **More than the server's own list** is only for its owner. For anybody else, and as long as GitHub isn't connected, the choices are there but say in one sentence what is missing: "This server lets only its owner reach other sites. Connect GitHub if that is you."
- **Nobody is asked for what they couldn't have.** To them a site that the server doesn't name is one that refused, and its line in [Activity](../desktop/activity.md) says so, without a button.
- If the server's relay is off, that is all the screen says about it.
- An AI can read this and can't change it, and neither can a program.
