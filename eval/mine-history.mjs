#!/usr/bin/env node
// Known-bad videos from the data branch's history: every highlight that was ever live, run
// through today's rules. One that today's rules reject was let in once and caught later (most
// by a person watching), so it's a labelled negative for free.
//
//   npm run eval:mine                 # report what today's rules reject, by reason
//   npm run eval:mine -- --list       # ...with every title
//   npm run eval:mine -- --write      # append them to eval/labels.jsonl (by: "history")
//
// Read-only: reads origin/data's history, writes nothing there.

import { execFileSync, spawn } from 'node:child_process';
import { ROOT, dataBranchFile } from './lib/corpus.mjs';
import { readLabels, appendLabels } from './lib/labels.mjs';
import { COMPETITIONS } from '../scripts/config.mjs';
import {
  isFirstTeam, looksLikeMatchHighlight, highlightLength, unlabelledBroadcast, normalize, mentions, teamAliases,
  highlightTitleFor, scoreContradicts, titleCandidate,
} from '../scripts/lib/match.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const CODES = COMPETITIONS.map((c) => c.code).join('|');
const ROUND_RE = new RegExp(`^(${CODES})/[^/]+\\.json$`);

/** Every version of every round file ever on the data branch: [{ path, sha }]. */
function roundBlobs() {
  const out = execFileSync('git', ['rev-list', '--objects', 'origin/data'], { cwd: ROOT, maxBuffer: 1 << 28 }).toString();
  return out.split('\n').map((l) => l.split(' ')).filter(([sha, p]) => sha && p && ROUND_RE.test(p)).map(([sha, p]) => ({ sha, path: p }));
}

/** Contents of many blobs through one `git cat-file --batch`. */
function readBlobs(shas) {
  return new Promise((resolve, reject) => {
    const proc = spawn('git', ['cat-file', '--batch'], { cwd: ROOT });
    const chunks = [];
    proc.stdout.on('data', (d) => chunks.push(d));
    proc.on('error', reject);
    proc.on('close', () => {
      const buf = Buffer.concat(chunks);
      const out = new Map();
      let i = 0;
      while (i < buf.length) {
        const nl = buf.indexOf(10, i);
        const [sha, , size] = buf.subarray(i, nl).toString().split(' ');
        const n = Number(size);
        out.set(sha, buf.subarray(nl + 1, nl + 1 + n).toString('utf8'));
        i = nl + 1 + n + 1;
      }
      resolve(out);
    });
    proc.stdin.end(shas.join('\n') + '\n');
  });
}

const team = (t) => ({ name: t.name, shortName: t.short, tla: t.tla, key: t.key });
const fixtureOf = (m) => ({
  id: m.id, utcDate: m.utcDate, status: m.status, homeTeam: team(m.home), awayTeam: team(m.away),
  score: { fullTime: { home: m.score?.home, away: m.score?.away } },
});

/** A more telling reason than "the title filter said no", from the title's wording. */
function refine(why, title) {
  if (why !== 'title-filter' && why !== 'full-match' && why !== 'not-highlights-title') return why;
  if (/conferen|konferencija|rueda de prensa|pressekonferenz|coletiva/i.test(title)) return 'press-conference';
  if (/analy[sz]e|extra time show|\blackluster\b|update \|/i.test(title)) return 'studio';
  if (/\bcam\b|angles?\b|uncut|unseen|inside|behind|kulisy|vlog|matchday pass|matchday live|cinematic/i.test(title)) return 'behind-the-scenes';
  if (/goalscorer|r[ée]actions|p[óo]s-jogo|^\W*["“'‘]|\| [A-ZČĆŠŽĐ][\p{L}-]+ [A-ZČĆŠŽĐ][\p{L}-]+ \(/u.test(title)) return 'interview';
  if (/first \d+ minutes/i.test(title)) return 'partial-match';
  if (why === 'not-highlights-title' && /\b\d+-\d+\b.*\|.*nbc sports/i.test(title)) return 'goal-clip';
  return why === 'full-match' ? 'full-match' : why === 'not-highlights-title' ? 'interview' : 'other';
}

const WOMEN_RE =/women|ladies|femen|femmin|frauen|damen|femin|\bwsl\b|nwsl|liga f\b|weuro|arkema|premiere ligue/i;
const RESERVES_RE = /reserve|b team|\bii\b|castilla|filial|\bjong\b/i;

/** Why today's rules turn this stored highlight away, or null if they keep it. */
function rejection(h, m, comp, handleById) {
  const f = fixtureOf(m);
  if (!isFirstTeam(h.title)) return WOMEN_RE.test(h.title) ? 'women' : RESERVES_RE.test(h.title) ? 'reserves' : 'youth';
  if (!highlightLength(h.durationSec)) return h.durationSec < 60 ? 'short-form' : 'full-match';
  if (!looksLikeMatchHighlight(h.title, { fixtures: true, channelId: h.channelId })) return 'title-filter';
  if (unlabelledBroadcast(h)) return 'studio';
  const t = normalize(h.title);
  const home = mentions(t, teamAliases(f.homeTeam));
  const away = mentions(t, teamAliases(f.awayTeam));
  if (home && away && home !== away) {
    if (!highlightTitleFor(h.title, t, home, away, h.channelId)) return 'not-highlights-title';
    if (scoreContradicts(t, home, away, f)) return 'other-match';
  }
  const handle = handleById.get(h.channelId);
  const ch = comp.channels.find((c) => c.handle === handle);
  if (!ch) return 'channel-dropped';
  if (!titleCandidate(comp, ch, h.channelId, h.title)) return 'other-competition';
  return null;
}

async function main() {
  const blobs = roundBlobs();
  console.log(`${blobs.length} versions of round files on the data branch`);
  const contents = await readBlobs(blobs.map((b) => b.sha));
  const seen = new Map(); // `${key}|${videoId}` -> { key, comp, m, h }
  for (const b of blobs) {
    let file;
    try { file = JSON.parse(contents.get(b.sha)); } catch { continue; }
    const code = b.path.split('/')[0];
    for (const m of file.matches ?? []) {
      for (const h of m.highlights ?? []) {
        const key = `${code}:${m.id}`;
        // Keep the newest view of the match (latest score and status).
        const prev = seen.get(`${key}|${h.videoId}`);
        if (!prev || (m.status === 'FINISHED' && prev.m.status !== 'FINISHED')) seen.set(`${key}|${h.videoId}`, { key, code, m, h });
      }
    }
  }
  const store = JSON.parse(dataBranchFile('cache/channels.json') ?? '{}');
  const handleById = new Map(Object.entries(store).map(([handle, c]) => [c.id, handle]));
  const live = new Set();
  const now = execFileSync('git', ['ls-tree', '-r', 'origin/data'], { cwd: ROOT }).toString().split('\n')
    .map((l) => l.split(/\s+/)).filter((p) => p[3] && ROUND_RE.test(p[3])).map((p) => p[2]);
  for (const sha of now) {
    try { for (const m of JSON.parse(contents.get(sha)).matches) for (const h of m.highlights) live.add(h.videoId); } catch { /* */ }
  }

  const byReason = new Map();
  for (const x of seen.values()) {
    const comp = COMPETITIONS.find((c) => c.code === x.code);
    const why = rejection(x.h, x.m, comp, handleById);
    if (!why) continue;
    if (!byReason.has(why)) byReason.set(why, []);
    byReason.get(why).push({ ...x, why, live: live.has(x.h.videoId) });
  }
  const total = [...seen.values()].length;
  console.log(`${total} (match, video) pairs were ever live; today's rules turn away:`);
  for (const [why, list] of [...byReason].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${why.padEnd(22)} ${String(list.length).padStart(5)}${list.some((x) => x.live) ? `  (${list.filter((x) => x.live).length} still live)` : ''}`);
    if (args.list) for (const x of list) console.log(`      ${x.key.padEnd(12)} ${x.h.videoId}  ${x.h.channel?.slice(0, 22).padEnd(22)}  ${x.h.title}`);
  }

  if (args.write) {
    // channel-dropped: the channel left the list, which says nothing about the video itself.
    // other-match: a scoreline that disagrees with the fixture's can also be a feed's mistake,
    // so those wait for a look (--reasons=other-match to take them anyway).
    const keep = String(args.reasons ?? [...byReason.keys()].filter((w) => w !== 'channel-dropped' && w !== 'other-match').join(',')).split(',');
    const known = new Set(readLabels().map((l) => `${l.v}|${l.m ?? ''}`));
    const rows = [];
    for (const why of keep) {
      for (const x of byReason.get(why) ?? []) {
        const reason = refine(why, x.h.title);
        // A goal clip or another competition's video is wrong for this match only; the rest
        // (interviews, women's games...) aren't highlights of any match.
        const general = !['goal-clip', 'other-match', 'other-competition'].includes(reason);
        const row = { v: x.h.videoId, ...(general ? {} : { m: x.key }), ok: false, why: reason, by: 'history', note: x.h.title.slice(0, 90) };
        const k = `${row.v}|${row.m ?? ''}`;
        if (known.has(k)) continue;
        known.add(k);
        rows.push(row);
      }
    }
    appendLabels(rows);
    console.log(`\nAppended ${rows.length} labels to eval/labels.jsonl`);
  }
}

main().catch((e) => { console.error(`✖ ${e.message}`); process.exit(1); });
