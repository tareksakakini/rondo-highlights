#!/usr/bin/env node
// Commentary still assumed (sources with checked:false) that the selection picks: for each source,
// a few picked videos' speech tracks, read from their watch pages. An automatic ("asr") track in the
// source's language means someone talks over the pictures; none on a playable video means no speech.
// Watch pages only show tracks where the video plays, so run it from the source's country (VPN), then
// set checked: true (or commentary: false) on the source in scripts/sources.mjs.
//
//   npm run eval:commentary

import { loadCorpus } from './lib/corpus.mjs';
import { selectRegistry } from './lib/select.mjs';
import { COUNTRIES, SOURCES } from '../scripts/sources.mjs';

const c = loadCorpus();
const sel = selectRegistry(c.fixtures, c.uploads, { channelTitles: c.channels });
const groups = new Map();
for (const cc of COUNTRIES) for (const code of Object.keys(SOURCES)) for (const f of c.fixtures.get(code) ?? []) for (const cut of ['short', 'extended']) {
  const p = sel.pick(code, f.id, cc, cut, cut === 'short' ? c.condensed : null);
  if (!p || p.h.src?.checked !== false) continue;
  const k = `${p.h.src.handle} ${p.h.src.lang} ${String(p.h.src.format).slice(0, 50)}`;
  if (!groups.has(k)) groups.set(k, new Set());
  groups.get(k).add(p.h.videoId);
}
for (const [k, vs] of groups) {
  const res = [];
  for (const id of [...vs].slice(0, 4)) {
    const h = await (await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, { headers: { 'accept-language': 'en' } })).text();
    const tracks = h.match(/"captionTracks":(\[.*?\])/);
    const ps = h.match(/"playabilityStatus":\{"status":"(\w+)"/)?.[1];
    res.push(`${id} ${ps === 'OK' ? (tracks ? JSON.parse(tracks[1]).map((t) => (t.kind || 'manual') + ':' + t.languageCode).join('/') : 'no speech') : 'not playable here'}`);
  }
  console.log(`${k} (${vs.size} picks)\n   ${res.join('\n   ')}`);
}
