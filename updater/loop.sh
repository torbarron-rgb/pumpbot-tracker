#!/usr/bin/env bash
# Runs forever: one update cycle every INTERVAL seconds. Started by start.sh (nohup).
cd "$(dirname "$0")/.." || exit 1
INTERVAL="${INTERVAL:-240}"
while true; do
  echo "[$(date '+%F %T')] cycle"
  timeout 300 python3 updater/update.py 2>&1 | tail -3
  sleep "$INTERVAL"
done
