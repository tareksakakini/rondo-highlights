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
