#!/usr/bin/env node
// Record an eval run for the Highlight Selection Scorecard dashboard.
//
//   npm run eval:export -- --run=2026-11-24-b --label="Premier League · US on listed sources" \
//     --note="NBC, then Telemundo, for extended; clubs, home first, for short" --selector=registry
//
// Measures every competition for --countries (default US,DE) with --selector (default
// registry: listed sources where a competition and country have them, today's matcher
// elsewhere), then writes four files in eval/dashboard/, each {rows, meta}:
//   runs.json      one row per run × competition × country (kept: a run id replaces its own rows)
//   runlog.json    one row per run
//   issues.json    wrong videos a visitor meets in the latest run, picked or within reach
//   sources.json   the listed sources of every competition and country that has them
// Upload them to the dashboard afterwards (see eval/README.md).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EVAL_DIR, readJson } from './lib/corpus.mjs';
import { COMPETITIONS } from '../scripts/config.mjs';
import { SOURCES } from '../scripts/sources.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.replace(/^--/, ''), true] : [a.slice(2, i), a.slice(i + 1)]; }));
if (!args.run || !args.label) throw new Error('Give --run=<id> and --label="<what changed>"');
const SELECTOR = String(args.selector ?? 'registry');
const COUNTRIES = String(args.countries ?? 'US,DE');
const DIR = path.join(EVAL_DIR, 'dashboard');
const tmp = `_export-${process.pid}`;

const node = (script, extra) => {
  const r = spawnSync(process.execPath, [path.join(EVAL_DIR, script), ...extra], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${script} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
};
node('run.mjs', [`--selector=${SELECTOR}`, `--countries=${COUNTRIES}`, `--save=${tmp}`]);
const out = readJson(path.join(EVAL_DIR, 'out', `${tmp}.json`));
fs.rmSync(path.join(EVAL_DIR, 'out', `${tmp}.json`));

const prev = (name) => readJson(path.join(DIR, `${name}.json`), { rows: [] }).rows;
const runs = prev('runs').filter((r) => r.run !== args.run);
const log = prev('runlog').filter((r) => r.run !== args.run);
const seq = Number(args.seq ?? Math.max(0, ...log.map((r) => r.run_seq)) + 1);
const date = String(args.date ?? new Date().toISOString().slice(0, 10));
const usesSources = (code, cc) => SELECTOR === 'registry' && !!SOURCES[code]?.[cc];
const nameOf = (code) => COMPETITIONS.find((c) => c.code === code)?.short ?? code;

const fresh = [];
for (const [k, s] of Object.entries(out.summary)) {
  const [code, cc] = k.split('|');
  if (code === 'ALL') continue;
  fresh.push({
    run: args.run, run_seq: seq, run_date: date, run_label: args.label,
    competition: code, competition_name: nameOf(code), country: cc, method: usesSources(code, cc) ? 'sources' : 'matcher',
    matches: s.matches, any_cut: s.any, short_cut: s.short, short_or_condensed: s.shortSlot, extended_cut: s.ext,
    picks: s.picks, labelled_picks: s.labelled, wrong_picks: s.wrong, wrong_in_reach: s.poolWrong, good_not_offered: s.missed,
    picks_checked: s.knownPicks, picks_commentary: s.commentaryPicks, picks_english: s.englishPicks, one_channel_share: s.oneSource,
  });
}
const order = (a, b) => a.run_seq - b.run_seq || COMPETITIONS.findIndex((c) => c.code === a.competition) - COMPETITIONS.findIndex((c) => c.code === b.competition) || a.country.localeCompare(b.country);
runs.push(...fresh);
runs.sort(order);

const pairs = fresh.length;
log.push({
  run: args.run, run_seq: seq, run_date: date, run_label: args.label, run_note: String(args.note ?? ''), selector: SELECTOR,
  countries: COUNTRIES, pairs_measured: pairs, pairs_on_sources: fresh.filter((r) => r.method === 'sources').length,
  matches_window: `${out.corpus.from} to ${out.corpus.to}`, corpus_uploads: out.corpus.uploads, labels: out.corpus.labels,
});
log.sort((a, b) => a.run_seq - b.run_seq);

const sources = [];
for (const [code, countries] of Object.entries(SOURCES)) {
  for (const cc of Object.keys(countries)) {
    const rep = JSON.parse(node('sources-report.mjs', [`--comp=${code}`, `--country=${cc}`, '--json']));
    for (const r of rep.rows) {
      sources.push({
        competition: code, competition_name: nameOf(code), country: cc, cut: r.cut, rank: r.rank, channel: r.handle,
        club: r.team ?? '', language: r.lang ?? '', commentary: r.commentary ? 'yes' : 'no',
        posted: r.posted, embeddable: r.embeds, plays_here: r.plays, matches: r.of,
        minutes_median: r.minMedian, minutes_low: r.minLow, minutes_high: r.minHigh, with_chapters: r.chapters, cuts: r.cuts,
      });
    }
  }
}

const issues = out.issues.map((i) => ({ run: args.run, ...i, competition_name: nameOf(i.competition) }));

const code = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
const meta = (what) => [
  { label: 'Made by', value: `npm run eval:export (eval/export.mjs, branch selection-v2), run ${args.run}` },
  { label: 'Measures', value: what },
  { label: 'Corpus', value: `${out.corpus.uploads.toLocaleString('en-US')} uploads; matches ${out.corpus.from} to ${out.corpus.to}; ${out.corpus.labels.toLocaleString('en-US')} labels` },
  { label: 'export.mjs', value: code, type: 'code', lang: 'javascript' },
];
fs.mkdirSync(DIR, { recursive: true });
const write = (name, rows, what) => fs.writeFileSync(path.join(DIR, `${name}.json`), JSON.stringify({ rows, meta: meta(what) }, null, 1) + '\n');
write('runs', runs, 'Every run, per competition and visitor country: coverage, wrong picks, wrong cuts within reach, commentary');
write('runlog', log, 'One row per run: what changed and how much was measured');
write('issues', issues, 'Wrong videos a visitor meets in the latest run: picked, or among the cuts they can switch to');
write('sources', sources, 'Listed sources per competition and country, with coverage, embedding, length and chapters');
console.log(`Run ${args.run} (#${seq}): ${fresh.length} competition × country rows, ${issues.length} live wrong videos, ${sources.length} sources → eval/dashboard/`);
