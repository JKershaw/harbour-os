// The commands that came later. For harbour-os/commands.md, "The ones we need" and `wget`.
export default [
  "cmp a.txt b.txt", "cmp a.txt a.txt", "cmp -s a.txt b.txt", "cmp -l a.txt b.txt", "cmp -b a.txt b.txt", "cmp noeol.txt a.txt", "cmp empty a.txt", "cmp nothere a.txt", "cat b.txt | cmp a.txt -", "cmp -n 5 a.txt b.txt",
  "fmt words.txt", "fmt -w 20 a.txt", "echo 'the quick brown fox jumps over the lazy dog and then some more words come along to fill the line up nicely, again and again until it wraps.' | fmt", "printf 'one two three four five six seven eight nine ten.  Eleven twelve.\\n\\n  indented text that goes on\\n  and on\\n' | fmt -w 24", "fmt -s -w 10 a.txt table.txt", "fmt -u table.txt", "fmt nothere",
  "shuf -n3 -i 1-3 | sort", "shuf a.txt | sort", "shuf -e x y z | sort", "shuf -i 5-5", "shuf -n 0 a.txt", "shuf -o out.txt -i 1-1; cat out.txt", "shuf nothere", "shuf -r -n3 -e q",
  "truncate -s 5 a.txt", "truncate -s 0 a.txt b.txt", "truncate -s +3 noeol.txt", "truncate -s -2 noeol.txt", "truncate -s 1K newfile", "truncate -c -s 3 nothere", "truncate a.txt", "truncate -r noeol.txt a.txt", "truncate -s '<4' a.txt",
  "id", "id -u", "id -un", "id -g", "id -gn", "id -G", "id -Gn", "id nobody", "id nosuchuser",
  "nproc", "nproc --all", "nproc --ignore=1000",
  "tty", "tty -s; echo $?", "echo | tty",
  "free -h | head -1 | tr -s ' '", "free | awk 'NR>1{print $1}'",
  "cp a.txt c.txt; diff -u a.txt b.txt > p; patch c.txt p; cat c.txt", "diff -u a.txt b.txt > p; patch < p; cat a.txt", "diff -u a.txt b.txt > p; patch -i p -o out a.txt; cat out; chmod 644 out", "diff -u a.txt b.txt > p; patch -s a.txt p; patch -R a.txt p; cat a.txt",
  "diff -u a.txt b.txt > p; patch --dry-run a.txt p; cat a.txt", "diff -u a.txt b.txt > p; patch a.txt p; patch -f a.txt p; echo $?; ls", "diff -u a.txt b.txt > p; patch -N a.txt p; patch -N a.txt p; echo $?", "diff -u a.txt b.txt > p; printf 'zzz\\n' > c; patch c p; echo $?; ls; cat c.rej | tail -n +3",
  "mkdir x y; cp a.txt x/f; cp b.txt y/f; diff -ru x y > p; cp a.txt f; patch -p1 < p; cat f; rm p", "diff -u a.txt b.txt | sed 's/a.txt/sub\\/new/;s/^--- .*/--- \\/dev\\/null/' > p; patch -p0 < p; echo $?",
  "zip -q z.zip a.txt b.txt; unzip -p z.zip a.txt", "zip z.zip a.txt | sed 's/(.*//'; unzip -l z.zip | awk '{print $4}'", "zip -qr z.zip src; unzip -Z1 z.zip | sort", "zip -qr z.zip src -x '*.md'; rm -r src; unzip -q z.zip; cat src/lib/util.js", "zip -qj z.zip src/lib/util.js; unzip -Z1 z.zip", "zip -q z a.txt; ls z*", "zip z.zip nothere; echo $?", "zip -q z.zip a.txt; zip -q z.zip b.txt; zip -qd z.zip a.txt; unzip -Z1 z.zip", "cat a.txt | zip -q z.zip -; unzip -p z.zip", "zip -q - a.txt > z.zip; unzip -p z.zip | head -2",
];
