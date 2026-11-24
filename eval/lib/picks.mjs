// What a visitor in a given country is offered for a match: the same rules as the site's
// pickCut in src/lib/format.ts (kept in step by hand: the site is TypeScript, the eval plain
// Node). Visitor-specific inputs (videos that already failed, channels they avoid) are left out.

export function availableIn(h, region) {
  if (!region) return true;
  if (h.allow) return h.allow.includes(region);
  if (h.block) return !h.block.includes(region);
  return true;
}

function poolFor(highlights, region) {
  const ok = highlights.filter((h) => availableIn(h, region));
  return region ? ok : [...ok.filter((h) => !h.allow && !h.block), ...ok.filter((h) => h.allow || h.block)];
}

/**
 * The cut played when `want` is asked for: { h, condensed } or null. "short" falls back to an
 * extended cut's key moments when no short cut plays here, then to whatever plays.
 */
export function pickCut(highlights, want, condensed, region) {
  const pool = poolFor(highlights, region);
  if (want === 'short' && condensed && !pool.some((h) => h.kind === 'short')) {
    const ext = pool.find((h) => h.kind === 'extended' && condensed[h.videoId]);
    if (ext) return { h: ext, condensed: true };
  }
  const h = pool.find((x) => x.kind === want) ?? pool[0];
  return h ? { h, condensed: false } : null;
}

/** Everything a visitor here could play for the match (they can switch between cuts). */
export const playable = (highlights, region) => highlights.filter((h) => availableIn(h, region));
