#!/bin/sh
# real.sh COLS ROWS CLI.js [arguments]: Claude Code on the real Node of this computer, in tmux (-L niat-cc), to compare with.
# It runs in a world of its own: no network but the stand-in, no home folder but its own, and nothing that this computer is
# signed in with. What it leaves running ends with it, because it is in a world of numbers of its own as well. HOMES is the folder that is its /home/me, with the project in shop. PORT is the stand-in's.
here=$(cd "$(dirname "$0")" && pwd) node=${NODE:-$here/../../../../real/node_modules/node/bin/node} C=$1 R=$2 cli=$3; shift 3
tmux -L niat-cc kill-server 2>/dev/null
cat > "$HOMES.sh" <<I
/usr/bin/python3 -I -c "import socket,fcntl,struct; fcntl.ioctl(socket.socket(),0x8914,struct.pack('16sH14x',b'lo',0x41))"
mount --bind "$HOMES" /mnt
for d in /home /root /run; do mount -t tmpfs tmpfs \$d; done
mkdir -p /home/me && mount --bind /mnt /home/me && mount -t tmpfs tmpfs /mnt
env -i PATH=/usr/bin:/bin PORT=$PORT LOG="$HOMES.log" "$node" "$here/api.cjs" > "$HOMES.api" 2>&1 &
sleep 1
env -i HOME=/home/me PATH=/usr/bin:/bin TERM=xterm-256color LANG=C.UTF-8 SHELL=/bin/bash tmux -L niat-cc -f /dev/null new-session -d -s cc -x $C -y $R -c /home/me/shop \
  "env -i HOME=/home/me PATH=$(dirname "$node"):$(dirname "$(which npm)"):/usr/bin:/bin TERM=xterm-256color LANG=en_US.UTF-8 SHELL=/bin/bash USER=me DISABLE_AUTOUPDATER=1 ANTHROPIC_BASE_URL=http://127.0.0.1:$PORT ANTHROPIC_API_KEY=sk-ant-api03-made-up $node $cli $*; echo ENDED \$?; sleep 100000"
while tmux -L niat-cc has-session 2>/dev/null; do sleep 1; done
kill %1
I
env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin setsid unshare -m -n -p -f --kill-child --mount-proc sh "$HOMES.sh" > "$HOMES.out" 2>&1 &
