import { useEffect, useState } from 'react';
import type { Team } from '../types';
import { crestSrcs, largeCrestSrcs } from '../lib/data';

// Not lazy: crests are small and cached for good, and the app first renders off screen
// (src/main.tsx), where lazy images wouldn't load until it takes over from the
// prerendered page, so they'd blink.

/** The next place to load a crest from (a space-separated list in data-fallback). */
function loadFallback(e: { currentTarget: HTMLImageElement }) {
  const img = e.currentTarget;
  const [next, ...rest] = (img.dataset.fallback ?? '').split(' ').filter(Boolean);
  if (!next) return;
  if (rest.length) img.dataset.fallback = rest.join(' ');
  else img.removeAttribute('data-fallback');
  img.src = next;
}

/** Large crests by crest path: where each loaded from, once it has (null: nowhere). */
const largeTried = new Map<string, Promise<string | null>>();
const largeReady = new Map<string, string | null>();

const decodes = (url: string) => {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => true, () => false);
};

/**
 * Load a crest's large copy, trying its places in order; resolves to the URL that worked.
 * The table cards start this as soon as a match's tables arrive, so the copy is usually
 * ready by the time a card shows it.
 */
export function loadLargeCrest(path: string | null | undefined): Promise<string | null> {
  if (!path) return Promise.resolve(null);
  let p = largeTried.get(path);
  if (!p) {
    p = (async () => {
      for (const url of largeCrestSrcs(path)) if (await decodes(url)) return url;
      return null;
    })();
    p.then((url) => largeReady.set(path, url));
    largeTried.set(path, p);
  }
  return p;
}

function hue(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function TeamBadge({ team, size = 28 }: { team: Team; size?: number }) {
  // Badges well past the 80 px file's 2× size (the table cards' big ones) swap to the large
  // copy once it has loaded. The small one shows meanwhile: it is usually cached already
  // (the match list shows it), so the badge is never empty while the large one comes.
  const big = size >= 64 && team.crest ? team.crest : null;
  const [large, setLarge] = useState(() => (big ? { path: big, url: largeReady.get(big) ?? null } : null));
  useEffect(() => {
    if (!big) return;
    let alive = true;
    loadLargeCrest(big).then((url) => { if (alive && url) setLarge({ path: big, url }); });
    return () => { alive = false; };
  }, [big]);

  if (team.crest) {
    const largeUrl = large?.path === team.crest ? large.url : null;
    const [src, ...rest] = largeUrl ? [largeUrl] : crestSrcs(team.crest);
    const fallback = rest.length ? rest.join(' ') : undefined;
    return (
      <img className="badge" src={src} data-fallback={fallback} onError={fallback ? loadFallback : undefined}
        alt="" width={size} height={size} decoding="async" />
    );
  }
  const h = hue(team.name);
  return (
    <span
      className="badge badge-text"
      style={{ width: size, height: size, background: `hsl(${h} 45% 28%)`, borderColor: `hsl(${h} 55% 45%)`, fontSize: size * 0.32 }}
      aria-hidden="true"
    >
      {team.tla}
    </span>
  );
}
