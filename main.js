// Solana Narrative Rotation Tracker
// Builds a dashboard (dashboard.html) and a weekly note (note.md) from live
// CoinGecko and GeckoTerminal data, showing which Solana sectors are gaining
// or losing market share week on week.
//
// Usage:
//   node main.js                 build dashboard.html + note.md into output/
//   node main.js --out <dir>     write outputs to <dir>
//   node main.js --no-cache      ignore the disk cache and refetch everything
//   node main.js --json          also write rotation.json (the raw numbers)
//   node main.js --help          show usage
//
// No wallet, no signing, no trading. Read-only public endpoints.
// CoinGecko uses the Pro API when CG_API_KEY is set (a local .env file in
// the project root, or the environment) and the free public API otherwise.

import fs from 'node:fs';
import path from 'node:path';
import { setCacheEnabled } from './src/http.js';
import * as cg from './src/coingecko.js';
import * as gt from './src/geckoterminal.js';
import { SECTORS, computeRotation } from './src/rotation.js';
import { renderDashboard, renderNote } from './src/render.js';

const SOURCES = [
  { label: 'CoinGecko categories', url: 'https://api.coingecko.com/api/v3/coins/categories' },
  { label: 'CoinGecko markets', url: 'https://www.coingecko.com/en/categories/solana-ecosystem' },
  { label: 'CoinGecko global', url: 'https://api.coingecko.com/api/v3/global' },
  { label: 'GeckoTerminal Solana pools', url: 'https://www.geckoterminal.com/solana/pools' },
];

function usage() {
  console.log(`Solana Narrative Rotation Tracker
Usage:
  node main.js [--out <dir>] [--no-cache] [--json] [--help]

Builds dashboard.html and note.md from live CoinGecko + GeckoTerminal data.
CoinGecko uses the Pro API when CG_API_KEY is set, the free API otherwise.
No wallet, no signing. Read-only.`);
}

function parseArgs(argv) {
  const out = { dir: 'output', noCache: false, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') out.dir = argv[++i] || 'output';
    else if (a === '--no-cache') out.noCache = true;
    else if (a === '--json') out.json = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function money(v) {
  if (!Number.isFinite(v)) return 'n/a';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${v.toFixed(0)}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return; }
  if (args.noCache) setCacheEnabled(false);

  const outDir = path.join(process.cwd(), args.dir);
  fs.mkdirSync(outDir, { recursive: true });
  const generatedAt = new Date().toISOString();
  console.log(`Solana Narrative Rotation — building from live data (${generatedAt}) — CoinGecko ${cg.apiTier} API`);

  // --- Fetch ---------------------------------------------------------------
  console.log('Fetching CoinGecko global market context…');
  let global = null;
  try { global = await cg.getGlobal(); } catch (e) { console.log(`  global unavailable: ${e.message}`); }

  console.log('Fetching Solana ecosystem markets (top 500)…');
  const solanaCoins = [];
  for (const page of [1, 2]) {
    try {
      const rows = await cg.getMarkets('solana-ecosystem', page, 250);
      solanaCoins.push(...rows);
      console.log(`  page ${page}: ${rows.length} coins`);
    } catch (e) { console.log(`  solana page ${page} unavailable: ${e.message}`); }
  }
  if (solanaCoins.length === 0) throw new Error('No Solana market data — cannot build the rotation.');

  console.log('Fetching theme categories…');
  const themeCoins = {};
  for (const sector of SECTORS) {
    const rows = [];
    for (const cat of sector.categories) {
      try {
        const r = await cg.getMarkets(cat, 1, 250);
        rows.push(...r);
      } catch (e) { console.log(`  theme ${cat} unavailable: ${e.message}`); }
    }
    // De-duplicate within the sector (AI is two categories that overlap).
    const seen = new Set();
    themeCoins[sector.key] = rows.filter((c) => c && c.id && !seen.has(c.id) && seen.add(c.id));
    console.log(`  ${sector.label}: ${themeCoins[sector.key].length} coins`);
  }

  // --- Compute -------------------------------------------------------------
  const rotation = computeRotation({ solanaCoins, themeCoins });
  console.log(`Narrative market: ${money(rotation.totalNow)} across ${rotation.narrativeCoinCount} tokens (${rotation.excludedCount} stable/wrapped excluded, ${money(rotation.excludedMcap)}).`);

  // --- Representative 7-day histories --------------------------------------
  // Top coin of each of the three fastest-moving sectors, from real market
  // history (not the estimate used for the shares).
  const charts = [];
  for (const sector of rotation.ranked.slice(0, 3)) {
    const top = sector.topCoins[0];
    if (!top) continue;
    try {
      const chart = await cg.getMarketChart(top.id, 7);
      const mcaps = Array.isArray(chart.market_caps) ? chart.market_caps : [];
      if (mcaps.length >= 2) {
        const start = mcaps[0][1];
        const end = mcaps[mcaps.length - 1][1];
        charts.push({
          coin: `${top.name} (${top.symbol})`,
          sector: sector.label,
          startMcap: start,
          endMcap: end,
          changePct: start > 0 ? ((end - start) / start) * 100 : 0,
        });
        console.log(`  history ${top.symbol}: ${money(start)} -> ${money(end)}`);
      }
    } catch (e) { console.log(`  history for ${top.id} unavailable: ${e.message}`); }
  }

  // --- Solana DEX context --------------------------------------------------
  let dex = [];
  try {
    console.log('Fetching GeckoTerminal Solana trending pools…');
    const pools = await gt.getTrendingPools('solana');
    dex = pools
      .map((p) => ({
        name: p.attributes && p.attributes.name,
        volume24h: gt.poolVolume24h(p.attributes),
        liquidity: gt.poolReserveUsd(p.attributes),
        change24h: Number(p.attributes && p.attributes.price_change_percentage && p.attributes.price_change_percentage.h24),
      }))
      .filter((p) => p.name && p.volume24h > 0)
      .sort((a, b) => b.volume24h - a.volume24h)
      .slice(0, 5);
    console.log(`  top pool: ${dex[0] ? `${dex[0].name} (${money(dex[0].volume24h)} / 24h)` : 'none'}`);
  } catch (e) { console.log(`  DEX pools unavailable: ${e.message}`); }

  // Extra DEX detail: the top pool of the fastest-moving sector's top coin.
  // Best effort only — if the mint address or the pools are unavailable,
  // the dashboard simply shows the trending pools above.
  const fastest = rotation.ranked[0];
  if (fastest && fastest.topCoins[0]) {
    try {
      const platforms = await cg.getCoinPlatforms(fastest.topCoins[0].id);
      const mint = platforms && platforms.solana;
      if (mint) {
        const tp = await gt.getTokenTopPools('solana', mint);
        if (tp && tp.pools && tp.pools.length) {
          const best = tp.pools
            .map((p) => ({ name: p.name, volume24h: gt.poolVolume24h(p), liquidity: gt.poolReserveUsd(p), change24h: Number(p.price_change_percentage && p.price_change_percentage.h24) }))
            .filter((p) => p.volume24h > 0)
            .sort((a, b) => b.volume24h - a.volume24h)[0];
          if (best && !dex.some((d) => d.name === best.name)) {
            dex.push({ ...best, note: `Top pool for ${fastest.topCoins[0].symbol}, the largest coin in the fastest-moving sector (${fastest.label}).` });
            console.log(`  ${fastest.topCoins[0].symbol} top pool: ${best.name} (${money(best.volume24h)} / 24h)`);
          }
        }
      }
    } catch (e) { console.log(`  token pools for ${fastest.topCoins[0].id} unavailable: ${e.message}`); }
  }

  // --- Render --------------------------------------------------------------
  const data = { rotation, global, dex, charts, generatedAt, sources: SOURCES };
  const html = renderDashboard(data);
  const note = renderNote(data);
  fs.writeFileSync(path.join(outDir, 'dashboard.html'), html);
  fs.writeFileSync(path.join(outDir, 'note.md'), note);
  if (args.json) {
    fs.writeFileSync(path.join(outDir, 'rotation.json'), JSON.stringify({ generatedAt, rotation, dex, charts }, null, 2));
  }

  console.log('');
  console.log('Sector ranking by week-on-week share change:');
  for (const s of rotation.ranked) {
    console.log(`  ${s.label.padEnd(9)} ${s.shareNow.toFixed(1)}% (was ${s.share7d.toFixed(1)}%, ${s.shareChangePp >= 0 ? '+' : ''}${s.shareChangePp.toFixed(2)} pp)  ${money(s.mcapNow)}  ${s.coinCount} coins`);
  }
  console.log(`  ${'Other'.padEnd(9)} ${rotation.other.shareNow.toFixed(1)}% (was ${rotation.other.share7d.toFixed(1)}%, ${rotation.other.shareChangePp >= 0 ? '+' : ''}${rotation.other.shareChangePp.toFixed(2)} pp)  ${money(rotation.other.mcapNow)}  ${rotation.other.coinCount} coins`);
  console.log('');
  console.log(`Wrote ${path.join(args.dir, 'dashboard.html')} and ${path.join(args.dir, 'note.md')}`);
}

main().catch((err) => {
  console.error(`Failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
});
