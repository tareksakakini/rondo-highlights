#!/usr/bin/env node
// Survey candidate channels before listing them as sources: for each channel and competition,
// the uploads that today's keyword matcher ties to a match, their lengths, where they play and a
// few example titles (to write a title format from).
//
//   npm run eval:survey -- --handles=@DAZNIT,@skysport
//   npm run eval:survey -- --handles=@DAZNIT --comp=SA --all     # every matched title

import { loadCorpus, evalComps } from './lib/corpus.mjs';
import { matchVideosToFixtures, withEmbedBlocks } from '../scripts/lib/match.mjs';
import { availableIn } from './lib/picks.mjs';
import { isExcludedMatch } from '../scripts/lib/excluded.mjs';
import { COUNTRIES } from '../scripts/sources.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)]; }));
const HANDLES = String(args.handles ?? '').split(',').filter(Boolean);
const c = loadCorpus();
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

for (const handle of HANDLES) {
  const ups = c.uploads.filter((u) => u.handle === handle && !u.vertical);
  console.log(`\n■ ${handle} (${c.channels[handle]?.title ?? '?'}) — ${ups.length} uploads kept`);
  for (const comp of evalComps()) {
    if (args.comp && comp.code !== args.comp) continue;
    const fx = (c.fixtures.get(comp.code) ?? []).filter((f) => f.status === 'FINISHED' && !isExcludedMatch(f));
    const vids = ups.map((u) => withEmbedBlocks({ ...u, channel: handle, priority: 0 }, u.channelId));
    const found = matchVideosToFixtures(fx, vids, { windowHours: 120 });
    const hs = [...found.values()].flat();
    if (!hs.length) continue;
    const where = COUNTRIES.map((cc) => `${cc} ${Math.round((100 * hs.filter((h) => availableIn(h, cc)).length) / hs.length)}`).join(' ');
    console.log(`  ${comp.code.padEnd(4)} ${String(found.size).padStart(3)} matches, ${String(hs.length).padStart(3)} cuts, median ${(median(hs.map((h) => h.durationSec)) / 60).toFixed(1)} min | ${where}`);
    const show = args.all ? hs : hs.filter((h, i) => i % Math.max(1, Math.floor(hs.length / 4)) === 0).slice(0, 4);
    for (const h of show) console.log(`       ${(h.durationSec / 60).toFixed(1).padStart(5)}  ${h.title.slice(0, 110)}`);
  }
}
