#!/usr/bin/env bash
# Idempotent start. After a box restart/replacement run:  /workspace/pumpbot-tracker/updater/start.sh
# (If the folder is gone:  gh repo clone torbarron-rgb/pumpbot-tracker /workspace/pumpbot-tracker  first.)
cd "$(dirname "$0")" || exit 1
mkdir -p state
PID=updater/loop.pid
if [ -f loop.pid ] && kill -0 "$(cat loop.pid)" 2>/dev/null && tr '\0' ' ' < /proc/"$(cat loop.pid)"/cmdline | grep -q "updater/loop.sh\|loop.sh"; then
  echo "already running (pid $(cat loop.pid))"; exit 0
fi
[ -d /workspace/pumpbot ] || { echo "ERROR: /workspace/pumpbot not found, nothing to export"; exit 1; }
git -C .. config user.name >/dev/null 2>&1 || git -C .. config user.name "torbarron-rgb"
git -C .. config user.email >/dev/null 2>&1 || git -C .. config user.email "torbarron-rgb@users.noreply.github.com"
# the box-wide git config points at /usr/bin/gh, which does not exist here; use the real gh for this repo only
git -C .. config --local credential.https://github.com.helper "!$(command -v gh) auth git-credential"
nohup setsid bash ./loop.sh >> loop.log 2>&1 &
echo $! > loop.pid
echo "started (pid $(cat loop.pid)); log: /workspace/pumpbot-tracker/updater/loop.log"
