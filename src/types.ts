export type Kind = 'short' | 'extended';

export interface Highlight {
  videoId: string;
  title: string;
  channel: string;
  channelId?: string;
  durationSec: number;
  publishedAt: string;
  kind: Kind;
  priority?: number;
  /** Only playable in these countries (ISO codes). */
  allow?: string[];
  /** Playable everywhere except these countries. */
  block?: string[];
  /** Only the source registry plays this video (in the countries of the match's `sel`, '*' for all the others), not the default list. */
  alt?: 1;
}

export interface Team {
  /** The same club's name in the football-data competitions, when this one comes from Highlightly under another name. */
  key?: string;
  name: string;
  short: string;
  tla: string;
  crest: string | null;
}

export interface Match {
  id: number | string;
  utcDate: string;
  status: string;
  home: Team;
  away: Team;
  score: { home: number | null; away: number | null };
  highlights: Highlight[];
  /**
   * The source registry's ranking for countries checked by hand: country -> [videoId, 's' short | 'e' extended],
   * best first; '*' is the ranking for every other country. Visitors play from it instead of the default list
   * (`highlights` without `alt` ones), which stays for matches without a `sel`.
   */
  sel?: Record<string, [string, 's' | 'e'][]>;
}

export interface RoundMeta {
  key: string;
  label: string;
  firstDate: string;
  matches: number;
  withHighlights: number;
}

export interface Competition {
  code: string;
  name: string;
  short?: string;
  group?: 'league' | 'europe' | 'national';
  country: string;
  color: string;
  season: number;
  seasonLabel: string;
  currentRound: string | null;
  rounds: RoundMeta[];
  source: 'live' | 'sample';
}

export interface DataIndex {
  generatedAt: string;
  source: 'live' | 'sample' | 'mixed';
  /** Data-branch commit holding the round files and crests (set by the refresh workflow). */
  rev?: string;
  /** Data-branch commit to read crests at: the last one that added a crest (they never change). */
  crestsRev?: string;
  /** When this index was published; only ever goes up (scripts/stamp-rev.mjs). Missing on indexes from before 2026-10-15. */
  publishedAt?: string;
  competitions: Competition[];
}

export interface RoundFile {
  competition: string;
  season: number;
  round: { key: string; label: string };
  matches: Match[];
}

/** One entry in the play order: a match (not a video) — the video is picked at play time. */
export interface PlayItem {
  uid: string;
  match: Match;
  comp: { code: string; name: string; color: string };
  roundLabel: string;
  /** Pinned length for this item; otherwise the global preference applies. */
  kind?: Kind;
  /** Queued by "Play" as the rest of a round (not added by hand): the next "Play" replaces it. */
  auto?: boolean;
}
