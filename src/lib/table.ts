import type { Competition, Match, Team } from '../types';
import { fetchRound } from './data';

// League tables for the cards before and after a match (experimental, "Table cards" in
// Settings). Worked out from the results already in the round files, so they need no
// other source: before a match, the table at its kick-off (every result from before it, the
// same round's earlier games included; games kicking off at the same time are left out);
// after it, that table with this one result added. Ties are split by goal difference, then goals scored, as in the Premier
// League; leagues that use head-to-head first can differ on a tie.

export interface Row {
  key: string;
  team: Team;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

/** The competitions with a league table: the five leagues and the European cups' league phase. */
const TABLES = new Set(['PL', 'PD', 'SA', 'BL1', 'FL1', 'CL', 'EL']);

/** Rounds that count towards a table: every round of a league, the league phase of a cup. */
const tableRound = (comp: Competition, key: string) => comp.group === 'league' || (comp.group === 'europe' && /^md-\d+$/.test(key));

export const hasTable = (comp: Competition | undefined, roundKey?: string) =>
  !!comp && TABLES.has(comp.code) && (roundKey == null || tableRound(comp, roundKey));

const teamKey = (t: Team) => t.key ?? t.name;
const finished = (m: Match) => (m.status === 'FINISHED' || m.status === 'AWARDED') && m.score.home != null && m.score.away != null;

function blank(team: Team): Row {
  return { key: teamKey(team), team, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
}

function add(row: Row, gf: number, ga: number) {
  row.p++;
  row.gf += gf;
  row.ga += ga;
  if (gf > ga) { row.w++; row.pts += 3; } else if (gf === ga) { row.d++; row.pts += 1; } else row.l++;
}

const byRank = (a: Row, b: Row) =>
  b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.team.short.localeCompare(b.team.short);

/** Every team in `teams`, ranked on the finished matches among `played` (in kick-off order). */
export function rank(teams: Team[], played: Match[]): Row[] {
  const rows = new Map<string, Row>();
  for (const t of teams) if (!rows.has(teamKey(t))) rows.set(teamKey(t), blank(t));
  for (const m of [...played].sort((a, b) => a.utcDate.localeCompare(b.utcDate))) {
    if (!finished(m)) continue;
    const h = rows.get(teamKey(m.home)) ?? blank(m.home);
    const a = rows.get(teamKey(m.away)) ?? blank(m.away);
    rows.set(h.key, h);
    rows.set(a.key, a);
    add(h, m.score.home!, m.score.away!);
    add(a, m.score.away!, m.score.home!);
  }
  return [...rows.values()].sort(byRank);
}

export interface MatchTables {
  code: string;
  roundLabel: string;
  /** The table at the match's kick-off; null when nobody has played yet. */
  before: Row[] | null;
  /** `before` with this match's result added; null until it has a result. */
  after: Row[] | null;
  home: string;
  away: string;
  /** The result, from the latest round file (the match queued may be from before full time). */
  score: Match['score'];
}

/** Each competition's round files, as loaded so far (they're cached for good, see data.ts). */
async function loadRounds(comp: Competition, upTo: number) {
  const keys = comp.rounds
    .filter((r) => tableRound(comp, r.key) && Date.parse(r.firstDate) <= upTo)
    .map((r) => r.key);
  const files = await Promise.all(keys.map((k) => fetchRound(comp.code, k).catch(() => null)));
  return files.flatMap((f, i) => (f ? [{ key: keys[i], matches: f.matches }] : []));
}

/** The tables before and after `match`, or null when its competition and round have no table. */
export async function matchTables(comp: Competition, match: Match, roundLabel: string): Promise<MatchTables | null> {
  if (!hasTable(comp)) return null;
  const kickoff = Date.parse(match.utcDate);
  // Rounds that started up to a day after this match: enough to find its own round, even when
  // it was brought forward.
  const rounds = await loadRounds(comp, kickoff + 864e5);
  const own = rounds.find((r) => r.matches.some((m) => m.id === match.id))
    ?? rounds.find((r) => comp.rounds.find((x) => x.key === r.key)?.label === roundLabel);
  if (!own || !tableRound(comp, own.key)) return null;
  const teams = rounds.flatMap((r) => r.matches.flatMap((m) => [m.home, m.away]));
  // Every result from before this kick-off, whatever its round (a postponed match counts once it's played).
  const earlier = rounds.flatMap((r) => r.matches).filter((m) => m.id !== match.id && Date.parse(m.utcDate) < kickoff);
  const before = rank(teams, earlier);
  const anyPlayed = before.some((r) => r.p > 0);
  const self = own.matches.find((m) => m.id === match.id) ?? match;
  return {
    code: comp.code,
    roundLabel,
    before: anyPlayed ? before : null,
    after: finished(self) ? rank(teams, [...earlier, self]) : null,
    home: teamKey(match.home),
    away: teamKey(match.away),
    score: self.score,
  };
}

/**
 * Which rows to show: those around `positions` (0-based), one either side, as one block when
 * they're close and as separate blocks when they're far apart. At most `max` rows.
 */
export function windowRows(size: number, positions: number[], max = 7): number[] {
  const want = [...new Set(positions)].sort((a, b) => a - b);
  const lo = Math.max(0, want[0] - 1);
  const hi = Math.min(size - 1, want[want.length - 1] + 1);
  if (hi - lo + 1 <= max) return range(lo, hi);
  const out = new Set<number>();
  for (const p of want) for (let i = Math.max(0, p - 1); i <= Math.min(size - 1, p + 1); i++) out.add(i);
  const rows = [...out].sort((a, b) => a - b);
  // Too many blocks still: just the positions themselves, with one neighbour where there's room.
  return rows.length <= max ? rows : want;
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
};
