// Page: harbour-os/commands.md. Whether this runs in Harbour OS's runtime, which is Node in a browser tab, and not on
// another computer. Node there has no name of its own to go by. What Harbour OS itself says is where the commands are:
// in /home/me/.harbour-os. `HARBOUR_IN_TAB` (1 or 0) says it otherwise, for tests.
import { fileURLToPath } from "node:url";
export const inTab = process.env.HARBOUR_IN_TAB ? process.env.HARBOUR_IN_TAB === "1" : fileURLToPath(import.meta.url).startsWith("/home/me/.harbour-os/");
