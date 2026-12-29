# Settings

A screen for the few things that belong to no single app: some to this workspace, and [some to the browser](things.md#what-belongs-to-the-browser) or this device. What belongs to one app is on that app's page in the [Store](apps.md).

- **Look**: light, dark, or the same as the computer. The one in use is marked. It changes at once, in open pages too, except those that choose their own colours.
- **View**: Automatic, Phone, Tablet or Desktop, as [the views](desktop/views.md) say. It is kept for this device.
- **Accounts and keys**: what the person has given Harbour OS to keep. Each has a name, says what it is for, is shown as [Permissions](permissions.md) says, lists the apps that may use it, and has a button to remove it. Removing it takes it away from those apps as well.
- **[GitHub](settings/github.md)**: the one account there is, and what `git` may do with it.
- **[Sites](settings/sites.md)**: which ones programs may reach through our server.
- **[Which AI](settings/ais.md)**: every AI there could be here, whether it can be used right now, the Assistant's own, the small one's room with **Remove**, and how to [let one in](controls/outside.md) from this computer.
- **[Workspaces](settings/workspaces.md)**: the list of them, and which one is open.
- **This workspace**: how large it is now, how large it was when it was last saved and when that was, and whether [everything in it is saved](files/room.md#when-something-isnt-saved). It also says whether the browser has agreed to [keep it](files.md#coming-back).
  - **Download** and **Bring back** make [a copy](files/copies.md) and read one.
  - **Erase everything** means every workspace, all accounts and keys, the small AI, and everything chosen for this browser and this device. It names the workspaces, asks, has other tabs let go of theirs, takes the workspace out of the address, and then starts again as on the first visit.
- **About**: the version, a line that says this is an experiment, the button that [installs it](starting.md#as-an-app-on-your-computer) when the browser can, and **Restart the runtime**, which stops all programs and starts them again.

It draws anew only what has changed, so a button that somebody has just found can still be pressed.

## Where secrets are

- In the browser's own storage, apart from the workspace's files and records. No program can read them there.
- An app's own secret settings, such as a key for a weather service, are kept in the same place. They belong to the workspace, and go when it is deleted.
- A program gets the ones it was allowed as environment variables when it starts. From then on it can do with them what it likes, and the question says so.
- They never appear in Activity, in a notice, in an error message or in the answer of an action.
- A program that has one can still print it, and an AI that runs commands in Terminal can read it there. Harbour OS covers up a secret that it recognises, which helps against accidents and not against intent.
