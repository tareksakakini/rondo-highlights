// The source registry's selection (scripts/sources.mjs), shared by ingest and the eval: for a
// competition and a visitor country, every listed source's videos matched to fixtures and ranked
// the way that country should prefer them.
//
// Production uses it for the countries in REGISTRY_COUNTRIES (scripts/config.mjs): each match then
// carries `sel`, that country's ranked videos, and the site plays from it instead of the default
// list. Every other country gets `sel['*']` (ELSEWHERE): the ranking from every country's sources
// (slotsFor's inherited lists, English commentary first), then whatever else the default matcher
// found, with the channels that refuse embeds nearly everywhere tested last (see elsewhereList).

import { MATCH_WINDOW_HOURS, EMBED_BLOCKED, REGISTRY_COUNTRIES } from '../config.mjs';
import { slotsFor, SHARED_ALIASES } from '../sources.mjs';
import { withEmbedBlocks, matchVideosToFixtures, isFirstTeam, detectComps, normalize, EXTENDED_MIN_SEC, hasInterviews } from './match.mjs';

/** Does this title fit the source's format for its cut? A short-cut format never takes an "extended" title. */
export const fitsSource = (s, title) => {
  // Non-breaking and other odd spaces read as plain ones ("| Highlights" on Sweden's channel).
  const t = title.replace(/[\s\p{Extended_Pictographic}️‍]+$/u, '').replace(/\s/g, ' ');
  // Titles in styled letters ("𝐥𝐞 𝐫𝐞́𝐬𝐮𝐦𝐞́") are tried NFKC-folded too (not only: that folds "ª" to "a").
  return (s.format.test(t) || s.format.test(t.normalize('NFKC'))) && (s.cut === 'extended' || !/\bextended\b/i.test(t));
};

const sameTeam = (a, b) => normalize(a).trim() === normalize(b ?? '').trim();
const mergeAliases = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = [...new Set([...(out[k] ?? []), ...v])];
  return out;
};
const withAliases = (f, aliases) => {
  const add = (t) => (aliases[t.name] ? { ...t, extraAliases: [...(t.extraAliases ?? []), ...aliases[t.name]] } : t);
  return { ...f, homeTeam: add(f.homeTeam), awayTeam: add(f.awayTeam) };
};

/**
 * Videos of one source, matched to fixtures: Map fixtureId -> highlights. Only titles that fit
 * the source's format, name no other competition and aren't a women's, youth or reserve game.
 * A club's source keeps only that club's matches. `uploads` are that channel's videos with
 * details (durationSec, allow/block, channelId).
 */
// `hintText(title)`: the part of a title that names competitions (a source whose storyline segment mentions other
// competitions, "… EN PUESTOS DE CHAMPIONS LEAGUE | AC Milan 5-1 Frosinone | RESUMEN").
export function matchSource(code, s, fixtures, uploads, channelTitle = s.handle) {
  const vids = uploads
    .filter((u) => !u.live && !u.vertical && fitsSource(s, u.title) && isFirstTeam(u.title) && !(u.durationSec < (s.minSec ?? 0)) && (!s.when || s.when(u)))
    .filter((u) => { const hints = detectComps(s.hintText ? s.hintText(u.title) : u.title); return !hints.size || hints.has(code); })
    .map((u) => withEmbedBlocks({ ...u, channel: u.channel ?? channelTitle, priority: 0 }, u.channelId));
  if (!vids.length) return new Map();
  const shared = SHARED_ALIASES[code];
  const aliases = shared || s.aliases ? mergeAliases(shared, s.aliases) : null;
  const fx = aliases ? fixtures.map((f) => withAliases(f, aliases)) : fixtures;
  // `selfNamed`: a club's own channel whose titles may name only the opponent ("4–0 at Lech Poznan |
  // Highlights"): its own name is put in front of each title for matching, and the title kept as posted.
  const posted = new Map(vids.map((v) => [v.videoId, v.title]));
  const input = s.selfNamed && s.team ? vids.map((v) => ({ ...v, title: `${s.team} ${v.title}` })) : vids;
  const found = matchVideosToFixtures(fx, input, { windowHours: MATCH_WINDOW_HOURS, trusted: true });
  if (s.selfNamed) for (const hs of found.values()) for (const h of hs) h.title = posted.get(h.videoId) ?? h.title;
  if (s.team) {
    const byId = new Map(fixtures.map((f) => [f.id, f]));
    for (const [id] of found) {
      const f = byId.get(id);
      if (!sameTeam(s.team, f.homeTeam.name) && !sameTeam(s.team, f.awayTeam.name)) found.delete(id);
    }
  }
  return found;
}

/**
 * Ranked videos per match for one competition and country: Map fixtureId -> highlights, extended
 * sources by rank, then short sources by rank (each tagged `kind`, `src`, `rank`). Club sources
 * with the same commentary share one rank, the home club's cut first. null when the country has
 * no sources for the competition.
 *
 * `uploadsBy` is Map handle -> that channel's uploads; `matchesOf(s)` may cache matchSource
 * across countries (a source's matches are the same everywhere).
 */
export function rankedPools(code, cc, fixtures, uploadsBy, { channelTitles = {}, matchesOf } = {}) {
  const slots = slotsFor(code, cc);
  if (!slots) return null;
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const matched = matchesOf ?? ((s) => matchSource(code, s, fixtures, uploadsBy.get(s.handle) ?? [], channelTitles[s.handle]?.title ?? s.handle));
  const pools = new Map();
  for (const cut of ['extended', 'short']) {
    const list = slots[cut] ?? [];
    // Club sources with the same commentary (on or off, and language) share one rank, the home
    // club's cut first; a group with commentary ranks above one without.
    const group = (s) => `${!!s.commentary}|${s.lang ?? ''}`;
    const clubRank = (s) => list.findIndex((x) => x.team && group(x) === group(s));
    for (const [rank, s] of list.entries()) {
      if (s.autoCondense) continue;
      for (const [id, hs] of matched(s)) {
        const f = byId.get(id);
        if (!f) continue;
        const r = s.team ? clubRank(s) + (sameTeam(s.team, f.homeTeam.name) ? 0 : 0.5) : rank;
        if (!pools.has(id)) pools.set(id, []);
        // A club that titles its 10-minute cut like its short one ("Highlights: ..."): by length.
        for (const h of hs) pools.get(id).push({ ...h, kind: cut === 'short' && h.durationSec >= EXTENDED_MIN_SEC ? 'extended' : cut, src: s, rank: r });
      }
    }
  }
  for (const [id, hs] of pools) {
    const seen = new Set();
    pools.set(id, hs
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'extended' ? -1 : 1) || hasInterviews(a.title) - hasInterviews(b.title) || a.rank - b.rank || a.publishedAt.localeCompare(b.publishedAt))
      .filter((h) => !seen.has(h.videoId) && seen.add(h.videoId)));
  }
  return pools;
}

/** Every channel handle a competition's sources read for these countries. */
export function registryHandles(code, countries) {
  const out = new Set();
  for (const cc of countries) {
    const slots = slotsFor(code, cc);
    if (!slots) continue;
    for (const s of [...(slots.extended ?? []), ...(slots.short ?? [])]) if (s.handle) out.add(s.handle);
  }
  return out;
}

/** The `sel` key for every country without a list of its own. */
export const ELSEWHERE = '*';

/**
 * Channels (ids) that refuse embeds in at least half the countries tested (EMBED_BLOCKED over
 * REGISTRY_COUNTRIES): in a country nobody tested they most likely refuse too, so they go last.
 */
export function widelyRefused(table = EMBED_BLOCKED, tested = REGISTRY_COUNTRIES) {
  const out = new Set();
  for (const [id, ccs] of Object.entries(table)) if (ccs.filter((c) => tested.includes(c)).length * 2 >= tested.length) out.add(id);
  return out;
}

/**
 * The list for countries without their own: the registry's pool for ELSEWHERE, then the default
 * matcher's videos it doesn't have (so no country loses a cut it had), each as [videoId, 's'|'e'];
 * videos of widely refused channels after all the others, order kept otherwise.
 */
export function elsewhereList(pool, defaults, refused = widelyRefused()) {
  const seen = new Set();
  const all = [];
  for (const h of [...pool, ...defaults]) {
    if (seen.has(h.videoId)) continue;
    seen.add(h.videoId);
    all.push(h);
  }
  const late = (h) => (refused.has(h.channelId) ? 1 : 0);
  return all.map((h, i) => [h, i]).sort((a, b) => late(a[0]) - late(b[0]) || a[1] - b[1])
    .map(([h]) => [h.videoId, h.kind === 'short' ? 's' : 'e']);
}
