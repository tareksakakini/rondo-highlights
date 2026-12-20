// The eval corpus: what the channels posted and the season's fixtures, saved once so every
// selector can be measured offline (no API calls, same answer every run).
//
//   eval/corpus/uploads.jsonl.gz   one line per upload that names a team or looks like highlights,
//                                  with its details (length, embeddable, country restrictions)
//   eval/corpus/channels.json      per channel: id, title, how far back its uploads were read
//   eval/corpus/fixtures.json.gz   raw fixtures as the feeds gave them (football-data, Highlightly)
//   eval/corpus/condensed.json.gz  key moments per extended cut (the data branch's condensed.json)

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COMPETITIONS } from '../../scripts/config.mjs';
import { toFixtures } from '../../scripts/lib/highlightly.mjs';
import { registryHandles } from '../../scripts/lib/registry.mjs';
import { COUNTRIES } from '../../scripts/sources.mjs';

export const EVAL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = path.resolve(EVAL_DIR, '..');
export const CORPUS_DIR = path.join(EVAL_DIR, 'corpus');
export const corpusFile = (name) => path.join(CORPUS_DIR, name);

export function readJsonlGz(file) {
  if (!fs.existsSync(file)) return [];
  return zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

export function writeJsonlGz(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(rows.map((r) => JSON.stringify(r)).join('\n') + '\n', { level: 9 }));
}

export function readJsonGz(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
}

export function writeJsonGz(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
}

export function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

/** A file from the data branch the live site reads (read-only), or null. */
export function dataBranchFile(p, ref = 'origin/data') {
  try {
    return execFileSync('git', ['show', `${ref}:${p}`], { cwd: ROOT, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
  } catch {
    return null;
  }
}

/** KEY=value lines from the repo's .env into process.env (as ingest does). */
export function loadEnv() {
  try {
    for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch { /* no .env */ }
}

/** Channels the snapshot keeps reading: the config's, plus every one a registry source reads in any country. */
export const trackedHandles = () => new Set(evalComps().flatMap((c) => [...c.channels.map((ch) => ch.handle), ...registryHandles(c.code, COUNTRIES)]));

/**
 * The games the eval scores: from the latest channel start to the least recently read channel, less
 * three days so a match's cuts have had time to come. Only tracked channels count: a candidate channel
 * read once for a survey (and never again) would otherwise freeze the window at that read.
 */
export function evalWindow(channels) {
  const tracked = trackedHandles();
  const list = Object.entries(channels).filter(([h]) => tracked.has(h)).map(([, c]) => c);
  const use = list.length ? list : Object.values(channels);
  const from = Math.max(...use.map((c) => Date.parse(c.since)).filter(Number.isFinite));
  const to = Math.min(...use.map((c) => Date.parse(c.readAt)).filter(Number.isFinite)) - 3 * 86400e3;
  return { from, to };
}

/** Competitions the eval covers: the running ones (finished tournaments stay out). */
export const evalComps = (only = null) =>
  COMPETITIONS.filter((c) => c.source === 'fixtures' && !c.archive && !c.optional && (!only || only.includes(c.code)));

/**
 * Fixtures per competition, built from the raw feeds the way ingest builds them: football-data
 * competitions first, so Highlightly ones borrow their club names and crests.
 * @returns Map code -> fixtures (football-data shape)
 */
export function loadFixtures(raw = readJsonGz(corpusFile('fixtures.json.gz'))) {
  if (!raw) throw new Error('No eval/corpus/fixtures.json.gz: run `npm run eval:snapshot` first.');
  const out = new Map();
  const knownTeams = new Map();
  for (const comp of COMPETITIONS) {
    const entry = raw.comps[comp.code];
    if (!entry) continue;
    const fixtures = entry.source === 'highlightly'
      ? toFixtures(entry.matches, { season: raw.season, national: comp.group === 'national', knownTeams: [...knownTeams.values()] })
      : entry.matches;
    for (const f of fixtures) for (const t of [f.homeTeam, f.awayTeam]) if (t?.id) knownTeams.set(t.id, t);
    out.set(comp.code, fixtures);
  }
  return out;
}

/** Everything the eval reads, in one object. */
export function loadCorpus() {
  const uploads = readJsonlGz(corpusFile('uploads.jsonl.gz'));
  const channels = readJson(corpusFile('channels.json'), { channels: {} }).channels;
  const fixturesRaw = readJsonGz(corpusFile('fixtures.json.gz'));
  const condensed = readJsonGz(corpusFile('condensed.json.gz'), {});
  return { uploads, channels, fixturesRaw, fixtures: loadFixtures(fixturesRaw), condensed };
}
