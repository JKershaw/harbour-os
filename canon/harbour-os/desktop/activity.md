# Activity

A screen that says what is running now and what has happened, in this order. It is where one looks when the computer is slow, or when something didn't work.

## Running now

- A row for each program that hasn't ended: its icon and title, how it stands, since when, the ports that it serves, and how many processes are under it. Opening the row lists those, each with its command and its number.
- Each row has **Go to it**, **Start again** and **Stop**. Above the list stand **Stop all** and **Start all again**. Both ask first and say how many programs that is.
- Above the list stand three figures: how large the workspace is, how much memory the runtime uses, and how many ports are open. A figure that the browser doesn't give isn't shown, and nothing is estimated.
- When the memory has nearly reached what a tab can have, the figure is amber and says so, and which program came last.
- It is brought up to date once every 2 seconds, and only while its window is there and not minimised.

## What happened

- The newest is first. It is kept with the workspace, the newest 500 lines.
- It can be filtered: programs that started and ended, errors inside pages, installs, questions and answers, requests that a site refused, files that an app handed out, and actions by an AI.
- An error that comes again and again is one line with a number.
- A program that was started with `run` is called by its line, `node server.js`, and not "Terminal".
- **A request that didn't get through** is a line that names the program, the site and what happened, in words that somebody understands who has never heard of it: "Kimi Code couldn't reach `api.example.com`. That site refuses web pages." If the site isn't there at all, it says that instead.
- If there is something one can do, it stands in the same line as a button: **Allow it through our server**, or **Look at the sites**, which leads to [Settings](../settings/sites.md).
- What the site itself answered, such as a wrong password, isn't one of these. Nothing of what was sent is shown, and of the address only the name of the site.
