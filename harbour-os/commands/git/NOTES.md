# git: what it can't do, and what was decided

Built from `canon/harbour-os/commands.md`.

## What it can't do

- Any command the page doesn't name ends with 1 and says so: `rebase`, `reflog`, `worktree`, `submodule`, `bisect` and others. `git pull` won't rebase either.
- It doesn't run hooks. `commit` says so when there is one it would have run.
- `show` of a tag and then its commit prints the commit twice.
- `cat-file` has no `--batch`. `rev-list` lists commits only (no `--objects`, `--format`), and `--left-right` only with `--count`. `diff-tree` has no `-t` or `--stdin`. `merge-base` takes two commits.
- `grep` has no `--and`, `--or`, `-f`, `-p`, `--no-index` or `--max-depth`. With `-P` the patterns are JavaScript's.
- `clean` has no `-i`, and leaves a repository inside the project alone, also with `-ff`.
- `apply` leaves marks only with `--3way`, as the original does, and has no `--stat`, `--reject` or binary patches. It has no `--continue` or `--abort`: the original has none either.
- It can't open an editor. `commit` and `tag -a` need `-m` or `-F`. `commit --amend` without a message keeps the old one when it isn't in a terminal.
- `git diff` during a conflict names the file but doesn't show the combined `diff --cc`, and says so. `git show` of a merge shows no changes.
- No `add -p`, `diff --check`, `diff --word-diff`, `blame --porcelain`, `status --porcelain=v2`, `stash --all`, `fetch --unshallow`, `clone --bare` or submodules. Each is an error.
- Whatever it can't do ends with 1 and `error: Harbour's git can't do '…'`. `rebase` and the other commands it doesn't have end with 1 too.
- Projects with submodules can't be fetched: `clone --recurse-submodules` says so.
- `merge` takes one branch at a time and no `-X`. With several common ancestors it uses the first, where the original merges them.
- It reaches only `https://`, `http://` and folders on the same computer. `git@github.com:a/b` is turned into `https://github.com/a/b`.
- It can't clone over the network from a server whose main branch doesn't exist ("Could not find HEAD").
- It doesn't pack the project (`gc`), check signatures or use `.gitattributes`. Projects using SHA-256 can't be read.
- It shows progress while cloning only with `--progress`: how many MiB have come. The Store uses that. How many there will be isn't known.

## What was decided

- The `isomorphic-git` library does only the talking to servers. Status, diffs, merging, the index and everything printed are ours, because programs read git's output and the library has none of its own.
- Differences are chosen by git's own method, so patches are the same to the letter.
- `GITHUB_TOKEN` is sent only to `github.com`, and only after it asks for a name and password. The same goes for a token from the desktop (`src/ask.js`). What the two say to each other is in `../NOTES.md`, under "The pieces for the desktop".
- `-c`, `-C`, `--git-dir` and `--work-tree` work. Colour appears only in a terminal, and there is no pager.

## What npm asks for

To install a project from a `git+` address, `npm` asks `ls-remote`, `clone --mirror` or `clone --depth=1`, `config --show-scope`, `rev-parse --revs-only` and `checkout`. `npm` 11 installed from a server of the real `git` over HTTP, and from a folder: the default branch, a tag, a branch, a full commit number, `#semver:` and `#pull/N`. It was not tried against GitHub.

## Testing

`node --test git/test/git.test.js`. Each case is a script run with the real git and with ours; afterwards the real git looks at both projects, with `fsck` too.
