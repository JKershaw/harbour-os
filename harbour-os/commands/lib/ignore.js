// Page: harbour-os/commands.md. .gitignore rules, for rg.
import fs from "node:fs";
import { glob } from "./regex.js";

/** The rules of one folder's .gitignore, .ignore and .rgignore: (relative path, is folder) -> true, false or null. */
export function rulesOf(dir, files = [".gitignore", ".ignore", ".rgignore"]) {
  const rules = [];
  for (const name of files) {
    let body;
    try { body = fs.readFileSync(dir + "/" + name, "utf8"); } catch { continue; }
    for (let line of body.split("\n")) {
      line = line.replace(/\r$/, "").replace(/(?<!\\) +$/, "");
      if (!line || line[0] === "#") continue;
      const not = line[0] === "!";
      if (not) line = line.slice(1);
      const folders = line.endsWith("/");
      if (folders) line = line.slice(0, -1);
      const anchored = line.includes("/");
      const re = glob(line.replace(/^\//, ""), { path: true });
      rules.push({ not, folders, anchored, re });
    }
  }
  if (!rules.length) return null;
  return (rel, isDir) => {
    let said = null;
    for (const r of rules) {
      if (r.folders && !isDir) continue;
      if (r.re.test(r.anchored ? rel : rel.slice(rel.lastIndexOf("/") + 1))) said = !r.not;
    }
    return said;
  };
}
