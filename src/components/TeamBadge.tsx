import type { Team } from '../types';
import { crestSrcs } from '../lib/data';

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

function hue(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function TeamBadge({ team, size = 28 }: { team: Team; size?: number }) {
  if (team.crest) {
    // Badges well past the 80 px file's 2× size (the table cards' big ones) load the large copy.
    const [src, ...rest] = crestSrcs(team.crest, size >= 64);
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
