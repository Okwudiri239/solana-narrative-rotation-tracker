// CoinGecko free public API client (no key). Read-only.
// Docs: https://docs.coingecko.com/reference/introduction
// Free tier is rate limited, so every call goes through the caching fetch
// helper in http.js. No API key is used anywhere.

import { fetchJSON } from './http.js';

const BASE = 'https://api.coingecko.com/api/v3';

export async function getCategories() {
  const { data } = await fetchJSON(`${BASE}/coins/categories?order=market_cap_desc`, {
    cacheKey: 'cg-categories',
    ttlMs: 60 * 60 * 1000,
  });
  return data;
}

export async function getGlobal() {
  const { data } = await fetchJSON(`${BASE}/global`, {
    cacheKey: 'cg-global',
    ttlMs: 10 * 60 * 1000,
  });
  return data && data.data ? data.data : data;
}

/**
 * Top coins in a CoinGecko category, by market cap.
 * Includes the 7-day and 24-hour price-change percentages, which the rotation
 * math uses to estimate each coin's market cap a week ago.
 */
export async function getMarkets(category, page = 1, perPage = 250) {
  const url =
    `${BASE}/coins/markets?vs_currency=usd&category=${encodeURIComponent(category)}` +
    `&order=market_cap_desc&per_page=${perPage}&page=${page}` +
    `&price_change_percentage=7d%2C24h&sparkline=false`;
  const { data } = await fetchJSON(url, {
    cacheKey: `cg-markets-${category}-p${page}`,
    ttlMs: 10 * 60 * 1000,
  });
  return data;
}

/**
 * A coin's 7-day price / market-cap / volume history.
 * Returns { prices, market_caps, total_volumes } as [timestamp, value] pairs.
 */
export async function getMarketChart(coinId, days = 7) {
  const url = `${BASE}/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${days}`;
  const { data } = await fetchJSON(url, {
    cacheKey: `cg-chart-${coinId}-${days}d`,
    ttlMs: 10 * 60 * 1000,
  });
  return data;
}

/**
 * A coin's detail record, used only to find its Solana contract (mint)
 * address under platforms.solana. Localisation, tickers and community data
 * are switched off to keep the response small.
 */
export async function getCoinPlatforms(coinId) {
  const url =
    `${BASE}/coins/${encodeURIComponent(coinId)}` +
    `?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`;
  const { data } = await fetchJSON(url, {
    cacheKey: `cg-coin-${coinId}`,
    ttlMs: 24 * 60 * 60 * 1000,
  });
  return data && data.platforms ? data.platforms : {};
}
