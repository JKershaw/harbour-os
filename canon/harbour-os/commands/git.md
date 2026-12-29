# git

It does what people and coding agents use every day: `init`, `clone`, `status` (also `--porcelain` and `-s`), `add`, `rm`, `mv`, `commit`, `log`, `show`, `diff` (also `--cached`, `--stat` and `--name-only`), `branch`, `switch`, `checkout`, `restore`, `reset`, `merge`, `tag`, `remote`, `fetch`, `pull`, `push`, `stash`, `config`, `rev-parse`, `ls-files`, `revert`, `cherry-pick`, `apply` (also `--reverse`, `--check` and `--cached`), `clean`, `grep`, `shortlog`, `describe` and `blame`.

- Programs also ask for what lies beneath: `cat-file` with `-e`, `-t`, `-s` and `-p`, `ls-tree` with `-r` and `--name-only`, `rev-list` with `--count`, `merge-base`, `show-ref`, `symbolic-ref`, `for-each-ref` with `--format` and `diff-tree`.
- `log --graph` draws the lines at the side. `log -m` shows a merge once for each parent. `--abbrev=N` and `--no-abbrev` hold wherever a name is shown, in `branch -v` too.
- `revert`, `cherry-pick` and `apply` stop at a conflict as the original does, with the marks in the file, and `--continue` and `--abort` go on from there or back.
- Its output looks like the original's, because programs read it. When it writes to a terminal it uses colour and no pager.
- For a private project, and to send anything, it needs a key. If somebody has set `GITHUB_TOKEN` in the environment themselves, it uses that.
- Otherwise it asks the desktop [for a key to this one project](../settings/github.md#what-git-may-do), as [described there](desktop.md#git-asking-for-github), and waits. Where there is no word in `HARBOUR_ASK` it goes on without one.
- It never prints a key, never writes one into a file, and never gives one to a program that it starts.
- Without a name and address to sign a commit with, it says how to set them, as the original does.
- Anything else ends with 1 and says that Harbour's git can't do it.

`git` can't rebase and doesn't run hooks. It says so when asked, rather than doing something else.

Canon reads the history of its pages with `git log --raw -z --no-abbrev`, so `git log` knows those, and `--no-abbrev` writes the names of commits and files in full.

Made with [Shell commands](../../packs/shell-commands.md).
