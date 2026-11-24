#!/usr/bin/env node
// Label selected videos a pattern at a time instead of one by one.
//
// Each selected video's title is reduced to a pattern: the match's team names become H and A,
// numbers become # ("HIGHLIGHTS | H #-# A | Premier League"). Videos are grouped by channel and
// pattern; a channel's highlights almost always share one pattern, so a few groups cover
// most of its videos and the odd ones out stand alone, to be read one by one.
//
//   npm run eval:review                        # unlabelled groups, biggest first
//   npm run eval:review -- --comps=PL --all    # labelled groups too
//   npm run eval:review -- --ok=g3f2a,g91bc    # label whole groups as highlights of their match
//   npm run eval:review -- --bad=g77d0:interview,g12aa:goal-clip
//   npm run eval:review -- --by=user ...       # who decided (default claude-title)
//
// Groups are named by a hash of channel + pattern, so names stay put between runs.

import crypto from 'node:crypto';
import { loadCorpus, evalComps } from './lib/corpus.mjs';
import { SELECTORS } from './lib/select.mjs';
import { labelIndex, appendLabels } from './lib/labels.mjs';
import { normalize, mentions, teamAliases, fuzzyMentions } from '../scripts/lib/match.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const COMPS = args.comps ? String(args.comps).toUpperCase().split(',') : null;

// Words that give a title its structure: what kind of video, which competition, which cut.
// Everything else (players, storylines) becomes * in the pattern and is listed per group,
// so an unexpected word ("primavera", "angle", "reaction") still shows.
const KEEP = new Set(`highlights highlight extended resumen resume sintesi maxi melhores momentos samenvatting
  zusammenfassung key moments sazetak sazeci osszefoglalo hojdpunkter skrot resumo ozet ozeti rezumat povzetek
  vs v x premier league la liga laliga serie a bundesliga ligue champions europa nations uefa ucl uel unl epl pl
  enilive ea sports mcdonalds nbc cbs golazo espn fc tnt bein sky zdfsportstudio rtl sport tudn fox
  matchday matchweek spieltag jornada giornata journee j md mw round week`.split(/\s+/));

/**
 * "Saka strikes again | HIGHLIGHTS | Arsenal 3-0 Coventry City | PL" -> pattern
 * "* highlights H # # A pl" and the leftover words ["saka", "strikes", "again"].
 */
export function pattern(title, f) {
  let t = normalize(title);
  for (const [team, mark] of [[f.homeTeam, 'H'], [f.awayTeam, 'A']]) {
    const al = teamAliases(team);
    const hit = mentions(t, al) || fuzzyMentions(t, al);
    if (hit) t = t.split(` ${hit} `).join(` ${mark} `);
  }
  const words = t.trim().split(/\s+/);
  const rest = [];
  const toks = words.map((w) => {
    if (w === 'H' || w === 'A' || KEEP.has(w)) return w;
    if (/^\d+$/.test(w)) return '#';
    rest.push(w);
    return '*';
  });
  // A number only counts as structure next to a team or another number (a score, a matchday).
  const kept = toks.map((w, i) => (w === '#' && ![toks[i - 1], toks[i + 1]].some((n) => n === 'H' || n === 'A' || n === '#' || (n && KEEP.has(n))) ? '*' : w));
  return { p: kept.join(' ').replace(/(\* )+\*/g, '*'), rest };
}

const corpus = loadCorpus();
const selection = SELECTORS[args.selector ?? 'current'](corpus.fixtures, corpus.uploads, { channelTitles: corpus.channels });
const COUNTRY = args.country ? String(args.country).toUpperCase() : null; // a registered country's pool (--selector=registry)
const labels = labelIndex();
const groups = new Map();
for (const comp of evalComps(COMPS)) {
  const byId = new Map((corpus.fixtures.get(comp.code) ?? []).map((f) => [f.id, f]));
  for (const f of corpus.fixtures.get(comp.code) ?? []) {
    if (f.status !== 'FINISHED') continue;
    const id = f.id;
    const hl = selection.poolFor(comp.code, id, COUNTRY);
    for (const h of hl) {
      const key = `${comp.code}:${id}`;
      if (!args.all && labels.verdict(h.videoId, key)) continue;
      const { p, rest } = pattern(h.title, f);
      const g = `g${crypto.createHash('sha1').update(`${h.channelId}|${p}`).digest('hex').slice(0, 5)}`;
      if (!groups.has(g)) groups.set(g, { g, channel: h.channel, p, items: [], words: new Map() });
      const grp = groups.get(g);
      grp.items.push({ key, h, f });
      for (const w of new Set(rest)) grp.words.set(w, (grp.words.get(w) ?? 0) + 1);
    }
  }
}

const ok = String(args.ok ?? '').split(',').filter(Boolean);
const bad = String(args.bad ?? '').split(',').filter(Boolean).map((s) => s.split(':'));
if (ok.length || bad.length) {
  const by = String(args.by ?? 'claude-title');
  const rows = [];
  // A token is a group ("g1a2b3") or a single video id (11 characters).
  const itemsOf = (t) => (groups.has(t) ? groups.get(t).items : [...groups.values()].flatMap((g) => g.items.filter((x) => x.h.videoId === t)));
  for (const g of ok) for (const x of itemsOf(g)) rows.push({ v: x.h.videoId, m: x.key, ok: true, kind: x.h.kind, by });
  for (const [g, why = 'other'] of bad) {
    for (const x of itemsOf(g)) {
      // Goal clips and other-match are wrong for this match; the rest aren't highlights of any.
      const here = why === 'goal-clip' || why === 'other-match';
      rows.push({ v: x.h.videoId, ...(here ? { m: x.key } : {}), ok: false, why, by, note: x.h.title.slice(0, 90) });
    }
  }
  const missing = [...ok, ...bad.map(([g]) => g)].filter((g) => !itemsOf(g).length);
  if (missing.length) console.log(`! no such unlabelled group: ${missing.join(', ')}`);
  appendLabels(rows);
  console.log(`Appended ${rows.length} labels.`);
  process.exit(0);
}

if (args.show) {
  // Every video of these groups, one per line: id, minutes, title, match.
  for (const g of String(args.show).split(',')) {
    for (const x of groups.get(g)?.items ?? []) console.log(`${x.h.videoId}\t${(x.h.durationSec / 60).toFixed(1)}m\t${x.h.title}\t[${x.key}]`);
  }
  process.exit(0);
}

const sorted = [...groups.values()].sort((a, b) => a.channel.localeCompare(b.channel) || b.items.length - a.items.length);
const total = sorted.reduce((a, g) => a + g.items.length, 0);
console.log(`${total} unlabelled selected videos in ${sorted.length} groups\n`);
let ch = null;
for (const g of sorted) {
  if (g.channel !== ch) { ch = g.channel; console.log(`■ ${ch}`); }
  const ex = g.items.slice(0, g.items.length > 3 ? 2 : 3);
  const mins = g.items.map((x) => x.h.durationSec / 60);
  console.log(`  ${g.g} ×${String(g.items.length).padEnd(3)} ${Math.min(...mins).toFixed(1)}–${Math.max(...mins).toFixed(1)}m  «${g.p}»`);
  for (const x of ex) console.log(`        ${x.h.videoId}  ${x.h.title}   [${x.f.homeTeam.shortName ?? x.f.homeTeam.name} v ${x.f.awayTeam.shortName ?? x.f.awayTeam.name}]`);
  if (g.items.length > 3 && g.words.size) {
    const w = [...g.words].sort((a, b) => b[1] - a[1]);
    console.log(`        other words (${w.length}): ${w.slice(0, 60).map(([x, n]) => (n > 1 ? `${x}×${n}` : x)).join(' ')}${w.length > 60 ? ' …' : ''}`);
  }
}
