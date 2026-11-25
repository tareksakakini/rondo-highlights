#!/usr/bin/env node
// Per source in scripts/sources.mjs: how many matches it posted a cut for, how many of those
// embed, how many play in the country, their length and how many have chapters.
//
//   npm run eval:sources -- --comp=PL --country=US
//   npm run eval:sources -- --comp=PL --country=US --json     # the same as JSON
//
// "of" is the competition's finished matches in the corpus, or a club's own matches for a club
// channel. Chapters come from the corpus's condensed.json (cuts the condense step has read).

import { loadCorpus } from './lib/corpus.mjs';
import { slotsFor } from '../scripts/sources.mjs';
import { matchSource } from './lib/select.mjs';
import { availableIn } from './lib/picks.mjs';
import { isExcludedMatch } from '../scripts/lib/excluded.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const CODE = String(args.comp ?? 'PL').toUpperCase();
const CC = String(args.country ?? 'US').toUpperCase();
const slots = slotsFor(CODE, CC);
if (!slots) throw new Error(`No sources for ${CODE} in ${CC} in scripts/sources.mjs`);

const c = loadCorpus();
const reads = Object.values(c.channels).map((x) => Date.parse(x.readAt)).filter(Number.isFinite);
const until = args.to ? Date.parse(String(args.to)) : Math.min(...reads) - 3 * 86400e3;
const fixtures = (c.fixtures.get(CODE) ?? []).filter((f) => f.status === 'FINISHED' && !isExcludedMatch(f) && Date.parse(f.utcDate) <= until);
const byHandle = new Map();
for (const u of c.uploads) { if (!byHandle.has(u.handle)) byHandle.set(u.handle, []); byHandle.get(u.handle).push(u); }

const rows = [];
for (const cut of ['extended', 'short']) {
  for (const [rank, s] of slots[cut].entries()) {
    const ups = byHandle.get(s.handle) ?? [];
    const posted = matchSource(CODE, s, fixtures, ups.map((u) => ({ ...u, embeddable: true })), c.channels);
    const embeds = matchSource(CODE, s, fixtures, ups, c.channels);
    const vids = [...embeds.values()].flat();
    const plays = [...embeds.values()].filter((hs) => hs.some((h) => availableIn(h, CC))).length;
    const mins = vids.map((h) => h.durationSec / 60).sort((a, b) => a - b);
    const of = s.team ? fixtures.filter((f) => f.homeTeam.name === s.team || f.awayTeam.name === s.team).length : fixtures.length;
    rows.push({
      cut, rank: rank + 1, handle: s.handle, team: s.team ?? null, lang: s.lang, commentary: s.commentary,
      posted: posted.size, embeds: embeds.size, plays, of,
      minLow: mins.length ? +mins[0].toFixed(1) : null, minMedian: mins.length ? +mins.at(Math.floor(mins.length / 2)).toFixed(1) : null, minHigh: mins.length ? +mins.at(-1).toFixed(1) : null,
      chapters: vids.filter((h) => c.condensed[h.videoId]).length, cuts: vids.length,
    });
  }
}

if (args.json) console.log(JSON.stringify({ comp: CODE, country: CC, matches: fixtures.length, until: new Date(until).toISOString().slice(0, 10), rows }, null, 1));
else console.log(`${CODE} · ${CC} · ${fixtures.length} finished matches to ${new Date(until).toISOString().slice(0, 10)}\n`);
for (const r of args.json ? [] : rows) {
  console.log(`${r.cut.padEnd(9)}${String(r.rank).padStart(2)}  ${r.handle.padEnd(22)} ${String(r.lang ?? '-').padEnd(3)} posted ${String(r.posted).padStart(3)}  embeds ${String(r.embeds).padStart(3)}  plays ${String(r.plays).padStart(3)}/${String(r.of).padEnd(4)} ${r.minLow ?? '-'}–${r.minHigh ?? '-'} min (median ${r.minMedian ?? '-'})  chapters ${r.chapters}/${r.cuts}`);
}
