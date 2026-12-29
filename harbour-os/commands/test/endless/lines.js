// Lines with no end, whose reader has had enough (canon/harbour-os/commands.md). Each one ends with the real commands.
// `endless.test.js` runs them.

/** Written into the folder each line is run in. */
export const files = {
  'forever.sh': '#!/bin/sh\nyes | base64\n',
  'sync.js': "for (;;) process.stdout.write('y\\n');\n",
  'timer.js': "setInterval(() => process.stdout.write('y\\n'), 1);\n",
  'spawns.js': "require('child_process').spawn('yes', { stdio: 'inherit' });\n",
  'execs.js': "process.stdout.write(require('child_process').execSync('yes | base64 | head -1'));\n",
  'big.js': "const b = 'y\\n'.repeat(32768);\nfor (;;) process.stdout.write(b);\n",
  'first.js': "process.stdin.once('data', (d) => { console.log(String(d).split('\\n')[0]); process.exit(); });\n",
};

export default [
  'yes | head -1', 'yes | base64 | head -1', 'seq 1 100000000 | head -1', 'grep -m1 y <(yes)', 'yes | tr y n | head -1',
  'yes | sed s/y/n/ | head -1', 'yes | cat | cat | head -1', "yes | awk '{print}' | head -1", 'yes | cut -c1 | head -1',
  'yes | grep y | head -1', 'yes | paste - - | head -1', 'yes | fold -w 3 | head -1', 'yes | rev | head -1', 'yes | nl | head -1',
  'yes | xargs echo | head -c 8', 'yes | xargs -n1 echo | head -1', 'env yes | head -1', 'timeout 100 yes | head -1',
  'command yes | base64 | head -1', '/usr/bin/yes | /usr/bin/base64 | head -1', '(yes | base64) | head -1', '{ yes; } | head -1',
  'f() { yes | base64; }; f | head -1', 'yes |& head -1', "bash -c 'yes | base64' | head -1", "sh -c 'yes' | head -1",
  'sh forever.sh | head -1', './forever.sh | head -1', 'x=$(yes | base64 | head -1); echo $x', 'echo "$(seq 1 100000000 | head -1)"',
  'yes | while read l; do echo $l; break; done', 'yes | base64 | while read l; do echo $l; break; done', 'while read l; do echo $l; break; done < <(yes | base64)',
  'head -1 <(yes | base64)', 'cat <(yes) | head -1', 'cut -c1 <(yes) | head -1', 'cut -f1 <(yes) | head -1', "awk '{print;exit}' <(yes)", 'sed -n 1{p\\;q} <(yes)', 'yes > >(head -1)',
  'yes | base64 > >(head -1)', 'yes | tee >(head -1) >/dev/null', 'yes | tee copy | head -1; rm copy',
  'node sync.js | head -1', 'node timer.js | head -1', 'node spawns.js | head -1', 'node execs.js', 'yes | node first.js',
  'yes | base64 | node first.js', 'node sync.js | base64 | head -1',
  // Files without an end
  'tr -dc a-z < /dev/urandom | head -c 8 | wc -c', 'cat /dev/urandom | tr -dc a-z | head -c 8 | wc -c', 'cat /dev/urandom | base64 | head -c 8 | wc -c',
  'tr -dc a-z < /dev/urandom | head -c 8', 'cat /dev/urandom | tr -dc a-z | head -c 8', 'cat /dev/urandom | head -c 8 | wc -c',
  'head -c 5 /dev/zero | tr "\\0" a', "tr '\\0' a < /dev/zero | head -c 5", 'base64 /dev/urandom | head -c 20',
  'head -c 100 /dev/zero | wc -c', 'x=$(tr -dc A-Za-z0-9 < /dev/urandom | head -c 12); echo ${#x}', 'od -An -N4 -tx1 /dev/urandom',
  'env cat /dev/urandom | env tr -dc a-z | env head -c 8', 'env base64 /dev/zero | head -c 20', 'env head -c 100 /dev/zero | env wc -c',
  // A `<( )` read by a command whose output goes to a file or a `$( )`
  'grep a <(echo abc) > out.txt 2>/dev/null; cat out.txt', 'echo $(grep a <(echo abc))', 'egrep a <(echo abc) > out.txt 2>/dev/null; cat out.txt', 'fgrep a <(echo abc) > out.txt 2>/dev/null; cat out.txt',
];

/** Some of those, and `node` in more places. */
export const more = [
  'node sync.js | grep y | head -1', 'node sync.js | while read l; do echo $l; break; done', 'x=$(node sync.js | head -1); echo $x',
  'head -1 <(node sync.js)', 'grep -m1 y <(node timer.js)', 'node sync.js > >(head -1)', "bash -c 'node sync.js' | head -1",
];

/** What the real commands don't end either: they are stopped with Ctrl+C or by closing the window. */
export const never = [
  'yes | sed -n 2p | head -1', 'yes | sort | head -1', 'yes > /dev/null', 'while :; do :; done | cat', 'while :; do echo y; done | sort',
  'sleep 100 | cat <(yes) > /dev/null', 'x=$(yes | base64)', 'grep -c x <(node sync.js)', 'node sync.js', 'node sync.js > copy',
  'node sync.js | sort | head -1', 'node big.js > /dev/null',
  'cat /dev/zero > /dev/null', "tr -d '\\0' < /dev/zero", 'tr -dc a-z < /dev/urandom > /dev/null', 'env cat /dev/zero > /dev/null',
];
