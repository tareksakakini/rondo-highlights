#!/usr/bin/env node
// Chapters for listed extended cuts the live site's condense step hasn't read (sources it doesn't
// use yet), so the eval knows which can be auto-condensed. Reads each video's watch page once,
// the way scripts/condense.mjs does, and adds the key moments to eval/corpus/condensed.json.gz.
// Videos read without chapters are remembered in eval/corpus/chapters-read.json.
//
//   npm run eval:chapters                      # every registered extended source
//   npm run eval:chapters -- --max=150

import fs from 'node:fs';
import { loadCorpus, corpusFile, readJsonGz, writeJsonGz, readJson, dataBranchFile } from './lib/corpus.mjs';
import { SOURCES, COUNTRIES, slotsFor } from '../scripts/sources.mjs';
import { selectRegistry } from './lib/select.mjs';
import { parseChapters, momentsFor } from '../scripts/lib/condense.mjs';
import { availableIn } from './lib/picks.mjs';

// Watch pages only carry chapters where the video plays, so cuts that don't play in HERE (the
// country this runs from; --here=DE over a German VPN) are skipped and left for that country.
const HERE = String(process.argv.find((a) => a.startsWith('--here='))?.slice(7) ?? 'US').toUpperCase();

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const MAX = Number(args.max ?? 200);
const corpus = loadCorpus();
const sel = selectRegistry(corpus.fixtures, corpus.uploads, { channelTitles: corpus.channels });
const siteRead = JSON.parse(dataBranchFile('cache/chapters.json') ?? '{}');
const readFile = corpusFile('chapters-read.json');
const read = readJson(readFile, {});
const condensed = readJsonGz(corpusFile('condensed.json.gz'), {});

const todo = new Map();
for (const code of Object.keys(SOURCES)) {
  for (const cc of COUNTRIES.filter((x) => slotsFor(code, x))) {
    for (const f of corpus.fixtures.get(code) ?? []) {
      for (const h of sel.poolFor(code, f.id, cc)) {
        if (h.kind !== 'extended' || condensed[h.videoId] || read[h.videoId] || siteRead[h.videoId]) continue;
        if (!availableIn(h, HERE)) continue;
        todo.set(h.videoId, h);
      }
    }
  }
}
console.log(`${todo.size} extended cuts never read; reading up to ${MAX}`);
let n = 0, found = 0;
for (const h of todo.values()) {
  if (n >= MAX) break;
  n++;
  const r = await fetch(`https://www.youtube.com/watch?v=${h.videoId}&hl=en`, { headers: { 'accept-language': 'en-US,en;q=0.8' } });
  const chapters = r.ok ? parseChapters(await r.text()) : null;
  if (chapters === null) { console.log(`  ${h.videoId}: no page data, stopping`); break; }
  const m = momentsFor(chapters, h.durationSec);
  if (m) { condensed[h.videoId] = m; found++; }
  read[h.videoId] = { at: new Date().toISOString(), chapters: chapters.length };
  await new Promise((res) => setTimeout(res, 700));
}
writeJsonGz(corpusFile('condensed.json.gz'), condensed);
fs.writeFileSync(readFile, JSON.stringify(read, null, 1) + '\n');
console.log(`Read ${n}: ${found} with chapters.`);
