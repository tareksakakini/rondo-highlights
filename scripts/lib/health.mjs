// Site health: how many of each competition's last 10 finished matches have a highlight
// that plays, per country and per cut. A match counts only once a day has passed since it
// ended (GRACE_H after kick-off), so highlights still on their way don't read as missing.
// The stats page's Health tab draws it over time from health.json on the data branch
// (scripts/health.mjs adds a point after each refresh that changed it).
//
// health.json:
//   {
//     v: 1,
//     countries: ['AD', 'AE', …],            // the order of the per-country digits below
//     points: [{
//       t: '2026-12-05T20:54:03Z',           // when the refresh that changed it ran
//       sel: '3f9a1c2',                       // version of the selection code (a hash of its files)
//       c: { PL: { n: 10, g: 'b41e0a', s: '…', e: '…', a: '…' }, … },
//     }],
//   }
// Each point lists only the competitions that changed since the point before; the others
// carry over. n = matches counted (10, fewer early in a competition), g = a hash of which
// matches those are, and s / e / a = one character per country: how many of the n have a
// short cut, an extended cut, any cut that plays there (base 36, so 10 is "a").
//
// Per country, the videos counted are the ones the site offers there (videosFor: the source
// registry's ranking for REGISTRY_COUNTRIES, its '*' ranking elsewhere, the default list where a
// match has neither).
// A cut counts in a country when YouTube lets it play there (allow/block lists, which
// already include channels known to refuse embeds there: config EMBED_BLOCKED). "Short"
// counts what the site's Short button plays by default: a short cut, or else the key
// moments of an extended cut (auto-condense, condensed.json).

import crypto from 'node:crypto';
import { isExcludedMatch } from './excluded.mjs';
import tzCountry from '../../src/lib/tz-country.json' with { type: 'json' };

export const LAST_N = 10;

/**
 * Hours after kick-off before a match counts: about 2 h of play, then a day's grace for
 * its highlights (most are up within an hour; some local broadcasters take a day or more).
 */
export const GRACE_H = 26;

/** Every country the site can place a visitor in, A–Z. */
export const COUNTRIES = [...new Set(Object.values(tzCountry))].sort();

/** The files whose changes count as a change of the selection algorithm. */
export const SELECTION_FILES = [
  'scripts/config.mjs',
  'scripts/ingest.mjs',
  'scripts/lib/match.mjs',
  'scripts/lib/videos.mjs',
  'scripts/lib/condense.mjs',
  'scripts/lib/registry.mjs',
  'scripts/sources.mjs',
];

/** A short hash of the selection files' contents (missing files are skipped). */
export function selectionVersion(contents) {
  const h = crypto.createHash('sha1');
  for (const c of contents) if (c != null) h.update(c).update('\0');
  return h.digest('hex').slice(0, 7);
}

const playsIn = (h, cc) => (h.allow ? h.allow.includes(cc) : h.block ? !h.block.includes(cc) : true);

/**
 * What the site offers a visitor in `cc` (src/lib/format.ts videosFor): the source registry's
 * ranking where the match has one for that country (`sel`), otherwise the default list, which
 * leaves out the registry's own `alt` videos.
 */
export function videosFor(m, cc) {
  const ranked = m.sel?.[cc] ?? m.sel?.['*']; // '*': every country without its own (registry ELSEWHERE)
  if (!ranked) return (m.highlights ?? []).filter((h) => !h.alt);
  const byId = new Map((m.highlights ?? []).map((h) => [h.videoId, h]));
  return ranked.map(([id, k]) => byId.get(id) && { ...byId.get(id), kind: k === 's' ? 'short' : 'extended' }).filter(Boolean);
}

/**
 * A competition's last `n` finished matches whose grace period is over at `now` (ms),
 * newest first (excluded teams left out, as on the site).
 */
export function lastFinished(matches, now = Date.now(), n = LAST_N) {
  const cutoff = now - GRACE_H * 3600e3;
  return matches
    .filter((m) => m.status === 'FINISHED' && Date.parse(m.utcDate) <= cutoff && !isExcludedMatch(m))
    .sort((a, b) => String(b.utcDate).localeCompare(String(a.utcDate)) || String(b.id).localeCompare(String(a.id)))
    .slice(0, n);
}

/** One competition's entry: { n, g, s, e, a } for these matches. */
export function competitionHealth(matches, condensed = {}, countries = COUNTRIES) {
  const g = crypto.createHash('sha1').update(matches.map((m) => String(m.id)).sort().join(',')).digest('hex').slice(0, 6);
  let s = '', e = '', a = '';
  for (const cc of countries) {
    let ns = 0, ne = 0, na = 0;
    for (const m of matches) {
      const here = videosFor(m, cc).filter((h) => playsIn(h, cc));
      const ext = here.filter((h) => h.kind === 'extended');
      const short = here.some((h) => h.kind === 'short') || ext.some((h) => condensed?.[h.videoId]);
      ns += short ? 1 : 0;
      ne += ext.length ? 1 : 0;
      na += here.length ? 1 : 0;
    }
    s += ns.toString(36); e += ne.toString(36); a += na.toString(36);
  }
  return { n: matches.length, g, s, e, a };
}

const same = (x, y) => !!x && !!y && x.n === y.n && x.g === y.g && x.s === y.s && x.e === y.e && x.a === y.a;

/** Every competition's entry as of the last point. */
export function currentState(file) {
  const state = {};
  for (const p of file?.points ?? []) Object.assign(state, p.c);
  return state;
}

/**
 * health.json with a point for `now` added, when any competition's entry changed (or the
 * file is new). Competitions that are gone keep their last entry. Returns the same object
 * when nothing changed.
 */
export function addPoint(file, now, { t, sel }) {
  const fresh = !file || file.v !== 1 || file.countries?.join() !== COUNTRIES.join();
  const base = fresh ? { v: 1, countries: COUNTRIES, points: [] } : file;
  const before = currentState(base);
  const c = {};
  for (const [code, entry] of Object.entries(now)) if (!same(before[code], entry)) c[code] = entry;
  if (!Object.keys(c).length) return base === file ? file : base;
  return { ...base, points: [...base.points, { t, sel, c }] };
}

/** health.json as written: one point per line, so the data branch's diffs stay readable. */
export const serialize = (file) =>
  `{"v":${file.v},"countries":${JSON.stringify(file.countries)},"points":[\n${file.points.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`;
