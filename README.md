# Solana Narrative Rotation Tracker

Which Solana sectors are gaining or losing market share, week on week — and what it means.

A dashboard plus an auto-written weekly note, generated from live CoinGecko and GeckoTerminal data. Built for the Superteam Earn **Long Tail: Analytics, Data & Media with Coingecko Data** hackathon track.

## What it does

Given the Solana ecosystem on CoinGecko, it:

1. **Builds the Solana narrative market** — the top 500 coins in CoinGecko's `solana-ecosystem` category, minus SOL (the base-layer asset, shown for context), minus stablecoins, wrapped / bridged assets and dollar-pegged yield tokens. Those are not narrative tokens and their global market caps would drown the rotation signal.
2. **Splits it into sectors** — Meme, AI, DePIN, Gaming, RWA, Payments, DeFi. Each coin belongs to exactly one sector (the first theme it matches, in that priority order), so the sector shares sum to 100% of the narrative market. Coins in no tracked theme go to "Other".
3. **Measures rotation** — each sector's share of the narrative market now versus a week ago, ranked by the change in percentage points. The week-ago market cap of each coin is estimated from its current market cap and its reported 7-day price change (which assumes supply was roughly flat over the week), so the week-ago shares are labelled estimates.
4. **Grounds it in Solana** — the sectors come from Solana-ecosystem coins, and GeckoTerminal adds live Solana DEX context (the busiest pools by 24h volume, plus the top pool of the fastest-moving sector's largest coin).
5. **Writes the insight** — a short plain-language takeaway per sector, generated from that sector's own numbers, plus a ranked dashboard and a weekly note. No figure is invented; where a source is unavailable the item is marked as such.

## Run it

```bash
node main.js                 # builds output/dashboard.html and output/note.md
node main.js --out <dir>     # write outputs to <dir>
node main.js --no-cache      # ignore the disk cache and refetch everything
node main.js --json          # also write output/rotation.json (the raw numbers)
```

Node 20 or newer. **Zero dependencies** — it uses the built-in `fetch`. Open `output/dashboard.html` in a browser; `output/note.md` is the weekly note.

## What CoinGecko does in this project

All market data comes from the CoinGecko API — the Pro API when `CG_API_KEY` is set (a local `.env` file, never committed, or the environment), otherwise the free public API:

- `/coins/categories` — the theme categories and their market caps.
- `/coins/markets?category=…` — the top coins in the Solana ecosystem and in each theme, with market caps and 7-day / 24-hour price changes.
- `/coins/{id}/market_chart` — 7-day market-cap history for the top coin of each of the three fastest-moving sectors, used to show real trajectories (not the estimate).
- `/global` — overall crypto market context (total market cap, BTC dominance).
- `/coins/{id}` — only to find a coin's Solana contract (mint) address, so its GeckoTerminal pools can be shown.

GeckoTerminal (also free, no key) supplies the Solana DEX side: trending pools by 24h volume, and the top pools of the fastest-moving sector's largest coin.

Responses are cached on disk for 10 minutes (`.cache/`, ignored by git) and requests are spaced out with retries, so a second run is fast and a rate limit (HTTP 429) is retried with backoff instead of failing.

## Method — read this before trusting a number

- **Universe.** Top 500 coins in CoinGecko's `solana-ecosystem` category. SOL is excluded from the narrative market (it is the chain's base asset, shown separately for context). Stablecoins, wrapped / bridged assets and dollar-pegged yield tokens are excluded (see `src/rotation.js` `EXCLUDE_IDS` and the name/price heuristic). A coin pinned at $1 that barely moved all week is treated as dollar-pegged.
- **Sectors.** Meme (`solana-meme-coins`), AI (`artificial-intelligence` + `ai-agents`), DePIN (`depin`), Gaming (`gaming`), RWA (`real-world-assets-rwa`), Payments (`payment-solutions`), DeFi (`decentralized-finance-defi`). Priority order for assignment is Meme, AI, DePIN, Gaming, RWA, Payments, DeFi.
- **Week on week.** `mcap7d = mcapNow / (1 + chg7d/100)` per coin, summed per sector and for the total. Coins with no 7-day figure are assumed flat. The week-ago shares are estimates.
- **Market caps are global.** CoinGecko's ecosystem categories list tokens with a Solana presence; they do not split a token's market cap by chain. A few large multi-chain tokens are therefore included at full global value. The top coin of each sector is shown so the concentration is visible.
- **No advice.** This is a rotation tracker, not investment advice. It describes where market-cap share moved; it does not predict where it moves next.

## Project layout

```
main.js                 entrypoint: fetch -> compute -> render
src/http.js             cached fetch with retry/backoff and polite spacing
src/coingecko.js        CoinGecko API client (Pro when CG_API_KEY is set, free otherwise)
src/geckoterminal.js    GeckoTerminal free API client (no key)
src/rotation.js         sector assignment, share math, takeaway generator
src/render.js           HTML dashboard + Markdown note renderers
output/                 generated dashboard.html, note.md (and rotation.json)
```

## Related

The sister project for the AI Agents track — a token due-diligence agent that checks a token's price, holders, liquidity and mint/freeze authority and writes a risk memo — lives at https://github.com/Okwudiri239/token-due-diligence-agent. This project is a separate entry for the Analytics, Data & Media track, with its own code and its own repo.
