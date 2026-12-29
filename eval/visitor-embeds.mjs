// What visitors' players report about embeds, per country and channel, next to config's EMBED_BLOCKED.
// The site sends a `refused` event when a video won't play in our player (error 101/150) and puts the
// channel on watches of the channels that can refuse; the collector adds the visitor's network country
// (netlify/lib/analytics.mjs withCountry). Unlike a test over a VPN, these come from real connections.
//
//   npm run eval:visitors                          # STATS_KEY from .env or the environment; reads https://rondohighlights.com/api/stats?days=90
//   npm run eval:visitors -- --file=stats.json     # or a saved copy of that response
//   npm run eval:visitors -- --days=30 --min=3     # fewer days; reports needed before a suggestion
//
// Prints every country × channel with reports and, where they disagree with EMBED_BLOCKED, a suggestion:
// "block" (refused, never played) or "lift" (listed as blocked, but visitors watched it). Changes nothing.
import fs from 'node:fs';
import { EMBED_BLOCKED } from '../scripts/config.mjs';
import { loadEnv } from './lib/corpus.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const MIN = Number(args.min ?? 2);

async function stats() {
  if (args.file) return JSON.parse(fs.readFileSync(String(args.file), 'utf8'));
  loadEnv(); // STATS_KEY may be in .env
  const key = process.env.STATS_KEY;
  if (!key) throw new Error('Set STATS_KEY (the /stats key) or pass --file=<saved /api/stats response>');
  const res = await fetch(`https://rondohighlights.com/api/stats?days=${Number(args.days ?? 90)}`, { headers: { Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`/api/stats: ${res.status}`);
  return res.json();
}

/** [{ cc, ch, refused, played, blocked, suggest }] from a /api/stats response. */
export function embedReports(s, blocked = EMBED_BLOCKED, min = MIN) {
  const refused = new Map(s.events?.refused?.by?.k ?? []);
  const played = new Map(s.events?.watch?.by?.k ?? []);
  const rows = [];
  for (const k of new Set([...refused.keys(), ...played.keys()])) {
    const [cc, ch] = k.split(':');
    if (!ch || cc === '??') continue;
    const r = refused.get(k) ?? 0, p = played.get(k) ?? 0;
    const isBlocked = (blocked[ch] ?? []).includes(cc);
    const suggest = !isBlocked && r >= min && p === 0 ? 'block' : isBlocked && p >= min ? 'lift' : '';
    rows.push({ cc, ch, refused: r, played: p, blocked: isBlocked, suggest });
  }
  return rows.sort((a, b) => (b.suggest ? 1 : 0) - (a.suggest ? 1 : 0) || b.refused - a.refused || b.played - a.played);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let rows;
  try { rows = embedReports(await stats()); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
  if (!rows.length) console.log('No embed reports yet.');
  for (const r of rows) {
    console.log(`${r.cc}  ${r.ch.padEnd(26)} refused ${String(r.refused).padStart(4)}  played ${String(r.played).padStart(4)}  ${r.blocked ? 'in EMBED_BLOCKED' : ''.padEnd(16)}  ${r.suggest ? `→ ${r.suggest}` : ''}`);
  }
}
