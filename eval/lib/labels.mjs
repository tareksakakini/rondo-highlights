// Labels: what a video is, decided by a person (or by Claude, marked as such).
//
// eval/labels.jsonl, one JSON object per line:
//   { "v": "<videoId>", "m": "PL:537913", "ok": true,  "by": "claude-title" }
//       the video is highlights of that fixture
//   { "v": "<videoId>", "m": "PL:537913", "ok": false, "why": "goal-clip", "by": "user" }
//       it names that fixture but isn't its highlights
//   { "v": "<videoId>", "ok": false, "why": "women", "by": "history", "ref": "<commit>" }
//       not highlights of any fixture we carry
// Optional: "kind" (short | extended), "commentary" (true | false), "note".
//
// why: interview, press-conference, women, youth, reserves, goal-clip, studio, preview,
//      compilation, other-match, behind-the-scenes, alt-angle, short-form, other
// by:  user > claude-watched > claude-title > history (when two disagree, the first wins)

import fs from 'node:fs';
import { EVAL_DIR } from './corpus.mjs';
import path from 'node:path';

export const LABELS_FILE = path.join(EVAL_DIR, 'labels.jsonl');
const RANK = { user: 4, 'claude-watched': 3, 'claude-title': 2, history: 1 };

export function readLabels(file = LABELS_FILE) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('//')).map((l) => JSON.parse(l));
}

export function appendLabels(rows, file = LABELS_FILE) {
  if (!rows.length) return;
  fs.appendFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

/** Lookup: verdict(videoId, fixtureKey) -> { ok, why, by } | null. */
export function labelIndex(rows = readLabels()) {
  const byVideo = new Map();
  for (const r of rows) {
    if (!byVideo.has(r.v)) byVideo.set(r.v, []);
    byVideo.get(r.v).push(r);
  }
  const best = (list) => list.sort((a, b) => (RANK[b.by] ?? 0) - (RANK[a.by] ?? 0))[0];
  return {
    size: rows.length,
    has: (v) => byVideo.has(v),
    /** Positives: fixtureKey -> [videoId]. */
    positives() {
      const out = new Map();
      for (const [v, list] of byVideo) {
        for (const r of list) if (r.ok && r.m) { if (!out.has(r.m)) out.set(r.m, []); out.get(r.m).push(v); }
      }
      return out;
    },
    verdict(v, m) {
      const list = byVideo.get(v);
      if (!list) return null;
      const here = list.filter((r) => r.m === m);
      if (here.length) return best(here);
      const nowhere = list.filter((r) => !r.m && r.ok === false);
      if (nowhere.length) return best(nowhere);
      const elsewhere = list.filter((r) => r.m && r.ok);
      if (elsewhere.length) return { ok: false, why: 'other-match', by: best(elsewhere).by };
      return null;
    },
  };
}
