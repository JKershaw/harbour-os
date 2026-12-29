// Page: harbour-os/commands.md. Things that can't work here say so by name.
import path from "node:path";
import { run, err } from "../lib/cli.js";
const name = path.basename(process.argv[1]);
run(name, async () => {
  const why = name === "sudo" ? "there is no administrator here, so run the command without it"
    : /^apt|brew/.test(name) ? "system packages can't be installed here; npm packages can"
    : name === "docker" ? "containers can't run inside a browser tab"
    : "it needs native programs, and only JavaScript and WebAssembly run here";
  err(`${name}: ${name} doesn't work in Harbour OS: ${why}\n`);
  return 127;
});
