#!/usr/bin/env python3
"""One update cycle: export sanitized data.json, commit + push only if it meaningfully changed
(or if the last push is >= HEARTBEAT seconds old). Safe to run any time; read-only towards the bot."""
import json, os, subprocess, sys, time, hashlib
from datetime import datetime
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEARTBEAT = 600
STATE = os.path.join(REPO, "updater", "state"); os.makedirs(STATE, exist_ok=True)
MARK = os.path.join(STATE, "last_push.json")

def sh(*a, check=True):
    return subprocess.run(a, cwd=REPO, capture_output=True, text=True, check=check)

def sig(d):
    """Hash of the parts that matter; ignores clocks, USD values, signal feed and open-position ticks."""
    keep = {"mode": d["mode"]["kind"], "bal": round(d["balance"]["equity_sol"], 3),
            "trades": [(t["mint"], t["pnl_sol"]) for t in d["closed_trades"]],
            "open": sorted(p["mint"] for p in d["open_positions"]),
            "lessons": d["lessons"], "strategy": d["strategy"], "hist": d["equity_history"][:-1]}
    return hashlib.sha1(json.dumps(keep, sort_keys=True).encode()).hexdigest()

def main():
    out = os.path.join(REPO, "data.json.new")
    r = subprocess.run([sys.executable, os.path.join(REPO, "updater", "export_data.py"), out], capture_output=True, text=True, timeout=240)
    if r.returncode != 0:
        print("export failed:", (r.stderr or r.stdout)[-400:]); return 1
    new = json.load(open(out))
    last = json.load(open(MARK)) if os.path.exists(MARK) else {}
    s = sig(new)
    if s == last.get("sig") and time.time() - last.get("t", 0) < HEARTBEAT:
        os.remove(out); print("no meaningful change"); return 0
    sh("git", "pull", "-q", "--rebase", "--autostash", "origin", "main", check=False)
    os.replace(out, os.path.join(REPO, "data.json"))
    sh("git", "add", "data.json")
    if sh("git", "diff", "--cached", "--quiet", check=False).returncode == 0:
        print("data.json identical"); return 0
    why = "trade/mode change" if s != last.get("sig") else "heartbeat"
    msg = "Data %s (%s) eq %.4f SOL" % (datetime.fromtimestamp(new["updated_ts"]).strftime("%-d %b %H:%M"), why, new["balance"]["equity_sol"])
    sh("git", "commit", "-q", "-m", msg)
    p = sh("git", "push", "-q", "origin", "main", check=False)
    if p.returncode != 0:
        print("push failed:", p.stderr[-300:]); sh("git", "reset", "-q", "--soft", "HEAD~1", check=False); return 1
    json.dump({"sig": s, "t": time.time()}, open(MARK, "w"))
    print("pushed:", msg); return 0

if __name__ == "__main__":
    sys.exit(main())
