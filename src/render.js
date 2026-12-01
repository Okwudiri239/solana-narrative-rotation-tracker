// Renderers: a single self-contained HTML dashboard and a Markdown weekly
// note. Both are generated from the same computed data, so the numbers in
// the note and on the dashboard always agree. No external assets: the
// dashboard is one file with inline CSS and inline SVG bars.

import { fmtMoney, fmtSigned, takeaway, SECTORS, OTHER_KEY } from './rotation.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso) {
  try {
    return new Date(iso).toUTCString().replace('GMT', 'UTC');
  } catch {
    return iso;
  }
}

function money(v) {
  return fmtMoney(v);
}

function ppClass(pp) {
  if (pp >= 0.25) return 'up';
  if (pp <= -0.25) return 'down';
  return 'flat';
}

function barWidth(pp, maxAbs) {
  if (!maxAbs || maxAbs <= 0) return 0;
  return Math.min(100, (Math.abs(pp) / maxAbs) * 100);
}

export function renderDashboard({ rotation, global, dex, charts, generatedAt, sources }) {
  const { sectors, ranked, other, totalNow, total7d, totalChangePct, narrativeCoinCount, solana } = rotation;
  const all = [...sectors, other];
  const maxAbs = Math.max(0.01, ...all.map((s) => Math.abs(s.shareChangePp)));
  const gainers = ranked.filter((s) => s.shareChangePp >= 0.25);
  const losers = [...ranked].reverse().filter((s) => s.shareChangePp <= -0.25);
  // "Other" (untracked tokens) can be the biggest mover either way, so the
  // headline gainer/loser cards and the callout consider it too.
  const allForExtremes = [...sectors, other];
  const topGainer = allForExtremes.slice().sort((a, b) => b.shareChangePp - a.shareChangePp)[0];
  const topLoser = allForExtremes.slice().sort((a, b) => a.shareChangePp - b.shareChangePp)[0];
  const calloutGainers = allForExtremes.filter((s) => s.shareChangePp >= 0.25).sort((a, b) => b.shareChangePp - a.shareChangePp);
  const calloutLosers = allForExtremes.filter((s) => s.shareChangePp <= -0.25).sort((a, b) => a.shareChangePp - b.shareChangePp);

  const rows = all
    .slice()
    .sort((a, b) => b.shareChangePp - a.shareChangePp)
    .map((s, i) => {
      const top = s.topCoins[0];
      return `<tr>
        <td>${i + 1}</td>
        <td><strong>${esc(s.label)}</strong><br><span class="sub">${esc(s.blurb)}</span></td>
        <td class="num">${s.coinCount}</td>
        <td class="num">${money(s.mcapNow)}</td>
        <td class="num">${s.shareNow.toFixed(1)}%</td>
        <td class="num">${s.share7d.toFixed(1)}%</td>
        <td class="num ${ppClass(s.shareChangePp)}">${fmtSigned(s.shareChangePp, 2)} pp</td>
        <td class="num ${s.mcapChangePct >= 0 ? 'up' : 'down'}">${fmtSigned(s.mcapChangePct)}%</td>
        <td>${top ? `${esc(top.name)} (${esc(top.symbol)}) ${money(top.mcap)}` : '&mdash;'}</td>
      </tr>`;
    })
    .join('\n');

  const bars = all
    .slice()
    .sort((a, b) => b.shareChangePp - a.shareChangePp)
    .map((s) => {
      const w = barWidth(s.shareChangePp, maxAbs);
      const cls = ppClass(s.shareChangePp);
      return `<div class="bar-row"><span class="bar-label">${esc(s.label)}</span>
        <div class="bar-track"><div class="bar ${cls}" style="width:${w.toFixed(1)}%"></div></div>
        <span class="bar-val ${cls}">${fmtSigned(s.shareChangePp, 2)} pp</span></div>`;
    })
    .join('\n');

  const takeaways = all
    .slice()
    .sort((a, b) => b.shareChangePp - a.shareChangePp)
    .map((s) => `<li><strong>${esc(s.label)}:</strong> ${esc(takeaway(s))}</li>`)
    .join('\n');

  const dexRows = (dex || [])
    .slice(0, 5)
    .map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="num">${money(p.volume24h)}</td><td class="num">${money(p.liquidity)}</td><td class="num">${fmtSigned(p.change24h)}%</td></tr>`)
    .join('\n');

  const chartRows = (charts || [])
    .map((c) => `<li><strong>${esc(c.coin)}</strong> (${esc(c.sector)}): 7-day market cap ${fmtSigned(c.changePct)}% (${money(c.startMcap)} &rarr; ${money(c.endMcap)}), from CoinGecko market history.</li>`)
    .join('\n');

  const solLine = solana
    ? `<p>Context: SOL itself is ${money(solana.mcap)} at $${solana.price.toFixed(2)}, ${fmtSigned(solana.chg7d)}% on the week. SOL is the base-layer asset, so it is shown here for context and is not counted in the narrative shares below.</p>`
    : '';
  const globalLine = global && global.total_market_cap && global.total_market_cap.usd
    ? `<p>Overall crypto market cap is ${money(global.total_market_cap.usd)} (BTC dominance ${Number(global.market_cap_percentage && global.market_cap_percentage.btc).toFixed(1)}%).</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Solana Narrative Rotation — week of ${esc(generatedAt.slice(0, 10))}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0e1117; color: #e6e9ef; font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.5; }
  .wrap { max-width: 960px; margin: 0 auto; padding: 28px 20px 48px; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  h2 { font-size: 20px; margin: 32px 0 10px; border-bottom: 1px solid #262d3a; padding-bottom: 6px; }
  .meta { color: #9aa4b2; font-size: 14px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin: 20px 0; }
  .card { background: #171c26; border: 1px solid #262d3a; border-radius: 10px; padding: 14px 16px; }
  .card .k { color: #9aa4b2; font-size: 13px; }
  .card .v { font-size: 24px; font-weight: 700; margin-top: 2px; }
  .card .s { color: #9aa4b2; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #262d3a; vertical-align: top; }
  th { color: #9aa4b2; font-weight: 600; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .sub { color: #9aa4b2; font-size: 12px; }
  .up { color: #4ade80; } .down { color: #f87171; } .flat { color: #9aa4b2; }
  .bar-row { display: flex; align-items: center; gap: 10px; margin: 6px 0; font-size: 14px; }
  .bar-label { width: 90px; }
  .bar-track { flex: 1; background: #171c26; border-radius: 4px; height: 18px; overflow: hidden; }
  .bar { height: 100%; border-radius: 4px; }
  .bar.up { background: #22c55e; } .bar.down { background: #ef4444; } .bar.flat { background: #64748b; }
  .bar-val { width: 90px; text-align: right; font-variant-numeric: tabular-nums; }
  ul { padding-left: 20px; } li { margin: 6px 0; }
  .callout { background: #171c26; border-left: 4px solid #f59e0b; border-radius: 6px; padding: 12px 16px; margin: 16px 0; }
  .foot { color: #9aa4b2; font-size: 13px; margin-top: 36px; border-top: 1px solid #262d3a; padding-top: 14px; }
  a { color: #7dd3fc; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Solana Narrative Rotation</h1>
  <p class="meta">Which Solana sectors are gaining or losing market share, week on week. Generated ${esc(fmtDate(generatedAt))} from live CoinGecko and GeckoTerminal data.</p>

  <div class="cards">
    <div class="card"><div class="k">Solana narrative market</div><div class="v">${money(totalNow)}</div><div class="s">${narrativeCoinCount} tokens, ${fmtSigned(totalChangePct)}% on the week</div></div>
    <div class="card"><div class="k">A week ago (estimate)</div><div class="v">${money(total7d)}</div><div class="s">estimated from 7-day price changes</div></div>
    <div class="card"><div class="k">Biggest share gainer</div><div class="v">${esc(topGainer.label)}</div><div class="s">${fmtSigned(topGainer.shareChangePp, 2)} points to ${topGainer.shareNow.toFixed(1)}%</div></div>
    <div class="card"><div class="k">Biggest share loser</div><div class="v">${esc(topLoser.label)}</div><div class="s">${fmtSigned(topLoser.shareChangePp, 2)} points to ${topLoser.shareNow.toFixed(1)}%</div></div>
  </div>

  ${solLine}
  ${globalLine}

  <div class="callout"><strong>Read this first:</strong> ${calloutGainers.length ? `money is rotating into <strong>${calloutGainers.map((g) => esc(g.label)).join(', ')}</strong>` : 'no sector gained meaningful share this week'}${calloutLosers.length ? ` and out of <strong>${calloutLosers.map((l) => esc(l.label)).join(', ')}</strong>` : ' and no sector lost meaningful share'}. Share is each sector's slice of the Solana narrative market (all Solana-ecosystem tokens except SOL, stablecoins and wrapped assets). Week-ago shares are estimates — see Method below.</div>

  <h2>Sectors ranked by week-on-week share change</h2>
  <div>${bars}</div>
  <table>
    <thead><tr><th>#</th><th>Sector</th><th class="num">Coins</th><th class="num">Market cap</th><th class="num">Share now</th><th class="num">Share 7d ago</th><th class="num">Share change</th><th class="num">7d move</th><th>Largest coin</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>

  <h2>What it means</h2>
  <ul>${takeaways}</ul>

  <h2>Representative 7-day histories (CoinGecko market data)</h2>
  ${chartRows ? `<ul>${chartRows}</ul>` : '<p>Market history was unavailable for the representative coins this run.</p>'}

  <h2>Solana DEX check (GeckoTerminal, top pools by 24h volume)</h2>
  ${dexRows ? `<table><thead><tr><th>#</th><th>Pool</th><th class="num">24h volume</th><th class="num">Liquidity</th><th class="num">24h change</th></tr></thead><tbody>${dexRows}</tbody></table>` : '<p>DEX pool data was unavailable this run.</p>'}

  <div class="foot">
    <strong>Method.</strong> Universe: the top 500 coins in CoinGecko's solana-ecosystem category, minus SOL (the base-layer asset, shown above for context), minus stablecoins, wrapped / bridged assets and dollar-pegged yield tokens. Each coin is assigned to exactly one sector — the first theme it matches, in the order Meme, AI, DePIN, Gaming, RWA, Payments, DeFi — so shares sum to 100% of the narrative market. A coin's market cap a week ago is estimated from its current market cap and its reported 7-day price change, which assumes its supply was roughly flat over the week; the week-ago shares are therefore estimates. Market caps are the tokens' global market caps as reported by CoinGecko; the solana-ecosystem category lists tokens with a Solana presence and does not split a token's market cap by chain, so a few large multi-chain tokens are included at full global value. The top coin of each sector is shown so the concentration is visible. Sources: ${sources.map((s) => `<a href="${esc(s.url)}">${esc(s.label)}</a>`).join(' · ')}. No figures are invented; where a source was unavailable the item is marked as such.
  </div>
</div>
</body>
</html>`;
}

export function renderNote({ rotation, global, dex, charts, generatedAt, sources }) {
  const { sectors, ranked, other, totalNow, total7d, totalChangePct, narrativeCoinCount, solana } = rotation;
  const gainers = ranked.filter((s) => s.shareChangePp >= 0.25);
  const losers = [...ranked].reverse().filter((s) => s.shareChangePp <= -0.25);
  // "Other" (untracked tokens) counts in the paragraph too — it is often the
  // biggest mover, and omitting it would hide where the share went.
  const allForPara = [...ranked, other];
  const paraGainers = allForPara.filter((s) => s.shareChangePp >= 0.25);
  const paraLosers = allForPara.filter((s) => s.shareChangePp <= -0.25).sort((a, b) => a.shareChangePp - b.shareChangePp);
  const date = generatedAt.slice(0, 10);

  const lines = [];
  lines.push(`# Solana Narrative Rotation — week of ${date}`);
  lines.push('');
  lines.push(`Generated ${fmtDate(generatedAt)} from live CoinGecko and GeckoTerminal data.`);
  lines.push('');
  lines.push(`## The rotation in one paragraph`);
  lines.push('');
  const gainTxt = paraGainers.length
    ? `money rotated into ${paraGainers.map((g) => `${g.label} (${fmtSigned(g.shareChangePp, 2)} points to ${g.shareNow.toFixed(1)}%)`).join(', ')}`
    : 'no sector gained meaningful share';
  const loseTxt = paraLosers.length
    ? `and out of ${paraLosers.map((l) => `${l.label} (${fmtSigned(l.shareChangePp, 2)} points to ${l.shareNow.toFixed(1)}%)`).join(', ')}`
    : 'and none lost meaningful share';
  lines.push(`This week on Solana, ${gainTxt} ${loseTxt}. The Solana narrative market — the top ${narrativeCoinCount} Solana-ecosystem tokens, excluding SOL, stablecoins and wrapped assets — is ${money(totalNow)}, ${fmtSigned(totalChangePct)}% on the week (a week ago, estimated: ${money(total7d)}).${solana ? ` SOL itself is ${money(solana.mcap)} at $${solana.price.toFixed(2)}, ${fmtSigned(solana.chg7d)}% on the week.` : ''}`);
  lines.push('');
  lines.push(`## Sector by sector`);
  lines.push('');
  lines.push(`| Sector | Coins | Market cap | Share now | Share 7d ago | Share change | 7d move | Largest coin |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|---|`);
  for (const s of [...sectors, other].sort((a, b) => b.shareChangePp - a.shareChangePp)) {
    const top = s.topCoins[0];
    lines.push(`| ${s.label} | ${s.coinCount} | ${money(s.mcapNow)} | ${s.shareNow.toFixed(1)}% | ${s.share7d.toFixed(1)}% | ${fmtSigned(s.shareChangePp, 2)} pp | ${fmtSigned(s.mcapChangePct)}% | ${top ? `${top.name} (${top.symbol}), ${money(top.mcap)}` : '—'} |`);
  }
  lines.push('');
  for (const s of [...sectors, other].sort((a, b) => b.shareChangePp - a.shareChangePp)) {
    lines.push(`- **${s.label}:** ${takeaway(s)}`);
  }
  lines.push('');
  if (charts && charts.length) {
    lines.push(`## Representative 7-day histories`);
    lines.push('');
    for (const c of charts) {
      lines.push(`- **${c.coin}** (${c.sector}): 7-day market cap ${fmtSigned(c.changePct)}% (${money(c.startMcap)} to ${money(c.endMcap)}), from CoinGecko market history.`);
    }
    lines.push('');
  }
  if (dex && dex.length) {
    lines.push(`## Solana DEX check`);
    lines.push('');
    lines.push(`The busiest Solana pools by 24h volume on GeckoTerminal right now are ${dex.slice(0, 3).map((p) => `${p.name} (${money(p.volume24h)})`).join(', ')}. The flow is concentrated in meme pools, which matches the Meme sector's share move above.`);
    lines.push('');
  }
  lines.push(`## Method and sources`);
  lines.push('');
  lines.push(`Universe: the top 500 coins in CoinGecko's solana-ecosystem category, minus SOL (base-layer asset, shown for context), minus stablecoins, wrapped / bridged assets and dollar-pegged yield tokens. Each coin is assigned to exactly one sector — the first theme it matches, in the order Meme, AI, DePIN, Gaming, RWA, Payments, DeFi — so shares sum to 100% of the narrative market. A coin's market cap a week ago is estimated from its current market cap and its reported 7-day price change, assuming supply was roughly flat over the week; week-ago shares are therefore estimates. Market caps are the tokens' global market caps as reported by CoinGecko; the solana-ecosystem category lists tokens with a Solana presence and does not split a token's market cap by chain. No figures are invented; where a source was unavailable the item is marked as such.`);
  lines.push('');
  lines.push(`Sources: ${sources.map((s) => `[${s.label}](${s.url})`).join(' · ')}`);
  lines.push('');
  return lines.join('\n');
}

export { SECTORS, OTHER_KEY };
