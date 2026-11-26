// Selectors: (fixtures, uploads) -> for each match and visitor country, the cuts the site can
// play, in the order it should prefer them. Every selector returns
//   { poolFor(code, fixtureId, country) -> highlights[], registered(code, country) -> bool }
// and the eval picks from that pool the way the site does (lib/picks.mjs).
//
//   current   today's ingest (scripts/ingest.mjs collectCandidates + the matcher), replayed:
//             the same pool for every country, ordered short first, then channel priority
//   registry  scripts/sources.mjs where a competition and country have sources; today's
//             matcher everywhere else

import { COMPETITIONS, MATCH_WINDOW_HOURS } from '../../scripts/config.mjs';
import { SOURCES, COUNTRIES, slotsFor } from '../../scripts/sources.mjs';
import { titleCandidate, withEmbedBlocks, matchVideosToFixtures, isFirstTeam, detectComps, normalize, EXTENDED_MIN_SEC } from '../../scripts/lib/match.mjs';
import { isExcludedMatch } from '../../scripts/lib/excluded.mjs';
import { pickCut, availableIn } from './picks.mjs';
import { embedChecks, refusalProne } from './embeds.mjs';

const byHandle = (uploads) => {
  const m = new Map();
  for (const u of uploads) {
    if (!m.has(u.handle)) m.set(u.handle, []);
    m.get(u.handle).push(u);
  }
  return m;
};

/**
 * Today's selection, as stored on the data branch. Differences from a live run, all small:
 * the corpus is read in one go rather than 10 days at a time, and details are as of the
 * snapshot (a video deleted since is simply absent).
 * @returns Map code -> Map fixtureId -> highlights (short first, then priority)
 */
export function matchCurrent(fixturesByComp, uploads, { channelTitles = {} } = {}) {
  const uploadsBy = byHandle(uploads);
  const out = new Map();
  for (const comp of COMPETITIONS) {
    const fixtures = fixturesByComp.get(comp.code);
    if (!fixtures) continue;
    const candidates = [];
    for (const [priority, ch] of comp.channels.entries()) {
      for (const u of uploadsBy.get(ch.handle) ?? []) {
        if (u.live || u.vertical || !titleCandidate(comp, ch, u.channelId, u.title)) continue;
        candidates.push(withEmbedBlocks({ ...u, channel: channelTitles[ch.handle]?.title ?? ch.handle, priority, tier: ch.tier }, u.channelId));
      }
    }
    out.set(comp.code, matchVideosToFixtures(fixtures.filter((f) => !isExcludedMatch(f)), candidates, { windowHours: MATCH_WINDOW_HOURS }));
  }
  return out;
}

export function selectCurrent(fixturesByComp, uploads, opts = {}) {
  const sel = matchCurrent(fixturesByComp, uploads, opts);
  return { poolFor: (code, id) => sel.get(code)?.get(id) ?? [], pick: (code, id, cc, want, condensed) => pickCut(sel.get(code)?.get(id) ?? [], want, condensed, cc), registered: () => false, current: sel };
}

/** Does this title fit the source's format for its cut? A short-cut format never takes an "extended" title. */
export const fitsSource = (s, title) => {
  // Non-breaking and other odd spaces read as plain ones ("|\u00A0Highlights" on Sweden's channel).
  const t = title.replace(/[\s\p{Extended_Pictographic}\uFE0F\u200D]+$/u, '').replace(/\s/g, ' ');
  // Titles in styled letters ("𝐥𝐞 𝐫𝐞́𝐬𝐮𝐦𝐞́") are tried NFKC-folded too (not only: that folds "ª" to "a").
  return (s.format.test(t) || s.format.test(t.normalize('NFKC'))) && (s.cut === 'extended' || !/\bextended\b/i.test(t));
};

const sameTeam = (a, b) => normalize(a).trim() === normalize(b ?? '').trim();
const withAliases = (f, aliases) => {
  const add = (t) => (aliases[t.name] ? { ...t, extraAliases: [...(t.extraAliases ?? []), ...aliases[t.name]] } : t);
  return { ...f, homeTeam: add(f.homeTeam), awayTeam: add(f.awayTeam) };
};

/**
 * Videos of one source, matched to fixtures: Map fixtureId -> highlights. Only titles that fit
 * the source's format, name no other competition and aren't a women's, youth or reserve game.
 * A club's source keeps only that club's matches.
 */
export function matchSource(code, s, fixtures, uploads, channelTitles = {}) {
  const vids = uploads
    .filter((u) => !u.live && !u.vertical && fitsSource(s, u.title) && isFirstTeam(u.title) && !(u.durationSec < (s.minSec ?? 0)) && (!s.when || s.when(u)))
    .filter((u) => { const hints = detectComps(u.title); return !hints.size || hints.has(code); })
    .map((u) => withEmbedBlocks({ ...u, channel: channelTitles[s.handle]?.title ?? s.handle, priority: 0 }, u.channelId));
  if (!vids.length) return new Map();
  const fx = s.aliases ? fixtures.map((f) => withAliases(f, s.aliases)) : fixtures;
  const found = matchVideosToFixtures(fx, vids, { windowHours: MATCH_WINDOW_HOURS, trusted: true });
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
 * Sources first: for each registered competition and country, every listed source's videos,
 * each match's pool ordered extended sources by rank then short sources by rank. Club sources
 * share one rank, the home club's cut before the away club's.
 */
export function selectRegistry(fixturesByComp, uploads, opts = {}) {
  const current = matchCurrent(fixturesByComp, uploads, opts);
  // A channel that can refuse embeds (a league's own, or one refused somewhere) counts as refusing in a
  // country until it was test-played there (eval/embed-checks.jsonl). Off with { assumeRefusals: false }.
  const checks = embedChecks();
  const prone = refusalProne(checks);
  const handleOf = new Map(uploads.map((u) => [u.videoId, u.handle]));
  const untestedHere = (h, cc) => { const x = handleOf.get(h.videoId); return opts.assumeRefusals !== false && prone.has(x) && !checks.get(`${cc} ${x}`)?.plays; };
  const uploadsBy = byHandle(uploads);
  const reg = new Map(); // code -> country -> fixtureId -> highlights
  for (const [code, countries] of Object.entries(SOURCES)) {
    const fixtures = (fixturesByComp.get(code) ?? []).filter((f) => !isExcludedMatch(f));
    const byId = new Map(fixtures.map((f) => [f.id, f]));
    const perCountry = new Map();
    const ccs = [...new Set([...Object.keys(countries), ...(opts.countries ?? COUNTRIES)])];
    const matched = new Map(); // a source's matches are the same in every country
    const matchesOf = (s) => {
      if (!matched.has(s)) matched.set(s, matchSource(code, s, fixtures, uploadsBy.get(s.handle) ?? [], opts.channelTitles));
      return matched.get(s);
    };
    for (const cc of ccs) {
      const slots = slotsFor(code, cc);
      if (!slots) continue;
      const pools = new Map();
      for (const cut of ['extended', 'short']) {
        const list = slots[cut] ?? [];
        // Club sources with the same commentary (on or off, and language) share one rank, the home
        // club's cut first; a group with commentary ranks above one without.
        const group = (s) => `${!!s.commentary}|${s.lang ?? ''}`;
        const clubRank = (s) => list.findIndex((x) => x.team && group(x) === group(s));
        for (const [rank, s] of list.entries()) {
          if (s.autoCondense) continue;
          for (const [id, hs] of matchesOf(s)) {
            const f = byId.get(id);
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
          .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'extended' ? -1 : 1) || a.rank - b.rank || a.publishedAt.localeCompare(b.publishedAt))
          .filter((h) => !seen.has(h.videoId) && seen.add(h.videoId)));
      }
      perCountry.set(cc, pools);
    }
    reg.set(code, perCountry);
  }
  const poolFor = (code, id, cc) => (reg.get(code)?.has(cc) ? reg.get(code).get(cc).get(id) ?? [] : current.get(code)?.get(id) ?? []);
  /**
   * The cut a visitor in `cc` gets for `want`, by the row's ranking: { h, condensed } or null.
   * Short: short sources ranked above the row's { autoCondense } entry, then the key moments of the
   * best-ranked extended cut with chapters, then the remaining short sources, then the extended cut.
   */
  const pick = (code, id, cc, want, condensed) => {
    const slots = reg.get(code)?.has(cc) ? slotsFor(code, cc) : null;
    if (!slots) return pickCut(current.get(code)?.get(id) ?? [], want, condensed, cc);
    const pool = poolFor(code, id, cc).filter((h) => availableIn(h, cc) && !untestedHere(h, cc));
    const ext = pool.filter((h) => h.kind === 'extended');
    const shorts = pool.filter((h) => h.kind === 'short');
    if (want === 'extended') { const h = ext[0] ?? pool[0]; return h ? { h, condensed: false } : null; }
    const ac = slots.short.findIndex((s) => s.autoCondense);
    const acRank = ac < 0 ? Infinity : ac;
    const keyMoments = condensed ? ext.find((h) => condensed[h.videoId]) : null;
    const h = shorts.find((x) => x.rank < acRank);
    if (h) return { h, condensed: false };
    if (keyMoments) return { h: keyMoments, condensed: true };
    const rest = shorts[0] ?? ext[0] ?? pool[0];
    return rest ? { h: rest, condensed: false } : null;
  };
  return { poolFor, pick, registered: (code, cc) => !!reg.get(code)?.has(cc), current };
}

export const SELECTORS = { current: selectCurrent, registry: selectRegistry };
