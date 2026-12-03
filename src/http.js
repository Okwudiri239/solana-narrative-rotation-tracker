// Minimal HTTP helper: fetch JSON with disk caching, polite spacing between
// requests, and retries with exponential backoff. No dependencies; uses the
// built-in fetch (Node 20+). Nothing here signs, trades, or spends anything.

import fs from 'node:fs';
import path from 'node:path';

const CACHE_DIR = path.join(process.cwd(), '.cache');
const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_GAP_MS = 1200; // polite gap between live requests

let lastRequestAt = 0;
let cacheEnabled = true;

export function setCacheEnabled(v) {
  cacheEnabled = v;
}

function cachePath(key) {
  const safe = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(CACHE_DIR, safe + '.json');
}

function readCache(key, ttlMs) {
  if (!cacheEnabled) return null;
  try {
    const file = cachePath(key);
    const stat = fs.statSync(file);
    if (Date.now() - stat.mtimeMs > ttlMs) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeCache(key, data) {
  if (!cacheEnabled) return;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(cachePath(key), JSON.stringify(data));
  } catch {
    // Cache is a convenience, not a requirement.
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function politeGap(gapMs) {
  const now = Date.now();
  const wait = gapMs - (now - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

/**
 * Fetch a URL as JSON.
 * - Returns cached data when it is fresh (unless ttlMs is 0).
 * - On HTTP 429 honours Retry-After, then retries with exponential backoff.
 * - Throws after the retries are exhausted; the caller decides how to degrade.
 */
export async function fetchJSON(url, { cacheKey = null, ttlMs = DEFAULT_TTL_MS, gapMs = DEFAULT_GAP_MS, retries = 4, headers = {} } = {}) {
  if (cacheKey) {
    const hit = readCache(cacheKey, ttlMs);
    if (hit !== null) return { data: hit, fromCache: true };
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await politeGap(gapMs);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'solana-narrative-rotation/1.0 (hackathon demo)', ...headers },
      });
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after') || 0);
        const waitMs = retryAfter > 0 ? retryAfter * 1000 : Math.min(30000, 2000 * 2 ** attempt);
        lastErr = new Error(`HTTP 429 rate limited on ${url}`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} on ${url}`);
      }
      const data = await res.json();
      if (cacheKey) writeCache(cacheKey, data);
      return { data, fromCache: false };
    } catch (err) {
      lastErr = err;
      await sleep(Math.min(30000, 1500 * 2 ** attempt));
    }
  }
  throw lastErr || new Error(`Failed to fetch ${url}`);
}
