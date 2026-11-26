#!/usr/bin/env node
// Measure a selector against the corpus and the labels, per competition and country.
//
//   npm run eval                                   # today's selector, US and Germany
//   npm run eval -- --countries=US,DE,GB --comps=PL,BL1
//   npm run eval -- --save=baseline                # keep per-match picks in eval/out/baseline.json
//   npm run eval -- --selector=v2 --against=baseline --gate   # fail on any regression
//   npm run eval -- --list=unlabelled              # picks with no label yet, to label next
//   npm run eval -- --list=wrong|missed|picks      # what went wrong / was left out / everything
//
// Per competition × country, over finished matches the corpus covers:
//   any      a cut plays there at all             short   a real short cut plays
//   short*   short, or an extended cut's key moments (auto-condense)
//   ext      a real extended cut plays
//   picks    videos the site would play (short slot + extended slot), and how many are labelled
//   wrong    labelled picks that aren't highlights of that match (the precision errors)
//   pool✗    labelled-wrong videos anywhere in what plays there (a visitor can switch cuts)
//   missed   labelled highlights of the match that play there but weren't selected (recall)

import { embedChecks, refusalProne } from './lib/embeds.mjs';
import { EMBED_BLOCKED } from '../scripts/config.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { loadCorpus, EVAL_DIR, readJson, evalComps } from './lib/corpus.mjs';
import { SELECTORS } from './lib/select.mjs';
import { pickCut, playable } from './lib/picks.mjs';
import { labelIndex } from './lib/labels.mjs';
import { isExcludedMatch } from '../scripts/lib/excluded.mjs';
import { SOURCES } from '../scripts/sources.mjs';
import { withEmbedBlocks } from '../scripts/lib/match.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const list = (v, d) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : d);
const COUNTRIES = list(args.countries, ['US', 'DE']);
const COMPS = list(args.comps, null)?.map((c) => c.toUpperCase());
const OUT_DIR = path.join(EVAL_DIR, 'out');
const SETTLE_MS = 3 * 86400e3; // a match counts once its cuts have had this long to come

const corpus = loadCorpus();
const selector = SELECTORS[args.selector ?? 'current'];
if (!selector) throw new Error(`No selector "${args.selector}" (have: ${Object.keys(SELECTORS).join(', ')})`);
const labels = labelIndex();
const positives = labels.positives();

const starts = Object.values(corpus.channels).map((c) => Date.parse(c.since)).filter(Number.isFinite);
const reads = Object.values(corpus.channels).map((c) => Date.parse(c.readAt)).filter(Number.isFinite);
const from = args.from ? Date.parse(String(args.from)) : Math.max(...starts);
const to = args.to ? Date.parse(String(args.to)) : Math.min(...reads) - SETTLE_MS;

const selection = selector(corpus.fixtures, corpus.uploads, { channelTitles: corpus.channels });
const titleOf = new Map(corpus.uploads.map((u) => [u.videoId, u]));
// What we know of a channel (commentary, language), from any source list that names it.
const FACTS = new Map();
for (const countries of Object.values(SOURCES)) for (const slots of Object.values(countries)) for (const list of Object.values(slots)) for (const s of list) if (!FACTS.has(s.handle)) FACTS.set(s.handle, s);
const handleOf = (h) => h.handle ?? titleOf.get(h.videoId)?.handle;

const rows = []; // one per fixture × country
const perMatch = {}; // saved with --save
for (const comp of evalComps(COMPS)) {
  const fixtures = (corpus.fixtures.get(comp.code) ?? [])
    .filter((f) => f.status === 'FINISHED' && !isExcludedMatch(f))
    .filter((f) => { const k = Date.parse(f.utcDate); return k >= from && k <= to; });
  for (const f of fixtures) {
    const key = `${comp.code}:${f.id}`;
    const name = `${f.homeTeam.shortName ?? f.homeTeam.name} ${f.score?.fullTime?.home ?? '?'}-${f.score?.fullTime?.away ?? '?'} ${f.awayTeam.shortName ?? f.awayTeam.name}`;
    perMatch[key] = { name, kickoff: f.utcDate, videos: [], countries: {} };
    for (const cc of COUNTRIES) {
      const hl = selection.poolFor(comp.code, f.id, cc);
      for (const h of hl) if (!perMatch[key].videos.includes(h.videoId)) perMatch[key].videos.push(h.videoId);
      const plays = playable(hl, cc);
      const s = selection.pick(comp.code, f.id, cc, 'short', corpus.condensed);
      const e = selection.pick(comp.code, f.id, cc, 'extended', null);
      const picks = [...new Map([s, e].filter(Boolean).map((c) => [c.h.videoId, c.h])).values()];
      const verdicts = picks.map((h) => ({ h, l: labels.verdict(h.videoId, key) }));
      const poolWrong = plays.filter((h) => labels.verdict(h.videoId, key)?.ok === false);
      const selected = new Set(hl.map((h) => h.videoId));
      const missed = (positives.get(key) ?? []).filter((v) => !selected.has(v) && titleOf.has(v) && playable([withEmbedBlocks(titleOf.get(v), titleOf.get(v).channelId)], cc).length);
      rows.push({
        comp: comp.code, cc, key, name, f, round: f.matchday ?? f.stage,
        any: plays.length > 0,
        short: plays.some((h) => h.kind === 'short'),
        shortSlot: !!s && (s.h.kind === 'short' || s.condensed),
        ext: plays.some((h) => h.kind === 'extended'),
        shortPick: s, extPick: e, verdicts, poolWrong, missed,
      });
      perMatch[key].countries[cc] = { short: s ? `${s.h.videoId}${s.condensed ? '~' : ''}` : null, ext: e?.h.videoId ?? null };
    }
  }
}

// ---------------------------------------------------------------- report
const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '-');
const pad = (s, n) => String(s).padStart(n);
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
console.log(`Selector "${args.selector ?? 'current'}" · matches ${day(from)} → ${day(to)} · ${corpus.uploads.length} uploads · ${labels.size} labels\n`);
console.log(`${'comp'.padEnd(5)}${'cc'.padEnd(4)}${pad('matches', 8)} │${pad('any', 6)}${pad('short', 7)}${pad('short*', 8)}${pad('ext', 6)} │${pad('picks', 7)}${pad('labelled', 10)}${pad('wrong', 7)} │${pad('pool✗', 7)}${pad('missed', 8)}`);
const groups = new Map();
for (const r of rows) {
  for (const k of [`${r.comp}|${r.cc}`, `ALL|${r.cc}`]) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
}
const sortedKeys = [...groups.keys()].sort((a, b) => {
  const [ca, xa] = a.split('|'); const [cb, xb] = b.split('|');
  return (ca === 'ALL') - (cb === 'ALL') || ca.localeCompare(cb) || COUNTRIES.indexOf(xa) - COUNTRIES.indexOf(xb);
});
const summary = {};
for (const k of sortedKeys) {
  const g = groups.get(k);
  const [comp, cc] = k.split('|');
  const picks = g.flatMap((r) => r.verdicts);
  const labelled = picks.filter((p) => p.l);
  const wrong = labelled.filter((p) => !p.l.ok);
  const s = {
    matches: g.length, any: g.filter((r) => r.any).length, short: g.filter((r) => r.short).length,
    shortSlot: g.filter((r) => r.shortSlot).length, ext: g.filter((r) => r.ext).length,
    picks: picks.length, labelled: labelled.length, wrong: wrong.length,
    poolWrong: g.reduce((a, r) => a + r.poolWrong.length, 0), missed: g.reduce((a, r) => a + r.missed.length, 0),
  };
  summary[k] = s;
  if (comp === 'ALL' && cc === COUNTRIES[0]) console.log('─'.repeat(83));
  console.log(`${comp.padEnd(5)}${cc.padEnd(4)}${pad(s.matches, 8)} │${pad(pct(s.any, s.matches), 6)}${pad(pct(s.short, s.matches), 7)}${pad(pct(s.shortSlot, s.matches), 8)}${pad(pct(s.ext, s.matches), 6)} │${pad(s.picks, 7)}${pad(s.labelled, 10)}${pad(s.wrong, 7)} │${pad(s.poolWrong, 7)}${pad(s.missed, 8)}`);
}

// ---------------------------------------------------------------- quality of what plays
// commentary  picks from a channel whose cuts have commentary (as checked for scripts/sources.mjs)
// one source  extended slot: in each round, the share of matches whose cut comes from that
//             round's most used channel, averaged over rounds (100% = one channel all season)
// unknown     picks from channels nobody has checked yet
console.log(`\n${'comp'.padEnd(5)}${'cc'.padEnd(4)}${pad('commentary', 12)}${pad('english', 9)}${pad('one source', 12)}${pad('unknown', 9)}   sources: ${args.selector ?? 'current'}`);
for (const k of sortedKeys) {
  const g = groups.get(k);
  const [comp, cc] = k.split('|');
  const picks = g.flatMap((r) => r.verdicts.map((p) => FACTS.get(handleOf(p.h))));
  const known = picks.filter(Boolean);
  const byRound = new Map();
  for (const r of g) {
    if (!r.extPick || r.extPick.h.kind !== 'extended') continue;
    const rk = `${r.comp}|${r.round}`;
    if (!byRound.has(rk)) byRound.set(rk, []);
    byRound.get(rk).push(handleOf(r.extPick.h));
  }
  const shares = [...byRound.values()].map((hs) => { const c = new Map(); for (const h of hs) c.set(h, (c.get(h) ?? 0) + 1); return Math.max(...c.values()) / hs.length; });
  const one = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 0;
  if (comp === 'ALL' && cc === COUNTRIES[0]) console.log('─'.repeat(50));
  Object.assign(summary[k], { knownPicks: known.length, commentaryPicks: known.filter((s) => s.commentary).length, englishPicks: known.filter((s) => s.lang === 'en').length, oneSource: shares.length ? +one.toFixed(3) : null });
  console.log(`${comp.padEnd(5)}${cc.padEnd(4)}${pad(pct(known.filter((s) => s.commentary).length, known.length), 12)}${pad(pct(known.filter((s) => s.lang === 'en').length, known.length), 9)}${pad(shares.length ? `${Math.round(100 * one)}%` : '-', 12)}${pad(picks.length - known.length, 9)}`);
}

// ---------------------------------------------------------------- lists
const vidLine = (h, extra = '') => {
  const u = titleOf.get(h.videoId) ?? h;
  return `${h.videoId}  ${u.handle ?? ''}  ${Math.floor((u.durationSec ?? 0) / 60)}m${String((u.durationSec ?? 0) % 60).padStart(2, '0')}  ${u.title}${extra}`;
};
if (args.list) {
  const want = String(args.list);
  const seen = new Set();
  console.log(`\n--list=${want}`);
  for (const r of rows) {
    const items = want === 'wrong' ? r.verdicts.filter((p) => p.l && !p.l.ok).map((p) => [p.h, ` ✗ ${p.l.why ?? ''}`])
      : want === 'missed' ? r.missed.map((v) => [titleOf.get(v), ' (missed)'])
      : want === 'unlabelled' ? r.verdicts.filter((p) => !p.l).map((p) => [p.h, ''])
      : r.verdicts.map((p) => [p.h, p.l ? (p.l.ok ? ' ✓' : ` ✗ ${p.l.why ?? ''}`) : '']);
    const fresh = items.filter(([h]) => !seen.has(`${r.key}|${h.videoId}`));
    if (!fresh.length) continue;
    console.log(`${r.key}  ${r.name}  [${r.f.utcDate.slice(0, 10)}]  ${r.cc}`);
    for (const [h, extra] of fresh) { seen.add(`${r.key}|${h.videoId}`); console.log(`   ${vidLine(h, extra)}`); }
  }
}

// ---------------------------------------------------------------- save / compare
if (args.save) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `${args.save}.json`);
  // Wrong videos a visitor meets: picked, or among the cuts they can switch to.
  const issues = [];
  for (const r of rows) {
    const picked = new Set(r.verdicts.map((p) => p.h.videoId));
    for (const h of [...r.verdicts.map((p) => p.h), ...r.poolWrong.filter((x) => !picked.has(x.videoId))]) {
      const l = labels.verdict(h.videoId, r.key);
      if (!l || l.ok) continue;
      issues.push({ competition: r.comp, country: r.cc, key: r.key, match: r.name, kickoff: r.f.utcDate.slice(0, 10), video_id: h.videoId, title: h.title, channel: handleOf(h) ?? '', why: l.why ?? 'other', seen_as: picked.has(h.videoId) ? 'picked' : 'in reach' });
    }
  }
  const corpusInfo = { uploads: corpus.uploads.length, labels: labels.size, from: day(from), to: day(to) };
  fs.writeFileSync(file, JSON.stringify({ selector: args.selector ?? 'current', at: new Date().toISOString(), countries: COUNTRIES, corpus: corpusInfo, summary, issues, matches: perMatch }, null, 1) + '\n');
  console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
}

if (args.against) {
  const base = readJson(path.join(OUT_DIR, `${args.against}.json`));
  if (!base) throw new Error(`No eval/out/${args.against}.json`);
  const channelOf = new Map(corpus.uploads.map((u) => [u.videoId, u.channelId]));
  const verdictOf = (key, pick) => (pick ? labels.verdict(pick.replace(/~$/, ''), key) : null);
  const changes = { better: [], worse: [], swapped: [], unjudged: [], awaitingEmbedTest: [] };
  // A pick from a channel that can refuse embeds and isn't test-played in that country yet counts as
  // refusing there (lib/select.mjs). Losing it waits on that test; it isn't a selection regression.
  const checks = embedChecks();
  const prone = refusalProne(checks);
  const handleOfVideo = new Map(corpus.uploads.map((u) => [u.videoId, u.handle]));
  const untestedHere = (pick, cc) => { const h = pick && handleOfVideo.get(pick.replace(/~$/, '')); return !!h && prone.has(h) && !checks.get(`${cc} ${h}`)?.plays; };
  for (const [key, m] of Object.entries(perMatch)) {
    const b = base.matches[key];
    if (!b) continue;
    for (const cc of COUNTRIES) {
      for (const slot of ['short', 'ext']) {
        // A saved pick from a channel now known to refuse embeds in that country never played there.
        const saved = b.countries[cc]?.[slot] ?? null;
        const was = saved && (EMBED_BLOCKED[channelOf.get(saved.replace(/~$/, ''))] ?? []).includes(cc) ? null : saved;
        const now = m.countries[cc]?.[slot] ?? null;
        if (saved === now) continue;
        const vw = verdictOf(key, was);
        const vn = verdictOf(key, now);
        const good = (v, p) => (p ? (v ? (v.ok ? 2 : 0) : 1) : 0); // labelled ok 2, unlabelled 1, wrong or nothing 0
        const d = good(vn, now) - good(vw, was);
        const line = `${key} ${m.name} ${cc} ${slot}: ${saved ?? '—'}${saved && !was ? ' (refuses embeds there)' : ''} → ${now ?? '—'}${now ? `  ${titleOf.get(now.replace(/~$/, ''))?.title ?? ''}` : ''}`;
        // Worse = the new pick is labelled wrong, or a labelled-good pick gave way to nothing or to a
        // fallback of the other cut. A new pick nobody has labelled yet is only "changed".
        const lost = vw?.ok && (!now || vn?.ok === false);
        // Swapped = one labelled-good cut for another (a different source's).
        (lost && !now && untestedHere(was, cc) ? changes.awaitingEmbedTest : vn?.ok === false || lost ? changes.worse : d > 0 && vn ? changes.better : vw?.ok && vn?.ok ? changes.swapped : changes.unjudged).push(line);
      }
    }
  }
  console.log(`\nAgainst "${args.against}": ${changes.better.length} better, ${changes.worse.length} worse, ${changes.swapped.length} swapped for another good cut, ${changes.unjudged.length} not yet labelled, ${changes.awaitingEmbedTest.length} waiting on an embed test`);
  for (const [k, l] of Object.entries(changes)) if (l.length) { console.log(`  ${k}:`); for (const x of l.slice(0, 40)) console.log(`    ${x}`); if (l.length > 40) console.log(`    … ${l.length - 40} more`); }
  if (args.gate && changes.worse.length) { console.log('\n✖ Gate: picks got worse.'); process.exit(1); }
}
