// Lines where ours differs from what is on this computer, and why that is meant.
// Any other difference fails the tests.
export default {
  "awk  'RS=\"\"; {print NF}' words.txt": "ours refuses to change RS while a file is being read, and says so",
  "awk 'BEGIN{print 1/3, 10/2, 2^10, 100000*100000, 1e20, -7/2, 3.14159265, 0.1+0.2}'": "this computer has mawk, which prints 1e+20; ours prints whole numbers in full, as gawk does",
  "awk 'BEGIN{x=1/0}'": "mawk allows it; gawk and ours say it is an error",
  "awk": "mawk prints its usage and succeeds",
  "awk 1 src a.txt": "a folder among the files: ours reports it, carries on and fails at the end",
  "cp -r src src/inner": "the original makes a partial copy before refusing; ours refuses at once",
  "cp -n b.txt a.txt": "coreutils 9.4 warns that -n is not portable",
  "mv -n b.txt a.txt": "coreutils 9.4 alone fails here; 9.3 and 9.5 succeed, as ours does",
  "file src/main.js": "ours doesn't guess programming languages from the text",
  "watch -e -n1 -t false": "the original needs a terminal; ours runs without one",
  "timeout 1 watch -t -n 5 echo tick": "the original needs a terminal; ours runs without one",
  "command time -p sh -c 'exit 4' 2>/dev/null; echo $?": "there is no time program on this computer",
  "make 2>/dev/null; echo $?": "this computer has make, and Harbour OS can't",
  "less nothere": "the original writes the message to standard output and succeeds",
  "timeout -s KILL 0.3 sleep 3": "the original kills itself too, which a shell shows as 137 just the same",
};
