#!/usr/bin/env node
// Save what the channels posted into the eval corpus (see lib/corpus.mjs).
//
//   npm run eval:snapshot -- --since=2026-08-14      # first snapshot: the season so far
//   npm run eval:snapshot                            # later: only what's new since the last one
//   npm run eval:snapshot -- --budget=2000           # stop before using more YouTube units
//   npm run eval:snapshot -- --handles=@ZDFsport     # also read channels not in config (source survey)
//
// Read-only towards production: it reads the data branch (channel ids, Highlightly fixtures,
// condensed.json) but never writes it. It does share the YouTube key's 10,000 units a day
// with the live refresh, hence --budget (default 3,000). playlistItems costs 1 unit per 50
// uploads; details (videos.list) 1 unit per 50 kept videos. No search.list.
//
// Kept: uploads whose title names a team from the fixtures, or looks like highlights. Club
// channels' interviews, women's and youth games all name a team, so the hard cases stay in.

import fs from 'node:fs';
import { COMPETITIONS } from '../scripts/config.mjs';
import { SHARED_ALIASES, COUNTRIES } from '../scripts/sources.mjs';
import { registryHandles } from '../scripts/lib/registry.mjs';
import { normalize, teamAliases, looksLikeMatchHighlight } from '../scripts/lib/match.mjs';
import {
  loadEnv, dataBranchFile, corpusFile, readJsonlGz, writeJsonlGz, readJson, readJsonGz, writeJsonGz, evalComps, loadFixtures,
} from './lib/corpus.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUDGET = Number(args.budget ?? 3000);
const OVERLAP_MS = 2 * 86400e3; // incremental runs re-read this much before a channel's newest stored upload
const SEASON = Number(args.season ?? 2026);

let quota = 0;
async function yt(endpoint, params, key) {
  const u = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [k, v] of Object.entries({ ...params, key })) u.searchParams.set(k, v);
  const res = await fetch(u);
  quota += 1;
  if (!res.ok) throw new Error(`YouTube ${endpoint} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

function isoDurationToSec(iso) {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso ?? '');
  if (!m) return 0;
  const [, d, h, mi, s] = m.map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + mi * 60 + s;
}

// ---------------------------------------------------------------- fixtures
async function snapshotFixtures(FD) {
  const prev = readJsonGz(corpusFile('fixtures.json.gz'));
  if (prev && !args['refresh-fixtures'] && Date.now() - Date.parse(prev.fetchedAt) < 6 * 3600e3) {
    log(`Fixtures: kept from ${prev.fetchedAt.slice(0, 16)}Z`);
    return prev;
  }
  const comps = {};
  let calls = 0;
  for (const comp of evalComps()) {
    if (comp.highlightly) {
      const cache = JSON.parse(dataBranchFile(`cache/highlightly-${comp.code}-${SEASON}.json`) ?? 'null');
      if (!cache) { log(`  ! ${comp.code}: no Highlightly cache on the data branch`); continue; }
      comps[comp.code] = { source: 'highlightly', fetchedAt: cache.fetchedAt, matches: cache.matches };
    } else {
      if (calls++) await sleep(6500); // football-data free tier: 10 requests a minute
      const res = await fetch(`https://api.football-data.org/v4/competitions/${comp.code}/matches?season=${SEASON}`, { headers: { 'X-Auth-Token': FD } });
      if (!res.ok) { log(`  ! ${comp.code}: football-data ${res.status}`); continue; }
      comps[comp.code] = { source: 'football-data', matches: (await res.json()).matches ?? [] };
    }
    log(`  ${comp.code.padEnd(4)} ${comps[comp.code].matches.length} fixtures (${comps[comp.code].source})`);
  }
  const raw = { season: SEASON, fetchedAt: new Date().toISOString(), comps };
  writeJsonGz(corpusFile('fixtures.json.gz'), raw);
  return raw;
}

// ---------------------------------------------------------------- relevance
/** A test for "this title names a team we have fixtures for", by word n-grams. */
function teamNamer(fixturesByComp) {
  const aliases = new Set();
  const seen = new Set();
  for (const fixtures of fixturesByComp.values()) {
    for (const f of fixtures) {
      for (const t of [f.homeTeam, f.awayTeam]) {
        const k = `${t?.id ?? ''}|${t?.name ?? ''}`;
        if (!t?.name || seen.has(k)) continue;
        seen.add(k);
        for (const a of teamAliases(t)) aliases.add(a);
      }
    }
  }
  // Names only shared aliases spell (French, Arabic...): uploads titled that way are kept too.
  for (const byTeam of Object.values(SHARED_ALIASES)) for (const names of Object.values(byTeam)) for (const n of names) aliases.add(normalize(n).trim());
  return (title) => {
    const w = normalize(title).trim().split(' ');
    for (let i = 0; i < w.length; i++) {
      let g = '';
      for (let n = 0; n < 5 && i + n < w.length; n++) {
        g = n ? `${g} ${w[i + n]}` : w[i];
        if (aliases.has(g)) return true;
      }
    }
    return false;
  };
}

// ---------------------------------------------------------------- uploads
async function readUploads(info, sinceMs, key) {
  const out = [];
  let pageToken;
  for (let page = 0; page < 200; page++) {
    const data = await yt('playlistItems', { part: 'snippet,contentDetails', playlistId: info.uploads, maxResults: 50, ...(pageToken ? { pageToken } : {}) }, key);
    let older = false;
    for (const it of data.items ?? []) {
      const published = it.contentDetails.videoPublishedAt ?? it.snippet.publishedAt;
      if (Date.parse(published) < sinceMs) { older = true; continue; }
      out.push({ videoId: it.contentDetails.videoId, title: it.snippet.title, publishedAt: published });
    }
    pageToken = data.nextPageToken;
    if (older || !pageToken) return { uploads: out, complete: true };
    if (quota >= BUDGET * 0.8) return { uploads: out, complete: false };
  }
  return { uploads: out, complete: false };
}

async function details(ids, key) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const data = await yt('videos', { part: 'contentDetails,status,snippet,player', maxHeight: 360, id: ids.slice(i, i + 50).join(',') }, key);
    for (const v of data.items ?? []) {
      const rr = v.contentDetails.regionRestriction ?? {};
      out.set(v.id, {
        durationSec: isoDurationToSec(v.contentDetails.duration),
        embeddable: v.status.embeddable !== false && v.status.privacyStatus === 'public',
        live: v.snippet.liveBroadcastContent !== 'none' || undefined,
        vertical: (v.player?.embedWidth != null && Number(v.player.embedWidth) < Number(v.player.embedHeight)) || undefined,
        allow: rr.allowed?.length ? [...rr.allowed].sort() : undefined,
        block: rr.blocked?.length ? [...rr.blocked].sort() : undefined,
      });
    }
  }
  return out;
}

async function main() {
  loadEnv();
  const YT = process.env.YOUTUBE_API_KEY;
  const FD = process.env.FOOTBALL_DATA_KEY;
  if (!YT || !FD) throw new Error('Missing YOUTUBE_API_KEY or FOOTBALL_DATA_KEY in .env');

  log('Fixtures');
  const fixturesRaw = await snapshotFixtures(FD);
  const namesTeam = teamNamer(loadFixtures(fixturesRaw));

  const condensed = dataBranchFile('condensed.json');
  // The site's key moments, on top of the ones npm run eval:chapters found itself (keep both).
  if (condensed) writeJsonGz(corpusFile('condensed.json.gz'), { ...readJsonGz(corpusFile('condensed.json.gz'), {}), ...JSON.parse(condensed) });

  const store = JSON.parse(dataBranchFile('cache/channels.json') ?? '{}');
  const book = readJson(corpusFile('channels.json'), { since: null, channels: {} });
  const meta = book.channels;
  const existing = readJsonlGz(corpusFile('uploads.jsonl.gz'));
  const byId = new Map(existing.map((u) => [u.videoId, u]));
  const newestByHandle = new Map();
  for (const u of existing) if (!(newestByHandle.get(u.handle) >= u.publishedAt)) newestByHandle.set(u.handle, u.publishedAt);

  const extra = String(args.handles ?? '').split(',').filter(Boolean);
  // The config's channels, plus every channel a registry source reads (in any country): without
  // these, registry-only sources went unread, and the eval window (which ends at the least recently
  // read channel) stuck at their last manual read.
  const registry = evalComps().flatMap((c) => [...registryHandles(c.code, COUNTRIES)]);
  const handles = [...new Set([...evalComps().flatMap((c) => c.channels.map((ch) => ch.handle)), ...registry, ...extra])];
  // An explicit --since reads every channel from there (and resumes partial ones); otherwise
  // each channel carries on from its newest stored upload, and a new one starts at the corpus start.
  const since = args.since ? Date.parse(String(args.since)) : null;
  if (since && (!book.since || since < Date.parse(book.since))) book.since = new Date(since).toISOString();
  if (!book.since) throw new Error('First snapshot: say where the corpus starts, e.g. --since=2026-08-14');
  log(`\nUploads from ${handles.length} channels (budget ${BUDGET} units)`);

  const fresh = [];
  let stopped = null;
  for (const handle of handles) {
    if (quota >= BUDGET * 0.8) { stopped = handle; break; }
    let info = store[handle]?.id ? store[handle] : null;
    if (!info) {
      const item = (await yt('channels', { part: 'snippet,contentDetails', forHandle: handle }, YT)).items?.[0];
      if (!item) { log(`  ! ${handle}: not found`); continue; }
      info = { id: item.id, title: item.snippet.title, uploads: item.contentDetails.relatedPlaylists.uploads };
    }
    const newest = newestByHandle.get(handle);
    const from = since ?? (newest && !meta[handle]?.partial ? Date.parse(newest) - OVERLAP_MS : Date.parse(book.since));
    let read;
    try { read = await readUploads(info, from, YT); } catch (e) { log(`  ! ${handle}: ${String(e.message).slice(0, 80)}`); continue; }
    const { uploads, complete } = read;
    const keep = uploads.filter((u) => !byId.has(u.videoId) && (namesTeam(u.title) || looksLikeMatchHighlight(u.title, { fixtures: true, channelId: info.id })));
    for (const u of keep) fresh.push({ ...u, handle, channelId: info.id });
    const covered = complete ? new Date(from).toISOString() : (uploads.at(-1)?.publishedAt ?? new Date().toISOString());
    const prev = meta[handle]?.since;
    meta[handle] = {
      id: info.id, title: info.title,
      since: prev && prev < covered && !meta[handle]?.partial ? prev : covered,
      readAt: new Date().toISOString(),
      ...(complete ? {} : { partial: true }),
    };
    log(`  ${handle.padEnd(26)} ${String(uploads.length).padStart(5)} uploads → ${String(keep.length).padStart(4)} kept${complete ? '' : '  (stopped early: budget)'}`);
  }
  if (stopped) log(`\n! Budget reached before ${stopped}: run again tomorrow to carry on.`);

  log(`\nDetails for ${fresh.length} new uploads`);
  const d = await details(fresh.map((u) => u.videoId), YT);
  let gone = 0;
  for (const u of fresh) {
    const x = d.get(u.videoId);
    if (!x) { gone++; continue; }
    for (const [k, v] of Object.entries(x)) if (v === undefined) delete x[k];
    byId.set(u.videoId, { ...u, ...x });
  }
  const rows = [...byId.values()].sort((a, b) => a.handle.localeCompare(b.handle) || a.publishedAt.localeCompare(b.publishedAt));
  writeJsonlGz(corpusFile('uploads.jsonl.gz'), rows);
  book.channels = Object.fromEntries(Object.entries(meta).sort());
  fs.writeFileSync(corpusFile('channels.json'), JSON.stringify(book, null, 1) + '\n');
  log(`Corpus: ${rows.length} uploads (${fresh.length - gone} new${gone ? `, ${gone} gone before details` : ''}). YouTube quota used: ~${quota} units.`);
}

main().catch((e) => { console.error(`✖ ${e.message}`); process.exit(1); });
