# Pump Bot Tracker

Live tracker for a pump.fun momentum trading bot on Solana (bot wallet `CiVLxyHxyHa7bNhVZqLa3MzsW4g93tS6ntrAK16r6js2`, started 8 Dec 2026 with 0.30 SOL).

Live: https://torbarron-rgb.github.io/pumpbot-tracker/

- `index.html` + `app.js`: static page. Reads `data.json`, and every ~45 s reads the wallet balance from a public Solana RPC and SOL/USD from CoinGecko so the headline number is near real time between pushes.
- `data.json`: sanitized snapshot, pushed from the bot's box. PnL, win rate and per-trade results are computed from on-chain wallet movements (the bot's own log is shown only when it disagrees).
- `updater/`: box-side loop (`start.sh` / `stop.sh`) that exports `data.json` every ~4 min and pushes only when something meaningful changed (or every 10 min as a heartbeat).

No keys or secrets are in this repo: only the wallet's public address, trade results and the bot's public strategy settings.
