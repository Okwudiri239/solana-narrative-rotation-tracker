// CoinGecko API client. Read-only.
// Docs: https://docs.coingecko.com/reference/introduction
// The free tier is rate limited, so every call goes through the caching fetch
// helper in http.js. When a key is available as CG_API_KEY in the environment
// or in a local .env file in the project root, calls go to the Pro API
// (pro-api.coingecko.com) with the key header and its higher rate limits.
// The key is never committed (.env is in .gitignore) and never appears in
// the code. Without a key the free public API is used, exactly as before.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchJSON } from './http.js';

function loadApiKey() {
  if (process.env.CG_API_KEY) return process.env.CG_API_KEY.trim();
  try {
    const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    const text = fs.readFileSync(path.join(root, '.env'), 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*CG_API_KEY\s*=\s*(.+?)\s*$/);
      if (m) return m[1].replace(/^["']|["']$/g, '').trim();
    }
  } catch {
    // No .env file — the free public API is used.
  }
  return '';
}

const CG_API_KEY = loadApiKey();
const BASE = CG_API_KEY
  ? 'https://pro-api.coingecko.com/api/v3'
  : 'https://api.coingecko.com/api/v3';
const CG_HEADERS = CG_API_KEY ? { 'x-cg-pro-api-key': CG_API_KEY } : {};

export const apiTier = CG_API_KEY ? 'pro' : 'free';

export async function getCategories() {
  const { data } = await fetchJSON(`${BASE}/coins/categories?order=market_cap_desc`, {
    cacheKey: 'cg-categories',
    ttlMs: 60 * 60 * 1000,
    headers: CG_HEADERS,
  });
  return data;
}

export async function getGlobal() {
  const { data } = await fetchJSON(`${BASE}/global`, {
    cacheKey: 'cg-global',
    ttlMs: 10 * 60 * 1000,
    headers: CG_HEADERS,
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
    headers: CG_HEADERS,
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
    headers: CG_HEADERS,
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
    headers: CG_HEADERS,
  });
  return data && data.platforms ? data.platforms : {};
}
