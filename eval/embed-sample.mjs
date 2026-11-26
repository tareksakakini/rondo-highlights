#!/usr/bin/env node
// Videos to test embedding with: for each channel the selection plays in a country (rows with
// listed sources), up to --per selected videos spread over the season (first, middle, last).
// Only channels that can refuse (lib/embeds.mjs refusalProne) and aren't checked for that country yet,
// unless --all.
//
//   npm run eval:embed -- --country=US            # [[handle, videoId], ...] for the browser harness
//   npm run eval:embed -- --country=US --all
//
// Run the list with eval/embed-check.browser.js on the live site, from that country.

import { loadCorpus } from './lib/corpus.mjs';
import { SOURCES, slotsFor } from '../scripts/sources.mjs';
import { selectRegistry } from './lib/select.mjs';
import { embedChecks, refusalProne } from './lib/embeds.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const CC = String(args.country ?? 'US').toUpperCase();
const PER = Number(args.per ?? 3);
const c = loadCorpus();
// As if untested channels played, so channels that can refuse show up to be tested.
const sel = selectRegistry(c.fixtures, c.uploads, { channelTitles: c.channels, assumeRefusals: false });
const handleOf = new Map(c.uploads.map((u) => [u.videoId, u.handle]));
const checked = embedChecks();
const prone = refusalProne(checked);

const byChannel = new Map();
for (const code of Object.keys(SOURCES)) {
  if (!slotsFor(code, CC)) continue;
  for (const f of c.fixtures.get(code) ?? []) {
    if (f.status !== 'FINISHED') continue;
    for (const cut of ['extended', 'short']) {
      const p = sel.pick(code, f.id, CC, cut, cut === 'short' ? c.condensed : null);
      if (!p) continue;
      const h = handleOf.get(p.h.videoId);
      if (!byChannel.has(h)) byChannel.set(h, new Map());
      byChannel.get(h).set(p.h.videoId, p.h.publishedAt);
    }
  }
}
const list = [];
for (const [h, vids] of byChannel) {
  if (!args.all && (checked.get(`${CC} ${h}`)?.plays || checked.get(`${CC} ${h}`)?.refused || !prone.has(h))) continue;
  const v = [...vids].sort((a, b) => a[1].localeCompare(b[1])).map(([id]) => id);
  const idx = [...new Set([0, v.length >> 1, v.length - 1])].slice(0, PER);
  for (const i of idx) list.push([h, v[i]]);
}
console.error(`${byChannel.size} channels play in ${CC}; ${list.length} videos to test`);
console.log(JSON.stringify(list));
