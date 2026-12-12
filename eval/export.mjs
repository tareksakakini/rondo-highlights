#!/usr/bin/env node
// The table behind the Highlight Selection Scorecard: one row per country, league and cut.
//
//   npm run eval:export                       # US and Germany, every league, both cuts
//   npm run eval:export -- --countries=US,DE,GB
//
// Rows whose country and league have listed sources (scripts/sources.mjs) are measured; the
// rest keep their keys with empty values until they get sources. For a measured row:
//   population           the country's approximate population (UN 2024 estimate, scripts/lib/countries.mjs)
//   games_tested         finished matches the selection was run on
//   games_correct        of those, matches where the cut it plays in that country is labelled as
//                        that match's highlights (short: a real short cut, or the key moments
//                        of an extended cut)
//   games_any_cut        games of that country and league with a correct cut of either kind (same on both rows),
//                        any_cut_pct as a share of games tested
//   embeddable           of those, how many we expect to play smoothly on our site in that country:
//                        YouTube allows the video there, and its channel either was test-played on
//                        rondohighlights.com from that country (eval/embed-checks.jsonl) or can't refuse
//                        (not a league channel and never refused anywhere: lib/embeds.mjs). Refusing and
//                        untested refusal-prone channels don't count.
//   commentary_pct       share of those with commentary, as checked on each source channel
//   avg_minutes          their average length
//   median_hours_online  how long after kickoff they were published (median)
//   languages            commentary languages of those cuts, as shares
//   with_chapters        extended rows: how many have chapters, so the site can auto-condense them
//   caveats              how far to trust the row: picks from sources matched on weaker evidence (a source's
//                        `caveat`), and channels whose embedding is presumed rather than test-played
//   not_checked          what is still open for the row: cuts whose chapters haven't been read yet
//                        (YouTube rate-limits the reads; npm run eval:chapters picks them up), and
//                        channels whose videos haven't been test-played on the site from that country
//                        (npm run eval:embed + eval/embed-check.browser.js)
// Writes eval/dashboard/selection.json as {rows, meta}; upload it to the dashboard afterwards.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCorpus, evalComps, EVAL_DIR, corpusFile, readJson, dataBranchFile } from './lib/corpus.mjs';
import { SOURCES, COUNTRIES as SERVED, slotsFor } from '../scripts/sources.mjs';
import { selectRegistry } from './lib/select.mjs';
import { labelIndex } from './lib/labels.mjs';
import { embedChecks, refusalProne, embedStatus } from './lib/embeds.mjs';
import { isExcludedMatch } from '../scripts/lib/excluded.mjs';
import { countryName, population } from '../scripts/lib/countries.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)]; }));
const COUNTRIES = String(args.countries ?? SERVED.join(',')).split(',').map((s) => s.trim().toUpperCase());
const LANG = { en: 'English', es: 'Spanish', de: 'German', fr: 'French', it: 'Italian', pt: 'Portuguese', nl: 'Dutch', sv: 'Swedish', da: 'Danish', tr: 'Turkish', ro: 'Romanian', hr: 'Croatian', sk: 'Slovak', sl: 'Slovenian', cs: 'Czech', el: 'Greek', fi: 'Finnish', hi: 'Hindi' };


const corpus = loadCorpus();
const labels = labelIndex();
const selection = selectRegistry(corpus.fixtures, corpus.uploads, { channelTitles: corpus.channels });
// The same selection if channels that can refuse embeds played everywhere they aren't tested: what a row would gain.
const ifUntestedPlay = selectRegistry(corpus.fixtures, corpus.uploads, { channelTitles: corpus.channels, assumeRefusals: false });
const starts = Object.values(corpus.channels).map((c) => Date.parse(c.since)).filter(Number.isFinite);
const reads = Object.values(corpus.channels).map((c) => Date.parse(c.readAt)).filter(Number.isFinite);
const from = Math.max(...starts);
const to = Math.min(...reads) - 3 * 86400e3; // a match counts once its cuts have had three days to come
const handleOf = new Map(corpus.uploads.map((u) => [u.videoId, u.handle]));
const chaptersRead = { ...JSON.parse(dataBranchFile('cache/chapters.json') ?? '{}'), ...readJson(corpusFile('chapters-read.json'), {}) };
const unread = (id) => !corpus.condensed[id] && !chaptersRead[id];
const embeds = embedChecks();
const prone = refusalProne(embeds);
const status = (cc, h) => embedStatus(embeds, prone, cc, h);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s.at(m) : (s.at(m - 1) + s.at(m)) / 2; };
const round1 = (x) => Math.round(x * 10) / 10;

const rows = [];
for (const cc of COUNTRIES) {
  for (const comp of evalComps()) {
    const anyCut = new Set(); // games with a correct cut of either kind
    const pair = [];
    for (const cut of ['extended', 'short']) {
      const row = {
        country: countryName(cc), population: population(cc), country_code: cc, league: comp.short, league_code: comp.code, cut: cut === 'extended' ? 'Extended' : 'Short',
        games_tested: null, games_correct: null, embeddable: null, commentary_pct: null, avg_minutes: null, median_hours_online: null, languages: null, with_chapters: null, not_checked: null, caveats: null,
      };
      rows.push(row);
      pair.push(row);
      if (!slotsFor(comp.code, cc)) continue; // no listed sources yet: keys only

      const fixtures = (corpus.fixtures.get(comp.code) ?? [])
        .filter((f) => f.status === 'FINISHED' && !isExcludedMatch(f))
        .filter((f) => { const k = Date.parse(f.utcDate); return k >= from && k <= to; });
      const correct = [];
      const couldGain = new Map(); // untested refusal-prone channel -> games it would add
      let open = 0; // extended: correct cuts with chapters unread; short: games on an extended fallback whose chapters are unread
      for (const f of fixtures) {
        // Short: a real short cut, or the key moments of an extended cut (auto-condense).
        const pick = selection.pick(comp.code, f.id, cc, cut, cut === 'short' ? corpus.condensed : null);
        if (cut === 'short' && pick && pick.h.kind === 'extended' && !pick.condensed && unread(pick.h.videoId)) open++;
        const isGood = (p) => p && (p.h.kind === cut || p.condensed) && labels.verdict(p.h.videoId, `${comp.code}:${f.id}`)?.ok;
        if (!isGood(pick)) {
          const alt = ifUntestedPlay.pick(comp.code, f.id, cc, cut, cut === 'short' ? corpus.condensed : null);
          const x = alt && handleOf.get(alt.h.videoId);
          if (isGood(alt) && status(cc, x) === 'untested') couldGain.set(x, (couldGain.get(x) ?? 0) + 1);
        }
        if (!pick || (pick.h.kind !== cut && !pick.condensed)) continue;
        if (!labels.verdict(pick.h.videoId, `${comp.code}:${f.id}`)?.ok) continue;
        anyCut.add(f.id);
        correct.push({ h: pick.h, f, sec: pick.condensed ? corpus.condensed[pick.h.videoId].s : pick.h.durationSec });
      }
      const langs = new Map();
      for (const { h } of correct) { const l = h.src?.commentary === false ? 'No commentary' : LANG[h.src?.lang] ?? 'Unknown'; langs.set(l, (langs.get(l) ?? 0) + 1); }
      Object.assign(row, {
        games_tested: fixtures.length,
        games_correct: correct.length,
        embeddable: correct.filter(({ h }) => ['plays', 'presumed'].includes(status(cc, handleOf.get(h.videoId)))).length,
        commentary_pct: correct.length ? Math.round((100 * correct.filter(({ h }) => h.src?.commentary).length) / correct.length) : null,
        avg_minutes: correct.length ? round1(correct.reduce((a, { sec }) => a + sec, 0) / correct.length / 60) : null,
        median_hours_online: correct.length ? round1(median(correct.map(({ h, f }) => (Date.parse(h.publishedAt) - Date.parse(f.utcDate)) / 3.6e6))) : null,
        languages: correct.length ? [...langs].sort((a, b) => b[1] - a[1]).map(([l, n]) => `${l} ${Math.round((100 * n) / correct.length)}%`).join(', ') : null,
        with_chapters: cut === 'extended' ? correct.filter(({ h }) => corpus.condensed[h.videoId]).length : null,
        // How far to trust the row: sources whose cuts are matched or judged on weaker evidence.
        caveats: (() => {
          const by = new Map();
          for (const { h } of correct) if (h.src?.caveat) by.set(h.src.caveat, (by.get(h.src.caveat) ?? 0) + 1);
          const parts = [...by].map(([t, n]) => `${n} of ${correct.length} correct games: ${t}`);
          const presumed = new Set(correct.map(({ h }) => handleOf.get(h.videoId)).filter((x) => status(cc, x) === 'presumed'));
          if (presumed.size) parts.push(`Embedding presumed, not test-played, for ${presumed.size} channel${presumed.size > 1 ? 's' : ''}`);
          return parts.length ? parts.join('; ') : null;
        })(),
        not_checked: (() => {
          const parts = [];
          if (cut === 'extended') open = correct.filter(({ h }) => unread(h.videoId)).length;
          if (open) {
            const chans = [...new Set(correct.map(({ h }) => h).filter((h) => unread(h.videoId)).map((h) => corpus.channels[handleOf.get(h.videoId)]?.title ?? handleOf.get(h.videoId)).filter(Boolean))];
            parts.push(cut === 'extended'
              ? `Chapters of ${open} cut${open > 1 ? 's' : ''} not read yet${chans.length ? ` (${chans.join(', ')})` : ''}, so with chapters may rise by up to ${open}`
              : `${open} game${open > 1 ? 's' : ''} fall back to an extended cut whose chapters aren't read yet: key moments may be possible`);
          }
          const handles = [...new Set(correct.map(({ h }) => handleOf.get(h.videoId)))];
          const untested = handles.filter((x) => status(cc, x) === 'untested');
          const refused = handles.filter((x) => status(cc, x) === 'refused');
          const name = (x) => corpus.channels[x]?.title ?? x;
          const few = (xs) => xs.slice(0, 6).map(name).join(', ') + (xs.length > 6 ? `, and ${xs.length - 6} more` : '');
          if (refused.length) parts.push(`Embedding refused on the site in ${cc} for ${few(refused)}`);
          for (const [x, n] of couldGain) parts.push(`${n} more game${n > 1 ? 's' : ''} if ${name(x)} embeds in ${cc}: not test-played there, so counted as refusing`);
          if (untested.length) parts.push(`Embedding not test-played in ${cc} for ${few(untested)} (a league channel, or one that refused elsewhere)`);
          // Commentary taken from the broadcaster but not yet heard on one of its videos.
          const unheard = [...new Set(correct.filter(({ h }) => h.src?.checked === false).map(({ h }) => handleOf.get(h.videoId)))];
          if (unheard.length) parts.push(`Commentary not yet verified for ${few(unheard)} (assumed from the broadcaster)`);
          return parts.length ? parts.join('; ') : 'Nothing';
        })(),
      });
    }
    // The league as a whole: games with a correct highlight of either cut, on both of its rows.
    for (const r of pair) if (r.games_tested != null) Object.assign(r, { games_any_cut: anyCut.size, any_cut_pct: Math.round((100 * anyCut.size) / r.games_tested) });
  }
}

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const code = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
const meta = [
  { label: 'Made by', value: 'npm run eval:export (eval/export.mjs, branch selection-v2)' },
  { label: 'Matches', value: `Finished matches that kicked off ${day(from)} to ${day(to)}` },
  { label: 'Corpus', value: `${corpus.uploads.length.toLocaleString('en-US')} uploads from ${Object.keys(corpus.channels).length} channels; ${labels.size.toLocaleString('en-US')} labelled videos` },
  { label: 'export.mjs', value: code, type: 'code', lang: 'javascript' },
];
const out = path.join(EVAL_DIR, 'dashboard', 'selection.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ rows, meta }, null, 1) + '\n');
// The same rows as a CSV for the scorecard spreadsheet (one row per country, league and cut).
const COLS = [['Country', 'country'], ['Population', 'population'], ['League', 'league'], ['Cut', 'cut'], ['Games tested', 'games_tested'], ['Games correct', 'games_correct'],
  ['Correct %', (r) => (r.games_tested ? `${Math.round((100 * r.games_correct) / r.games_tested)}%` : '')],
  ['Any cut %', (r) => (r.any_cut_pct == null ? '' : `${r.any_cut_pct}%`)], ['Games with any cut', 'games_any_cut'], ['Embeddable', 'embeddable'],
  ['Commentary %', (r) => (r.commentary_pct == null ? '' : `${r.commentary_pct}%`)], ['Avg minutes', 'avg_minutes'], ['Median hours online', 'median_hours_online'],
  ['Languages', 'languages'], ['With chapters', 'with_chapters'], ['Not checked', 'not_checked'], ['Caveats', 'caveats'], ['Country code', 'country_code'], ['League code', 'league_code']];
const cell = (v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
fs.writeFileSync(out.replace(/\.json$/, '.csv'), [COLS.map(([h]) => h), ...rows.map((r) => COLS.map(([, k]) => (typeof k === 'function' ? k(r) : r[k])))].map((r) => r.map(cell).join(',')).join('\n') + '\n');
for (const r of rows.filter((x) => x.games_tested != null)) console.log(`${r.country} · ${r.league} · ${r.cut}: ${r.games_correct}/${r.games_tested} correct, ${r.avg_minutes} min, ${r.median_hours_online} h after kickoff, ${r.languages}${r.with_chapters != null ? `, ${r.with_chapters} with chapters` : ''}`);
console.log(`${rows.length} rows (${rows.filter((x) => x.games_tested != null).length} measured) → ${path.relative(process.cwd(), out)}`);
