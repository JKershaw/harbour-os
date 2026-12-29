// What coding agents ask of rg (harbour-os/commands.md), beside the few lines in grep.js.
const repo = "mkdir -p p/.git/info p/build p/sub/deep p/.github; cd p; printf 'node_modules\\n*.log\\n!keep.log\\n/build\\n!.shown\\n' > .gitignore; echo igno.js > .ignore; echo excl.txt > .git/info/exclude; printf 'foo {\\n  bar: 1\\n}\\n' | tee a.js b.ts c.py x.log keep.log excl.txt igno.js build/o.js sub/deep/d.tsx .hidden .shown .github/w.yml sub/README.md > /dev/null; ";
// Given dates of their own, because the order of the original is only certain when they differ.
const dated = `${repo}i=0; for f in sub/deep/d.tsx a.js c.py .hidden b.ts; do i=$((i+1)); touch -d "2020-01-0$i" $f; done; `;
const found = ["", "--hidden", "--no-ignore", "-u", "-uu", "--no-ignore-vcs", "--no-ignore-dot", "-g '*.js'", "-g '!*.js'", "-g /a.js", "-g 'sub/**'", "-g '!sub'", "-g '**/deep/**'", "-g '*.{ts,tsx}'", "-g '!{a,b}.*'", "--iglob '*.JS'", "-t js", "-t ts", "-T js", "--type yaml --hidden", "--max-depth 1", "--hidden --glob '!.git'"];
const lines = ["", "-n", "-o", "-c", "--count-matches", "-v", "-A1", "-B1 -n", "-C1 -n", "--column -n", "--vimgrep", "-l", "-i", "--multiline-dotall -n", "-m1", "-M9 -n", "--color=always -n"];
export default [
  ...found.map((o) => `${repo}rg --files ${o} | sort`),
  ...found.slice(0, 6).map((o) => `${repo}rg ${o} -l foo | sort`),
  `${repo}rg --files sub ../src | sort`, `${repo}cd sub; rg --files .. | sort`, `rm -rf q; mkdir q; echo z > q/.gitignore; echo z > q/z; rg z q`,
  ...["--sort path", "--sortr path", "--sort modified -g '*.{js,ts,tsx,py}'", "--sortr=modified -g '*.{js,ts,tsx,py}'", "--sort=modified --no-ignore --hidden -g '*.{js,ts,tsx,py}' -g '!igno.js' -g '!build'"].map((o) => `${dated}rg --files ${o}`),
  `${dated}rg --sort modified foo -g '*.{js,ts,tsx,py}'`, "rg --files --sort nonsense", "rg --files -t nonsense",
  `${dated}ln -s ../a.js sub/link.js; rg --files --follow --sort path; rg --files --sort path`,
  `mkdir x; echo foo > x/f; ln -s .. x/up; cd x; rg --follow --sort path -l foo 2>/dev/null`,
  ...["ta\\ngam", "(?s)beta.*?eta", "a$\\n^d", "[^e]ta\\n", "\\s+the"].flatMap((p) => lines.map((o) => `rg -U ${o} '${p}' a.txt`)),
  "rg -U --sort path -n 'ta\\ngam' .", "rg -U -F $'beta\\ngamma' a.txt", "rg 'ta\\ngam' a.txt", "rg --multiline-dotall 'beta.*eta' a.txt", "rg -U 'a' bin.dat",
  ...["-M 4", "--max-columns 6", "--max-columns=500", "-M 6 --max-columns-preview", "-M 6 -A1", "-M 6 --column", "-M 6 --color=always", "-M 0", "-M x"].map((o) => `rg ${o} eta a.txt words.txt -j1`),
  ...["\\w+", "\\bcaf\\w", "é", "\\d+", "[[:alpha:]]+", "[a-z&&[^aeiou]]+", "\\p{Han}+", "\\x61", "(?i)HÉLLO", "ö.*$", "\\S+$", "^\\s*$", "[\\w-]+", "(?P<x>n)a", "a{2}", "{", "a{", "(a", "\\q", "(?=a)", "(n)\\1", "o\\b"].map((p) => `rg -o '${p}' utf8.txt words.txt -j1`),
  "rg -P 'a(?= )' words.txt", "rg -P '(.)\\1' words.txt", "printf 'a\\r\\nb\\r\\n' | rg -o '.+$' | base64", "rg -f noeol.txt table.txt utf8.txt", "rg --trim -n banana table.txt", "rg -c -l alpha a.txt", "rg -l -c alpha a.txt",
  "rg --heading -n -j1 alpha a.txt b.txt", "rg -p alpha a.txt", "rg --type-list | head -20",
];
