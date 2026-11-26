// Embed checks run on the live site (eval/embed-check.browser.js), stored in eval/embed-checks.jsonl.
// A channel counts as checked for a country once a few of its selected videos played there;
// one refusal marks the channel refused for that country.
import fs from 'node:fs';
import path from 'node:path';
import { EVAL_DIR } from './corpus.mjs';

export const EMBED_CHECKS = path.join(EVAL_DIR, 'embed-checks.jsonl');

/** Map "cc handle" -> { plays, refused, at } */
export function embedChecks() {
  const out = new Map();
  if (!fs.existsSync(EMBED_CHECKS)) return out;
  for (const line of fs.readFileSync(EMBED_CHECKS, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    const k = `${r.cc} ${r.handle}`;
    const o = out.get(k) ?? { plays: 0, refused: 0, at: r.at };
    if (r.result === 'plays') o.plays++;
    else if (String(r.result).startsWith('refused')) o.refused++;
    if (r.at > o.at) o.at = r.at;
    out.set(k, o);
  }
  return out;
}

// Lightweight rule (2026-11-26). In the US, the UK and Canada (268 channels test-played), only the
// leagues' own channels and Atalanta refused embeds on the site; every club, federation and
// broadcaster channel played wherever YouTube allowed it. So a channel is test-played in a country
// only if it can refuse: a league channel, or one that refused somewhere. The rest are presumed to
// play wherever YouTube's own country lists allow the video.
export const LEAGUE_CHANNELS = new Set(['@LaLiga', '@seriea', '@bundesliga', '@Ligue1', '@premierleague', '@UEFA']);

/** Handles that can refuse: league channels, and any channel refused in some country. */
export function refusalProne(checks = embedChecks()) {
  const out = new Set(LEAGUE_CHANNELS);
  for (const [k, o] of checks) if (o.refused) out.add(k.slice(k.indexOf(' ') + 1));
  return out;
}

/** 'plays' | 'refused' (test-played there) | 'presumed' (can't refuse, not tested) | 'untested' (can refuse, not tested there). */
export function embedStatus(checks, prone, cc, handle) {
  const e = checks.get(`${cc} ${handle}`);
  if (e?.refused) return 'refused';
  if (e?.plays) return 'plays';
  return prone.has(handle) ? 'untested' : 'presumed';
}
