// Rotation math: which Solana narrative sectors are gaining or losing
// market share week on week, and what the numbers mean.
//
// Method (stated in full in the README and on the dashboard):
// - Universe: the top 500 coins in CoinGecko's solana-ecosystem category,
//   minus the base asset SOL, minus stablecoins / wrapped / bridged assets
//   and dollar-pegged yield tokens (they are not narrative tokens and their
//   market caps are global, so they would drown the rotation signal).
// - Sectors: each tracked narrative is a CoinGecko theme category (or a
//   union of two). A coin belongs to exactly one sector — the first theme
//   it matches, in priority order — so sector shares sum to 100% of the
//   narrative market. Coins in no tracked theme go to "Other".
// - Week on week: a coin's market cap a week ago is estimated from its
//   current market cap and its reported 7-day price change
//   (mcap7d = mcapNow / (1 + chg7d/100)), which assumes its supply was
//   roughly flat over the week. Sector and total market caps a week ago
//   are the sums of those estimates. The share change is therefore an
//   estimate, and it is labelled as one wherever it appears.
// - Market caps are the tokens' global market caps as reported by
//   CoinGecko; the solana-ecosystem category lists tokens with a Solana
//   presence, it does not split a token's market cap by chain. A few
//   large multi-chain tokens are therefore included at full global value.
//   The top coins of each sector are shown so the concentration is visible.

export const SECTORS = [
  { key: 'meme', label: 'Meme', categories: ['solana-meme-coins'], blurb: 'Solana meme coins' },
  { key: 'ai', label: 'AI', categories: ['artificial-intelligence', 'ai-agents'], blurb: 'AI and AI-agent tokens' },
  { key: 'depin', label: 'DePIN', categories: ['depin'], blurb: 'decentralised physical infrastructure' },
  { key: 'gaming', label: 'Gaming', categories: ['gaming'], blurb: 'gaming and GameFi tokens' },
  { key: 'rwa', label: 'RWA', categories: ['real-world-assets-rwa'], blurb: 'real-world-asset tokens' },
  { key: 'payments', label: 'Payments', categories: ['payment-solutions'], blurb: 'payment tokens' },
  { key: 'defi', label: 'DeFi', categories: ['decentralized-finance-defi'], blurb: 'decentralised finance tokens' },
];

export const OTHER_KEY = 'other';

// The base-layer asset, shown separately as context, not part of the
// narrative market whose shares we track.
export const BASE_ASSET_ID = 'solana';

// Stablecoins, wrapped / bridged assets, dollar-pegged yield tokens and
// tokenised commodities. These are not narrative tokens: their market caps
// are global and mostly static, so they would swamp the rotation signal.
// The list is the set found in the Solana top 500 in Dec 2026 plus the
// generic name/price heuristic in isExcluded() for anything new.
export const EXCLUDE_IDS = new Set([
  'tether', 'usd-coin', 'usds', 'dai', 'ethena-usde', 'global-dollar',
  'usd1-wlfi', 'ondo-us-dollar-yield', 'paypal-usd', 'hashnote-usyc',
  'pax-gold', 'blackrock-usd-institutional-digital-liquidity-fund',
  'ethena-staked-usde', 'open-usd', 'wrapped-solana', 'usdgo', 'syrupusdc',
  'payfi-strategy-token-usdc', 'susdai', 'sofiusd', 're-protocol-reusd',
  'usdtb', 'apxusd', 'hastra-wrapped-ylds', 'gate-wrapped-btc', 'apyusd',
  'wrapped-savings-rusd', 'frax-usd', 'usd-infra', 'wrappedm-by-m0',
  'wrapped-ethereum-sollet', 'blackrock-daily-reinvestment-stablecoin-reserve-vehicle',
  'hex-trust-wrapped-xrp', 'okx-wrapped-btc', 'jupusd', 'usdu',
  'straitsx-xusd', 'usdpt-western-union', 'hylo-usd', 'wrapped-frax',
  'eusd-2', 'staked-usd-infra', 'stable-coin-2', 'solomon-usdv', 'yu',
  'zarp-stablecoin', 'wrapped-monad', 'standx-dusd', 'wrapped-bitcoin',
  'coinbase-wrapped-btc', 'wrapped-ethereum', 'binance-peg-bitcoin',
]);

function looksStableOrWrapped(coin) {
  const name = String(coin.name || '').toLowerCase();
  const id = String(coin.id || '').toLowerCase();
  if (name.includes('wrapped') || name.includes('stablecoin')) return true;
  if (id.includes('wrapped') || id.includes('usd') && name.includes('usd')) return true;
  // A coin pinned at $1 that barely moved all week is a dollar-pegged token.
  const price = Number(coin.current_price);
  const chg7d = Number(coin.price_change_percentage_7d_in_currency);
  if (
    Number.isFinite(price) && price >= 0.98 && price <= 1.02 &&
    Number.isFinite(chg7d) && Math.abs(chg7d) < 1
  ) return true;
  return false;
}

export function isExcluded(coin) {
  if (!coin || !coin.id) return true;
  if (coin.id === BASE_ASSET_ID) return true;
  if (EXCLUDE_IDS.has(coin.id)) return true;
  return looksStableOrWrapped(coin);
}

export function marketCap(coin) {
  const v = Number(coin && coin.market_cap);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// Estimated market cap a week ago, from the reported 7-day price change.
// Coins with no 7-day figure are assumed flat (0%) and counted as such.
export function marketCap7dAgo(coin) {
  const now = marketCap(coin);
  const chg = Number(coin.price_change_percentage_7d_in_currency);
  if (!Number.isFinite(chg)) return { value: now, estimated: true, flat: true };
  return { value: now / (1 + chg / 100), estimated: true, flat: false };
}

/**
 * Build the rotation from fetched data.
 * - solanaCoins: the Solana-ecosystem markets list (top 500).
 * - themeCoins: { [sectorKey]: array of markets rows for that sector's categories }
 * Returns the sectors ranked by week-on-week share change (percentage points),
 * plus totals, context (SOL, stablecoins) and the method notes.
 */
export function computeRotation({ solanaCoins, themeCoins }) {
  // Theme membership: coin id -> first sector (priority order) it belongs to.
  const sectorOf = new Map();
  for (const sector of SECTORS) {
    const rows = themeCoins[sector.key] || [];
    for (const coin of rows) {
      if (coin && coin.id && !sectorOf.has(coin.id)) sectorOf.set(coin.id, sector.key);
    }
  }

  const excluded = [];
  const narrative = [];
  let solana = null;
  for (const coin of solanaCoins) {
    if (!coin || !coin.id) continue;
    if (coin.id === BASE_ASSET_ID) { solana = coin; continue; }
    if (isExcluded(coin)) { excluded.push(coin); continue; }
    narrative.push(coin);
  }

  const totalNow = narrative.reduce((s, c) => s + marketCap(c), 0);
  const total7d = narrative.reduce((s, c) => s + marketCap7dAgo(c).value, 0);

  const sectors = SECTORS.map((sector) => {
    const coins = narrative
      .filter((c) => sectorOf.get(c.id) === sector.key)
      .sort((a, b) => marketCap(b) - marketCap(a));
    const mcapNow = coins.reduce((s, c) => s + marketCap(c), 0);
    const mcap7d = coins.reduce((s, c) => s + marketCap7dAgo(c).value, 0);
    const shareNow = totalNow > 0 ? (mcapNow / totalNow) * 100 : 0;
    const share7d = total7d > 0 ? (mcap7d / total7d) * 100 : 0;
    const shareChangePp = shareNow - share7d;
    const mcapChangePct = mcap7d > 0 ? ((mcapNow - mcap7d) / mcap7d) * 100 : 0;
    return {
      ...sector,
      coinCount: coins.length,
      mcapNow,
      mcap7d,
      shareNow,
      share7d,
      shareChangePp,
      mcapChangePct,
      topCoins: coins.slice(0, 4).map((c) => ({
        id: c.id,
        symbol: String(c.symbol || '').toUpperCase(),
        name: c.name,
        mcap: marketCap(c),
        chg7d: Number(c.price_change_percentage_7d_in_currency),
        chg24h: Number(c.price_change_percentage_24h_in_currency),
      })),
    };
  });

  const otherCoins = narrative
    .filter((c) => !sectorOf.has(c.id))
    .sort((a, b) => marketCap(b) - marketCap(a));
  const otherNow = otherCoins.reduce((s, c) => s + marketCap(c), 0);
  const other7d = otherCoins.reduce((s, c) => s + marketCap7dAgo(c).value, 0);
  const other = {
    key: OTHER_KEY,
    label: 'Other',
    categories: [],
    blurb: 'Solana tokens in no tracked sector',
    coinCount: otherCoins.length,
    mcapNow: otherNow,
    mcap7d: other7d,
    shareNow: totalNow > 0 ? (otherNow / totalNow) * 100 : 0,
    share7d: total7d > 0 ? (other7d / total7d) * 100 : 0,
    shareChangePp: (totalNow > 0 ? (otherNow / totalNow) * 100 : 0) - (total7d > 0 ? (other7d / total7d) * 100 : 0),
    mcapChangePct: other7d > 0 ? ((otherNow - other7d) / other7d) * 100 : 0,
    topCoins: otherCoins.slice(0, 4).map((c) => ({
      id: c.id,
      symbol: String(c.symbol || '').toUpperCase(),
      name: c.name,
      mcap: marketCap(c),
      chg7d: Number(c.price_change_percentage_7d_in_currency),
      chg24h: Number(c.price_change_percentage_24h_in_currency),
    })),
  };

  const ranked = [...sectors].sort((a, b) => b.shareChangePp - a.shareChangePp);
  const totalChangePct = total7d > 0 ? ((totalNow - total7d) / total7d) * 100 : 0;

  return {
    sectors,
    ranked,
    other,
    totalNow,
    total7d,
    totalChangePct,
    narrativeCoinCount: narrative.length,
    excludedCount: excluded.length,
    excludedMcap: excluded.reduce((s, c) => s + marketCap(c), 0),
    solana: solana
      ? {
          mcap: marketCap(solana),
          chg7d: Number(solana.price_change_percentage_7d_in_currency),
          chg24h: Number(solana.price_change_percentage_24h_in_currency),
          price: Number(solana.current_price),
        }
      : null,
  };
}

function fmtMoney(v) {
  if (!Number.isFinite(v)) return 'n/a';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function fmtSigned(v, digits = 1) {
  if (!Number.isFinite(v)) return 'n/a';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;
}

/**
 * One plain-language takeaway per sector, derived only from that sector's
 * numbers. Direction and size pick the wording; no figure is invented.
 */
export function takeaway(sector) {
  const top = sector.topCoins && sector.topCoins[0];
  const topTxt = top
    ? ` Led by ${top.name} (${top.symbol}) at ${fmtMoney(top.mcap)}, ${fmtSigned(top.chg7d)}% on the week.`
    : '';
  const pp = sector.shareChangePp;
  const chg = sector.mcapChangePct;
  if (sector.coinCount === 0) {
    return `No Solana token in the ${sector.label} theme made the top 500 this week, so there is nothing to track here yet.`;
  }
  if (pp >= 1) {
    return `${sector.label} is the week's clearest rotation winner: its share of the Solana narrative market rose ${fmtSigned(pp, 2)} points to ${sector.shareNow.toFixed(1)}%, while the sector itself is ${fmtSigned(chg)}% on the week.${topTxt}`;
  }
  if (pp >= 0.25) {
    return `${sector.label} is gaining share: up ${fmtSigned(pp, 2)} points to ${sector.shareNow.toFixed(1)}% of the narrative market, with the sector ${fmtSigned(chg)}% on the week.${topTxt}`;
  }
  if (pp <= -1) {
    return `${sector.label} is losing share fast: down ${fmtSigned(pp, 2)} points to ${sector.shareNow.toFixed(1)}% of the narrative market, with the sector ${fmtSigned(chg)}% on the week.${topTxt}`;
  }
  if (pp <= -0.25) {
    return `${sector.label} is giving back share: down ${fmtSigned(pp, 2)} points to ${sector.shareNow.toFixed(1)}% of the narrative market, with the sector ${fmtSigned(chg)}% on the week.${topTxt}`;
  }
  return `${sector.label} is roughly flat in share terms: ${fmtSigned(pp, 2)} points to ${sector.shareNow.toFixed(1)}% of the narrative market, with the sector ${fmtSigned(chg)}% on the week.${topTxt}`;
}

export { fmtMoney, fmtSigned };
