// GeckoTerminal free public API client (no key). Read-only.
// Docs: https://docs.geckoterminal.com/
// Used for Solana DEX context: which pools are actually trading, and the
// pools behind the top coin in the fastest-moving sector.

import { fetchJSON } from './http.js';

const BASE = 'https://api.geckoterminal.com/api/v2';

/**
 * Currently trending pools on a network, sorted by the API's own activity
 * signal. The caller re-sorts by 24h volume; the raw list is not assumed
 * to be volume-ordered.
 */
export async function getTrendingPools(network = 'solana') {
  const { data } = await fetchJSON(`${BASE}/networks/${network}/trending_pools`, {
    cacheKey: `gt-trending-${network}`,
    ttlMs: 10 * 60 * 1000,
  });
  return data && Array.isArray(data.data) ? data.data : [];
}

/**
 * A token's top pools on a network, by token (mint) address.
 * Returns { token, pools } where pools are the token's pools with volume
 * and liquidity. Returns null when the token is not on GeckoTerminal.
 */
export async function getTokenTopPools(network, address) {
  const { data } = await fetchJSON(`${BASE}/networks/${network}/tokens/${address}`, {
    cacheKey: `gt-token-${network}-${address}`,
    ttlMs: 10 * 60 * 1000,
  });
  if (!data || !data.data) return null;
  const token = data.data.attributes || {};
  const pools = Array.isArray(data.included)
    ? data.included
        .filter((x) => x && x.type === 'pool')
        .map((p) => p.attributes || {})
    : [];
  return { token, pools };
}

export function poolVolume24h(pool) {
  const v = pool && pool.volume_usd ? Number(pool.volume_usd.h24) : NaN;
  return Number.isFinite(v) ? v : 0;
}

export function poolReserveUsd(pool) {
  const v = pool ? Number(pool.reserve_in_usd) : NaN;
  return Number.isFinite(v) ? v : 0;
}
