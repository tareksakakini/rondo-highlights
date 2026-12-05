// Site health for the stats page's Health tab: public/data/health.json (format in
// scripts/lib/health.mjs). Run by the refresh workflow after the condensed cuts:
//
//   node scripts/health.mjs [data-dir] [--at=<ISO time>] [--sel=<selection version>]
//
// For every competition in index.json, takes its last 10 finished matches (that ended at
// least a day ago: GRACE_H in scripts/lib/health.mjs) and counts,
// per country, how many have a short cut, an extended cut and any cut that plays there.
// A point is added only when a count changed: new matches, highlights found or lost, or
// a change to the selection code (its version, a hash of SELECTION_FILES, is stored with
// each point so the page can say which). Like views.json, health.json is read from the
// moving `data` branch and doesn't move the commit the site reads round files at.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECTION_FILES, addPoint, competitionHealth, lastFinished, selectionVersion, serialize } from './lib/health.mjs';

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const dir = args.find((a) => !a.startsWith('--')) ?? 'public/data';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

async function readJSON(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return null; }
}

/** Every match stored for a competition, from all its round files. */
async function matchesOf(code) {
  let files = [];
  try { files = (await fs.readdir(path.join(dir, code))).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const f of files) out.push(...((await readJSON(path.join(dir, code, f)))?.matches ?? []));
  return out;
}

async function main() {
  const index = await readJSON(path.join(dir, 'index.json'));
  if (!index?.competitions?.length) { console.log('health: no index.json, skipped'); return; }
  const condensed = (await readJSON(path.join(dir, 'condensed.json'))) ?? {};
  const t = opt('at') ?? new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const now = {};
  for (const c of index.competitions) {
    const last = lastFinished(await matchesOf(c.code), Date.parse(t));
    if (last.length) now[c.code] = competitionHealth(last, condensed);
  }
  const sel = opt('sel') ?? selectionVersion(await Promise.all(
    SELECTION_FILES.map((f) => fs.readFile(path.join(root, f), 'utf8').catch(() => null)),
  ));
  const file = path.join(dir, 'health.json');
  const before = await readJSON(file);
  const after = addPoint(before, now, { t, sel });
  if (after === before) { console.log('health: unchanged'); return; }
  await fs.writeFile(file, serialize(after));
  const p = after.points.at(-1);
  console.log(`health: new point (${Object.keys(p.c).join(', ')} changed; selection ${sel})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
