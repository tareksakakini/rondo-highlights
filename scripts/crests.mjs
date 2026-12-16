// Self-host small club crests.
//
// football-data.org serves 200×200 PNGs (5–35 KB each) that the site shows at
// 18–40 px, so a Premier League round cost ~240 KB of crests from a separate
// server. This step runs after `npm run ingest`: it downloads each crest once,
// shrinks it to an 80×80 WebP (40 px at 2× density), stores it in the data
// branch under crests/, and rewrites the round files to point at it. The site
// then loads crests from jsDelivr, over the connection it already has open.
//
// Idempotent: crests already on disk are never downloaded again, and a crest
// that fails to download keeps its original URL (the site handles both).
//
// Big crests (the table cards' 26%-of-the-player badges) can't come from an 80 px file:
// each crest also gets a large copy, crests/<hash>-l.webp at LARGE_PX, made from the same
// source (football-data's are 200 px). The round files keep pointing at the small one and the
// site derives the large path (src/lib/data.ts crestSrcs). A crest stored before large copies
// existed gets one the next time a run sees its source URL.
//
// Dark crests (Juventus's black "J") melt into the site's dark background, so those get
// an outlined copy, crests/<hash>-o.webp, and the round files point to it instead
// (scripts/lib/crest-outline.mjs). The plain file stays. Which crests need it is checked
// again on every run, so a change to the rule moves crests either way.
//
//   node scripts/crests.mjs [dataDir]      (default: public/data)

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { crestDarkness, needsOutline, outlineCrest, OUTLINE_PX } from './lib/crest-outline.mjs';

export const CREST_PX = 80;
export const LARGE_PX = 256;
const SKIP_DIRS = new Set(['cache', 'crests', '.git']);

/** Where a crest URL is stored, relative to the data root. Stable across runs. */
export function crestPath(url) {
  return `crests/${crypto.createHash('sha1').update(url).digest('hex').slice(0, 12)}.webp`;
}

/** The outlined copy of a stored crest. */
export const outlinedPath = (rel) => rel.replace(/(?:-o)?\.webp$/, '-o.webp');
/** The large copy of a stored crest (plain or outlined). */
export const largePath = (rel) => rel.replace(/\.webp$/, '-l.webp');
/** The plain crest an outlined copy was made from (itself when it is plain). */
const plainPath = (rel) => rel.replace(/-o\.webp$/, '.webp');
const isStored = (u) => typeof u === 'string' && /^crests\/[0-9a-f]{12}(?:-o)?\.webp$/.test(u);

const isRemote = (u) => typeof u === 'string' && /^https?:\/\//.test(u);

/** Shrink any image (PNG, SVG, JPEG…) to a square transparent WebP. */
export async function toSmallWebp(buf, px = CREST_PX) {
  return sharp(buf, { density: await svgDensity(buf, px) })
    .resize(px, px, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: px > CREST_PX ? 90 : 82, alphaQuality: 90, effort: 6 })
    .toBuffer();
}

/**
 * For an SVG, the density that rasterizes it at about twice `px` (from its own size at 72
 * dpi), so a big canvas doesn't blow sharp's pixel limit and a tiny one stays sharp. (A fixed
 * 288 dpi left the USA's and Canada's 10,000 px flags unstored.)
 */
async function svgDensity(buf, px) {
  const { format, width, height } = await sharp(buf).metadata();
  if (format !== 'svg' || !width || !height) return 72;
  return Math.min(2400, Math.max(1, Math.ceil((72 * 2 * px) / Math.max(width, height))));
}

/** The large copy, for the table cards' big badges. */
export const toLargeWebp = (buf) => toSmallWebp(buf, LARGE_PX);

async function roundFiles(dataDir) {
  const out = [];
  for (const d of await fs.readdir(dataDir, { withFileTypes: true })) {
    if (!d.isDirectory() || SKIP_DIRS.has(d.name)) continue;
    for (const f of await fs.readdir(path.join(dataDir, d.name))) {
      if (f.endsWith('.json')) out.push(path.join(dataDir, d.name, f));
    }
  }
  return out;
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function download(url, fetchImpl) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetchImpl(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  } finally {
    clearTimeout(t);
  }
}

/**
 * Localize every remote crest referenced by the round files under dataDir, and point
 * dark ones at their outlined copy (made when missing).
 * Returns { files, crests, downloaded, failed, outlined } counts.
 */
export async function localizeCrests(dataDir, { fetchImpl = fetch, log = console.log } = {}) {
  const files = await roundFiles(dataDir);
  const parsed = [];
  const urls = new Set();
  for (const file of files) {
    const text = await fs.readFile(file, 'utf8');
    const json = JSON.parse(text);
    parsed.push({ file, text, json });
    for (const m of json.matches ?? []) {
      for (const t of [m.home, m.away]) if (isRemote(t?.crest)) urls.add(t.crest);
    }
  }

  await fs.mkdir(path.join(dataDir, 'crests'), { recursive: true });
  const ready = new Set();
  let downloaded = 0;
  const failed = [];
  const queue = [...urls];
  const worker = async () => {
    for (let url; (url = queue.shift()); ) {
      const rel = crestPath(url);
      const dest = path.join(dataDir, rel);
      const large = path.join(dataDir, largePath(rel));
      const haveSmall = await exists(dest);
      if (haveSmall && (await exists(large))) { ready.add(url); continue; }
      try {
        const buf = await download(url, fetchImpl);
        if (!haveSmall) await fs.writeFile(dest, await toSmallWebp(buf));
        ready.add(url);
        downloaded++;
        try { await fs.writeFile(large, await toLargeWebp(buf)); } catch (e) { log(`crest has no large copy: ${url} (${e.message})`); }
      } catch (e) {
        // The small file is enough to keep using the crest: the site falls back to it.
        if (haveSmall) { ready.add(url); log(`crest has no large copy yet: ${url} (${e.message})`); }
        else failed.push(`${url} (${e.message})`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));

  for (const { json } of parsed) {
    for (const m of json.matches ?? []) {
      for (const t of [m.home, m.away]) if (t && ready.has(t.crest)) t.crest = crestPath(t.crest);
    }
  }

  // Dark crests: the outlined copy (made once), for every stored crest the rounds use.
  const stored = new Set(parsed.flatMap(({ json }) => (json.matches ?? []).flatMap((m) => [m.home?.crest, m.away?.crest])).filter(isStored).map(plainPath));
  const final = new Map();
  let outlined = 0;
  for (const rel of stored) {
    let buf;
    try { buf = await fs.readFile(path.join(dataDir, rel)); } catch { continue; }
    if (!needsOutline(await crestDarkness(buf))) { final.set(rel, rel); continue; }
    const dest = path.join(dataDir, outlinedPath(rel));
    if (!(await exists(dest))) { await fs.writeFile(dest, await outlineCrest(buf)); outlined++; }
    // The large outlined copy, from the large plain one, with the outline scaled to match.
    const bigDest = path.join(dataDir, largePath(outlinedPath(rel)));
    if (!(await exists(bigDest))) {
      try {
        const big = await fs.readFile(path.join(dataDir, largePath(rel)));
        await fs.writeFile(bigDest, await outlineCrest(big, OUTLINE_PX * LARGE_PX / CREST_PX));
      } catch { /* no large plain copy yet: made on a later run */ }
    }
    final.set(rel, outlinedPath(rel));
  }

  let rewritten = 0;
  for (const { file, text, json } of parsed) {
    for (const m of json.matches ?? []) {
      for (const t of [m.home, m.away]) if (isStored(t?.crest) && final.has(plainPath(t.crest))) t.crest = final.get(plainPath(t.crest));
    }
    const next = JSON.stringify(json);
    if (next !== text) { await fs.writeFile(file, next); rewritten++; }
  }

  for (const f of failed) log(`crest kept remote: ${f}`);
  const dark = [...final.values()].filter((p) => p.endsWith('-o.webp')).length;
  log(`crests: ${urls.size} remote, ${downloaded} downloaded, ${failed.length} failed, ${dark} dark (${outlined} newly outlined), ${rewritten} round files rewritten`);
  return { files: rewritten, crests: urls.size, downloaded, failed: failed.length, outlined };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? 'public/data');
  localizeCrests(dir).catch((e) => { console.error(e); process.exit(1); });
}
