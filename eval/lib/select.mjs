// Selectors: (fixtures, uploads) -> the highlights each fixture would carry on the data branch.
// `current` replays today's ingest (scripts/ingest.mjs collectCandidates + the matcher) over the
// corpus. A new selector goes in SELECTORS with the same signature, so the eval compares like
// with like.

import { COMPETITIONS, MATCH_WINDOW_HOURS } from '../../scripts/config.mjs';
import { titleCandidate, withEmbedBlocks, matchVideosToFixtures } from '../../scripts/lib/match.mjs';
import { isExcludedMatch } from '../../scripts/lib/excluded.mjs';

const byHandle = (uploads) => {
  const m = new Map();
  for (const u of uploads) {
    if (!m.has(u.handle)) m.set(u.handle, []);
    m.get(u.handle).push(u);
  }
  return m;
};

/**
 * Today's selection. Differences from a live run, all small: the corpus is read in one go
 * rather than 10 days at a time, and details are as of the snapshot (a video deleted since
 * is simply absent).
 * @returns Map code -> Map fixtureId -> highlights (sorted as stored: short first, then priority)
 */
export function selectCurrent(fixturesByComp, uploads, { channelTitles = {} } = {}) {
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

export const SELECTORS = { current: selectCurrent };
