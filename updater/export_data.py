#!/usr/bin/env python3
"""Export a sanitized data.json for the pump.fun bot tracker.

READ-ONLY towards /workspace/pumpbot: runs dashboard_data.py --no-cursor, reads status/state/log files,
and asks the PUBLIC Solana RPC about the (public) wallet. Never reads /workspace/pumpbot/secrets.
Usage: export_data.py OUT.json
"""
import json, os, re, subprocess, sys, time, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

BOT = "/workspace/pumpbot"
HERE = os.path.dirname(os.path.abspath(__file__))
STATE = os.path.join(HERE, "state")
TXCACHE = os.path.join(STATE, "txcache.json")
TZ = ZoneInfo("Europe/Madrid")
WALLET = "CiVLxyHxyHa7bNhVZqLa3MzsW4g93tS6ntrAK16r6js2"
START_SOL = 0.3
START_TS = datetime.fromisoformat("2026-12-08T15:33:00+01:00").timestamp()   # funding landed ~15:33
LIVE_TS = datetime.fromisoformat("2026-12-08T15:34:00+01:00").timestamp()    # bot armed 15:34 Madrid
RPC = "https://api.mainnet-beta.solana.com"


def jload(p, d=None):
    try:
        with open(p) as f:
            return json.load(f)
    except Exception:
        return d


def rpc(method, params, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(RPC, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                         {"content-type": "application/json"})
            r = json.load(urllib.request.urlopen(req, timeout=20))
            if "result" in r:
                return r["result"]
        except Exception:
            pass
        time.sleep(1.5 * (i + 1))
    return None


# ---------- redaction ----------
RED = [
    (re.compile(r"api-key=[^\s\"'&)]+", re.I), "api-key=[redacted]"),
    (re.compile(r"https?://[^\s\"']*helius[^\s\"']*", re.I), "[rpc-url]"),
    (re.compile(r"[\w./-]*secrets/[\w./-]*"), "[redacted-path]"),
    (re.compile(r"\[\s*\d{1,3}(\s*,\s*\d{1,3}){30,}\s*\]"), "[redacted-bytes]"),
]


def clean(x, limit=1200):
    if isinstance(x, str):
        for rx, rep in RED:
            x = rx.sub(rep, x)
        return x[:limit]
    if isinstance(x, list):
        return [clean(i, limit) for i in x]
    if isinstance(x, dict):
        return {k: clean(v, limit) for k, v in x.items()}
    return x


# ---------- on-chain tx cache ----------
def load_cache():
    return jload(TXCACHE, {}) or {}


def refresh_chain(cache, want_sigs):
    """Fetch recent wallet signatures (1 call) + any signatures we need that aren't cached."""
    sigs = rpc("getSignaturesForAddress", [WALLET, {"limit": 100}]) or []
    need = []
    for s in sigs:
        if s["signature"] not in cache and not s.get("err"):
            need.append((s["signature"], s.get("blockTime")))
    for sg in want_sigs:
        if sg not in cache and sg not in [n[0] for n in need]:
            need.append((sg, None))
    for sig, bt in need[:40]:
        tx = rpc("getTransaction", [sig, {"encoding": "json", "maxSupportedTransactionVersion": 0}], tries=2)
        if not tx:
            continue
        try:
            keys = tx["transaction"]["message"]["accountKeys"]
            i = keys.index(WALLET)
            m = tx["meta"]
            cache[sig] = {"t": tx.get("blockTime") or bt, "d": (m["postBalances"][i] - m["preBalances"][i]) / 1e9,
                          "post": m["postBalances"][i] / 1e9, "err": bool(m.get("err"))}
        except Exception:
            continue
        time.sleep(0.25)
    return cache


def main(out):
    os.makedirs(STATE, exist_ok=True)
    now = time.time()
    r = subprocess.run([sys.executable, os.path.join(BOT, "dashboard_data.py"), "--no-cursor"], capture_output=True, text=True, timeout=60, cwd=BOT)
    dd = json.loads(r.stdout)
    st = jload(os.path.join(BOT, "status.json"), {}) or {}
    cfg = jload(os.path.join(BOT, "config.json"), {}) or {}
    pos = jload(os.path.join(BOT, "state", "positions-live.json"), {}) or {}
    closed_pos = [p for p in pos.get("closed", []) if not p.get("shadow")]
    open_src = [p for p in (st.get("open_positions") or []) if not p.get("shadow")]

    want = [s for p in closed_pos for s in p.get("sigs", [])]
    cache = refresh_chain(load_cache(), want)
    json.dump(cache, open(TXCACHE, "w"))

    sol_usd = (dd.get("balance") or {}).get("sol_usd") or st.get("sol_usd") or 0
    bal = (dd.get("balance") or {}).get("sol")
    equity = (dd.get("balance") or {}).get("equity_sol") or bal or 0

    # entry mcap by mint+time from dashboard_data's closed list
    mc = {}
    for c in dd.get("closed_trades", []):
        mc.setdefault(c["mint"], []).append(c.get("entry_mcap_usd"))

    # ----- closed trades: chain-verified PnL -----
    trades = []
    for p in sorted(closed_pos, key=lambda x: x.get("closed") or 0):
        sigs = p.get("sigs", [])
        txs = [cache.get(s) for s in sigs]
        verified = None
        spent = None
        if sigs and all(txs):
            verified = sum(t["d"] for t in txs)
            spent = -sum(t["d"] for t in txs if t["d"] < 0)
        bot_pnl = p.get("realized")
        cost = p.get("cost_sol")
        pnl = verified if verified is not None else bot_pnl
        pct = (pnl / spent * 100) if (verified is not None and spent) else (pnl / cost * 100 if (pnl is not None and cost) else None)
        mism = verified is not None and bot_pnl is not None and abs(verified - bot_pnl) > 0.004
        trades.append({
            "symbol": p.get("symbol"), "mint": p.get("mint"),
            "opened": p.get("opened"), "closed": p.get("closed"),
            "held_s": round((p.get("closed") or 0) - (p.get("opened") or 0)),
            "pnl_sol": round(pnl, 6) if pnl is not None else None,
            "pnl_pct": round(pct, 1) if pct is not None else None,
            "bot_pnl_sol": round(bot_pnl, 6) if bot_pnl is not None else None,
            "verified": verified is not None,
            "mismatch": bool(mism),
            "reasons": p.get("reasons") or [],
            "peak_pct": round(p.get("peak_pct"), 1) if p.get("peak_pct") is not None else None,
            "entry_mcap_usd": (mc.get(p.get("mint")) or [None])[0],
            "size_sol": round(spent if spent else (cost or 0), 4),
            "sigs": [s[:12] for s in sigs[:1]] + [],
            "buy_sig": sigs[0] if sigs else None,
        })
    trades_rev = trades[::-1]

    # ----- open positions -----
    opens = []
    for p in open_src:
        opens.append({
            "symbol": p.get("symbol"), "mint": p.get("mint"), "opened": p.get("opened"),
            "size_sol": round(p.get("cost_sol") or 0, 4), "pnl_pct": round(p.get("pnl_pct") or 0, 1),
            "unrealized_sol": round(p.get("unrealized_sol") or 0, 5), "held_s": p.get("held_s"),
            "peak_pct": round(p.get("peak_pct") or 0, 1) if p.get("peak_pct") is not None else None,
            "mcap_usd": p.get("mcap_usd"),
        })

    # ----- equity history (settled points only: no position open) -----
    iv = [(p["opened"] - 3, p["closed"] - 3) for p in closed_pos if p.get("opened") and p.get("closed")]
    iv += [(p["opened"] - 3, now + 1) for p in open_src if isinstance(p.get("opened"), (int, float))]
    hist = [[round(START_TS), START_SOL]]
    for sg, t in sorted(cache.items(), key=lambda kv: kv[1]["t"] or 0):
        if not t["t"] or t["t"] <= START_TS + 5 or t["err"]:
            continue
        if any(a <= t["t"] < b for a, b in iv):
            continue
        hist.append([t["t"], round(t["post"], 6)])
    hist.append([round(now), round(equity, 6)])
    # equity at midnight (Madrid) for "today"
    mid = datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    base_today = START_SOL
    for t, v in hist[:-1]:
        if t < mid:
            base_today = v
    peak = max(v for _, v in hist)
    mdd = 0.0
    run = hist[0][1]
    for _, v in hist:
        run = max(run, v)
        mdd = max(mdd, (run - v) / run if run else 0)

    wins = [t for t in trades if (t["pnl_sol"] or 0) > 0]
    losses = [t for t in trades if (t["pnl_sol"] or 0) <= 0]
    verified_sum = sum(t["pnl_sol"] or 0 for t in trades)
    bot_sum = (dd.get("pnl") or {}).get("realized_pnl_sol")
    pnl_sol = equity - START_SOL

    # ----- mode -----
    mode = dd.get("mode") or {}
    proc = dd.get("process") or {}
    kill = bool(st.get("kill_file")) or os.path.exists(os.path.join(BOT, "KILL"))
    panic = bool(st.get("panic_file")) or os.path.exists(os.path.join(BOT, "PANIC"))
    halt_reason = st.get("halt_reason")
    if not proc.get("alive"):
        mk, ml, md = "offline", "OFFLINE", "Bot process is not running or its status is stale."
    elif panic or halt_reason:
        mk, ml, md = "halted", "HALTED", halt_reason or "PANIC file present: selling everything and halting."
    elif kill:
        mk, ml, md = "paused", "BUYS PAUSED", "New buys are paused (kill switch). Open positions are still managed."
    elif not st.get("armed"):
        mk, ml, md = "watch", "WATCH ONLY", "Disarmed: signals are logged but nothing is traded."
    else:
        mk, ml, md = "live", "LIVE", "Trading live with real SOL."

    # ----- strategy card (whitelist; never exports RPC/endpoints) -----
    e, x = cfg.get("entry", {}), cfg.get("exit", {})
    strategy = {
        "position_size_sol": cfg.get("position_size_sol"), "max_concurrent": cfg.get("max_concurrent_positions"),
        "daily_loss_limit_sol": cfg.get("daily_loss_limit_sol"), "equity_floor_fraction": cfg.get("equity_floor_fraction"),
        "equity_floor_sol": (st.get("equity_floor") if st.get("equity_floor") else None),
        "fee_reserve_sol": cfg.get("fee_reserve_sol"),
        "entry": {k: e.get(k) for k in ["min_unique_buyers_short", "short_window_s", "min_unique_buyers_long", "long_window_s",
                                       "min_buy_sell_sol_ratio", "min_buy_sell_count_ratio", "mcap_min_usd", "mcap_max_usd",
                                       "max_curve_progress_pct", "max_creator_pct", "max_single_wallet_pct", "min_holders",
                                       "min_age_s", "max_age_min"]},
        "exit": {k: x.get(k) for k in ["stop_loss_pct", "take_profit_tiers", "trailing_activate_pct", "trailing_drawdown_pct",
                                       "max_hold_min", "sellers_window_s", "sellers_min_ratio", "stale_no_trade_s"]},
        "slippage": {"buy_pct": (cfg.get("execution") or {}).get("buy_slippage_pct"),
                     "sell_pct": (cfg.get("execution") or {}).get("sell_slippage_pct")},
    }

    # ----- signals -----
    sigs_recent = []
    for s in (dd.get("signals") or {}).get("recent", [])[:15]:
        sigs_recent.append({k: s.get(k) for k in ["time", "symbol", "mint", "mcap_usd", "buyers_30s", "buyers_2m", "action", "result", "blocked"]})

    # ----- lessons -----
    L = os.path.join(BOT, "learning")
    summary = None
    try:
        summary = open(os.path.join(L, "summary.md")).read()[:9000]
    except Exception:
        pass
    adj = []
    try:
        for line in open(os.path.join(L, "adjustments.jsonl")).read().splitlines()[-25:]:
            try:
                adj.append(json.loads(line))
            except Exception:
                pass
    except Exception:
        pass

    data = {
        "schema": 1,
        "updated": datetime.fromtimestamp(now, TZ).isoformat(timespec="seconds"),
        "updated_ts": round(now),
        "wallet": WALLET,
        "start": {"sol": START_SOL, "ts": round(START_TS), "live_ts": round(LIVE_TS)},
        "mode": {"kind": mk, "label": ml, "detail": md, "armed": bool(st.get("armed")), "kill": kill, "panic": panic,
                 "uptime_s": st.get("uptime_s"), "status_age_s": proc.get("status_age_s")},
        "balance": {"sol": bal, "equity_sol": round(equity, 6), "usd": round(equity * sol_usd, 2) if sol_usd else None, "sol_usd": sol_usd},
        "pnl": {"sol": round(pnl_sol, 6), "usd": round(pnl_sol * sol_usd, 2) if sol_usd else None,
                "pct": round(pnl_sol / START_SOL * 100, 2),
                "today_sol": round(equity - base_today, 6), "today_usd": round((equity - base_today) * sol_usd, 2) if sol_usd else None,
                "today_pct": round((equity - base_today) / base_today * 100, 2) if base_today else None,
                "peak_sol": round(peak, 6), "max_drawdown_pct": round(mdd * 100, 2)},
        "stats": {"trades": len(trades), "wins": len(wins), "losses": len(losses),
                  "win_rate": round(len(wins) / len(trades), 4) if trades else None,
                  "avg_win_sol": round(sum(t["pnl_sol"] for t in wins) / len(wins), 5) if wins else None,
                  "avg_loss_sol": round(sum(t["pnl_sol"] for t in losses) / len(losses), 5) if losses else None,
                  "best": max(trades, key=lambda t: t["pnl_sol"] or 0)["symbol"] if trades else None,
                  "worst": min(trades, key=lambda t: t["pnl_sol"] or 0)["symbol"] if trades else None,
                  "chain_realized_sol": round(verified_sum, 6), "bot_reported_realized_sol": bot_sum,
                  "bookkeeping_mismatch": bool(bot_sum is not None and abs(bot_sum - verified_sum) > 0.005),
                  "signals_total": (dd.get("signals") or {}).get("total")},
        "equity_history": hist[-600:],
        "open_positions": opens,
        "closed_trades": trades_rev[:100],
        "signals": sigs_recent,
        "strategy": strategy,
        "lessons": {"summary_md": summary, "adjustments": adj},
        "shadow": {"closed_trades": (dd.get("shadow") or {}).get("closed_trades"), "win_rate": (dd.get("shadow") or {}).get("win_rate"),
                   "realized_pnl_sol": (dd.get("shadow") or {}).get("realized_pnl_sol")},
    }
    data = clean(data)
    s = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    for bad in ("api-key", "secrets/", "helius-rpc", "bot-wallet.json"):
        if bad in s.lower():
            sys.exit(f"REFUSING to write: sanitized output still contains '{bad}'")
    tmp = out + ".tmp"
    with open(tmp, "w") as f:
        f.write(json.dumps(data, indent=1, ensure_ascii=False))
    os.replace(tmp, out)


if __name__ == "__main__":
    main(sys.argv[1])
