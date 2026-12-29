# What an app hands out

A file that goes from an app's page to a person, and a file that goes the other way. Nobody presses a button and then wonders where it went.

## Out

- When something is pressed in an app's page that downloads a file, the script in the page takes the file and gives it to the desktop, which hands it to the browser. That goes for a link with `download`, for a file that the page made itself, and for a link to an address whose answer says that it is an attachment.
- A notice says what it is and where it was given: "Canon handed `bakery.zip`, 2 MB, to this device." A web page isn't told what the browser did with it, so the notice doesn't claim that it was saved.
- A download that comes another way, such as from a form, is the browser's alone, and there is no notice.
- The notice has **Keep it in this computer**, which asks for a folder. `/home/me/Downloads` is filled in, and made if it isn't there. Then the notice leads to the file in Files.
- An app's page in the Store has the choice for good, under **What it hands out**: to this device, into a folder here, or ask each time.
- If a file with that name is in the folder already, the new one gets a number, and nothing is replaced.
- If the file can't be read, the notice says that, with **Try again**. If it is larger than 200 MB, it is left to the browser alone, and the notice says so.
- An AI hears of it too: `look` at that window has the file in `handed_out`, as `{ name, bytes, path }`, with `path` as `null` if it went to the device.

## In

- An app's own button for choosing a file opens this device's files, as in any browser.
- In Files, **Open in an app…** at a file gives its path to an app, as a word after its command.
- **Three things are kept apart**, by what a button says and by where something is dropped: looking at a file, which is **Open**; copying it into a folder, which is **Copy here**; and installing it as an app, which is **Install as an app** and exists for a folder with a `package.json`, a `.tgz`, a page and a React file.
- None of the three leads to another by itself. A folder that is copied into Files isn't installed.
