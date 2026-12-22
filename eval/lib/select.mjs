// Selectors: (fixtures, uploads) -> for each match and visitor country, the cuts the site can
// play, in the order it should prefer them. Every selector returns
//   { poolFor(code, fixtureId, country) -> highlights[], registered(code, country) -> bool }
// and the eval picks from that pool the way the site does (lib/picks.mjs).
//
//   current   today's ingest (scripts/ingest.mjs collectCandidates + the matcher), replayed:
//             the same pool for every country, ordered short first, then channel priority
//   registry  scripts/sources.mjs as production uses it: REGISTRY_COUNTRIES their own ranking,
//             every other country the ELSEWHERE ('*') one; today's matcher where a competition has no sources

import { COMPETITIONS, MATCH_WINDOW_HOURS, REGISTRY_COUNTRIES } from '../../scripts/config.mjs';
import { SOURCES, COUNTRIES, slotsFor } from '../../scripts/sources.mjs';
import { titleCandidate, withEmbedBlocks, matchVideosToFixtures } from '../../scripts/lib/match.mjs';
import { matchSource, rankedPools, ELSEWHERE, elsewhereList, widelyRefused } from '../../scripts/lib/registry.mjs';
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

export { fitsSource, matchSource } from '../../scripts/lib/registry.mjs';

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
      if (!matched.has(s)) matched.set(s, matchSource(code, s, fixtures, uploadsBy.get(s.handle) ?? [], opts.channelTitles?.[s.handle]?.title ?? s.handle));
      return matched.get(s);
    };
    // As in production: a country of REGISTRY_COUNTRIES (or with its own list) gets its own ranking,
    // every other country the ELSEWHERE one (elsewhereList: all sources, then the default list's rest).
    const own = (cc) => REGISTRY_COUNTRIES.includes(cc) || !!countries[cc];
    for (const cc of [...ccs.filter(own), ELSEWHERE]) {
      const slots = slotsFor(code, cc);
      if (!slots) continue;
      const pools = rankedPools(code, cc, fixtures, uploadsBy, { channelTitles: opts.channelTitles, matchesOf });
      perCountry.set(cc, pools);
    }
    if (perCountry.has(ELSEWHERE)) {
      const pools = perCountry.get(ELSEWHERE);
      const refused = widelyRefused();
      const combined = new Map();
      for (const [id, cur] of current.get(code) ?? []) pools.has(id) || pools.set(id, []);
      for (const [id, pool] of pools) {
        const all = new Map([...pool, ...(current.get(code)?.get(id) ?? [])].map((h) => [h.videoId, h]));
        combined.set(id, elsewhereList(pool, current.get(code)?.get(id) ?? [], refused).map(([v, k]) => ({ ...all.get(v), kind: k === 's' ? 'short' : 'extended' })));
      }
      for (const cc of ccs.filter((c) => !own(c))) perCountry.set(cc, combined);
      perCountry.set(ELSEWHERE, combined);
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
    const slots = reg.get(code)?.has(cc) ? slotsFor(code, REGISTRY_COUNTRIES.includes(cc) || SOURCES[code]?.[cc] ? cc : ELSEWHERE) : null;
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
