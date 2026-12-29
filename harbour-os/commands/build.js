// Page: harbour-os/commands.md. `node commands/build.js OUT` fills OUT with what belongs in /home/me/.harbour-os.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ALIASES = { rg: "rg", pkill: "pgrep", "[": "test", "xdg-open": "open", gunzip: "gzip" };
/** What the desktop names itself, so it lies at the top of OUT/lib. */
const FOR_NODE = ["for-node.cjs", "print-to-file.cjs", "run-line.cjs"];
const CANT = ["make", "gcc", "g++", "cc", "c++", "clang", "clang++", "cmake", "cargo", "rustc", "go", "docker", "sudo", "apt", "apt-get", "brew"];


export async function build(out) {
  out = path.resolve(out);
  // The libraries that `bash` and `git` are packed with, the first time.
  if (["esbuild", "just-bash", "isomorphic-git"].some((name) => !fs.existsSync(path.join(here, "node_modules", name)))) {
    const { status } = spawnSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: here, stdio: ["ignore", 2, 2], shell: process.platform === "win32" });
    if (status !== 0) throw new Error(`the libraries could not be installed: run npm ci in ${here}`);
  }
  const bin = path.join(out, "bin"), lib = path.join(out, "lib");
  fs.mkdirSync(bin, { recursive: true });
  const top = new Set(FOR_NODE.map((name) => path.join(here, "lib", name)));
  for (const part of ["small", "lib"]) fs.cpSync(path.join(here, part), path.join(lib, part), { recursive: true, filter: (from) => !top.has(from) });
  for (const name of FOR_NODE) fs.copyFileSync(path.join(here, "lib", name), path.join(lib, name));
  // Says that these two folders are modules, whatever is above OUT, and says it for no others.
  for (const part of ["small", "lib"]) fs.writeFileSync(path.join(lib, part, "package.json"), '{ "type": "module" }\n');

  // `git` asks the desktop for a token here. The runtime can't watch a folder that isn't there.
  fs.mkdirSync(path.join(out, "ask"), { recursive: true });

  const commands = {};
  for (const file of fs.readdirSync(path.join(here, "small"))) {
    const name = file.replace(/\.js$/, "");
    if (name !== "cant") commands[name] = name;
  }
  for (const [alias, to] of Object.entries(ALIASES)) commands[alias] = to;
  for (const name of CANT) commands[name] = "cant";
  for (const [name, file] of Object.entries(commands)) {
    // import() works whether Node takes this file for a module or not.
    fs.writeFileSync(path.join(bin, name), `#!/usr/bin/env node\nimport("../lib/small/${file}.js");\n`);
    fs.chmodSync(path.join(bin, name), 0o755);
  }

  // The other builder's parts.
  for (const part of ["bash", "git"]) {
    const script = path.join(here, part, "build.js");
    if (!fs.existsSync(script)) continue;
    const module = await import(pathToFileURL(script));
    await (module.build ?? module.default?.build)(out);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) {
    console.error("usage: node commands/build.js OUT");
    process.exit(2);
  }
  await build(process.argv[2]);
}
