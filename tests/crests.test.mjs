import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { crestPath, largePath, localizeCrests, outlinedPath, CREST_PX, LARGE_PX } from '../scripts/crests.mjs';

const PNG = 'https://crests.example/64.png';
const SVG = 'https://crests.example/760.svg';
const BROKEN = 'https://crests.example/404.png';

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'crests-'));
  await fs.mkdir(path.join(dir, 'PL'));
  await fs.mkdir(path.join(dir, 'cache'));
  const round = {
    competition: 'PL', season: 2026, round: { key: 'md-1', label: 'Matchweek 1' },
    matches: [
      { id: 1, home: { name: 'A', crest: PNG }, away: { name: 'B', crest: SVG }, highlights: [] },
      { id: 2, home: { name: 'C', crest: BROKEN }, away: { name: 'D', crest: null }, highlights: [] },
    ],
  };
  await fs.writeFile(path.join(dir, 'PL', 'md-1.json'), JSON.stringify(round));
  await fs.writeFile(path.join(dir, 'index.json'), '{"competitions":[]}');
  await fs.writeFile(path.join(dir, 'cache', 'x.json'), JSON.stringify({ crest: PNG }));
  return dir;
}

const png = await sharp({ create: { width: 200, height: 200, channels: 4, background: { r: 200, g: 20, b: 20, alpha: 1 } } }).png().toBuffer();
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"><rect width="30" height="20" fill="#08f"/></svg>');

function fakeFetch() {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const body = url === PNG ? png : url === SVG ? svg : null;
    return body
      ? { ok: true, status: 200, arrayBuffer: async () => body }
      : { ok: false, status: 404 };
  };
  return { impl, calls };
}

test('downloads, shrinks and rewrites crests; keeps failures remote', async () => {
  const dir = await setup();
  const f = fakeFetch();
  const stats = await localizeCrests(dir, { fetchImpl: f.impl, log: () => {} });
  assert.deepEqual(stats, { files: 1, crests: 3, downloaded: 2, failed: 1, outlined: 0 });

  const round = JSON.parse(await fs.readFile(path.join(dir, 'PL', 'md-1.json'), 'utf8'));
  assert.equal(round.matches[0].home.crest, crestPath(PNG));
  assert.equal(round.matches[0].away.crest, crestPath(SVG));
  assert.equal(round.matches[1].home.crest, BROKEN);
  assert.equal(round.matches[1].away.crest, null);

  for (const u of [PNG, SVG]) {
    const meta = await sharp(path.join(dir, crestPath(u))).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, CREST_PX);
    assert.equal(meta.height, CREST_PX);
    const big = await sharp(path.join(dir, largePath(crestPath(u)))).metadata();
    assert.equal(big.format, 'webp');
    assert.equal(big.width, LARGE_PX);
    assert.equal(big.height, LARGE_PX);
  }
  // cache/ files are internal and must not be touched
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'cache', 'x.json'), 'utf8')).crest, PNG);
});

test('second run is a no-op except retrying failures', async () => {
  const dir = await setup();
  await localizeCrests(dir, { fetchImpl: fakeFetch().impl, log: () => {} });
  const f = fakeFetch();
  const stats = await localizeCrests(dir, { fetchImpl: f.impl, log: () => {} });
  assert.deepEqual(f.calls, [BROKEN]);
  assert.deepEqual(stats, { files: 0, crests: 1, downloaded: 0, failed: 1, outlined: 0 });
});

test('a fresh ingest that restores remote URLs reuses crests on disk', async () => {
  const dir = await setup();
  await localizeCrests(dir, { fetchImpl: fakeFetch().impl, log: () => {} });
  // ingest rewrites round files from the API, with remote URLs again
  const file = path.join(dir, 'PL', 'md-1.json');
  const round = JSON.parse(await fs.readFile(file, 'utf8'));
  round.matches[0].home.crest = PNG;
  await fs.writeFile(file, JSON.stringify(round));

  const f = fakeFetch();
  await localizeCrests(dir, { fetchImpl: f.impl, log: () => {} });
  assert.ok(!f.calls.includes(PNG));
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).matches[0].home.crest, crestPath(PNG));
});

test('a crest stored before large copies gets one when its source URL is seen again; the small file stays', async () => {
  const dir = await setup();
  await localizeCrests(dir, { fetchImpl: fakeFetch().impl, log: () => {} });
  const small = path.join(dir, crestPath(PNG));
  const before = await fs.readFile(small);
  await fs.rm(path.join(dir, largePath(crestPath(PNG))));
  const file = path.join(dir, 'PL', 'md-1.json');
  const round = JSON.parse(await fs.readFile(file, 'utf8'));
  round.matches[0].home.crest = PNG;
  await fs.writeFile(file, JSON.stringify(round));

  const f = fakeFetch();
  await localizeCrests(dir, { fetchImpl: f.impl, log: () => {} });
  assert.ok(f.calls.includes(PNG));
  assert.equal((await sharp(path.join(dir, largePath(crestPath(PNG)))).metadata()).width, LARGE_PX);
  assert.deepEqual(await fs.readFile(small), before);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).matches[0].home.crest, crestPath(PNG));
});

test('a stored crest whose source fails to download again keeps working without a large copy', async () => {
  const dir = await setup();
  await localizeCrests(dir, { fetchImpl: fakeFetch().impl, log: () => {} });
  await fs.rm(path.join(dir, largePath(crestPath(PNG))));
  const file = path.join(dir, 'PL', 'md-1.json');
  const round = JSON.parse(await fs.readFile(file, 'utf8'));
  round.matches[0].home.crest = PNG;
  await fs.writeFile(file, JSON.stringify(round));
  const stats = await localizeCrests(dir, { fetchImpl: async () => ({ ok: false, status: 500 }), log: () => {} });
  assert.equal(stats.failed, 1); // only BROKEN
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).matches[0].home.crest, crestPath(PNG));
});

test('an SVG with a huge canvas (football-data national flags) is stored, small and large', async () => {
  const dir = await setup();
  const FLAG = 'https://crests.example/usa.svg';
  const flag = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="7410" height="3900" viewBox="0 0 7410 3900"><rect width="7410" height="3900" fill="#b22234"/></svg>');
  const file = path.join(dir, 'PL', 'md-1.json');
  const round = JSON.parse(await fs.readFile(file, 'utf8'));
  round.matches[1].home.crest = FLAG;
  await fs.writeFile(file, JSON.stringify(round));
  const base = fakeFetch().impl;
  const stats = await localizeCrests(dir, { fetchImpl: (u) => (u === FLAG ? { ok: true, status: 200, arrayBuffer: async () => flag } : base(u)), log: () => {} });
  assert.equal(stats.failed, 0);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).matches[1].home.crest, crestPath(FLAG));
  assert.equal((await sharp(path.join(dir, crestPath(FLAG))).metadata()).width, CREST_PX);
  assert.equal((await sharp(path.join(dir, largePath(crestPath(FLAG)))).metadata()).width, LARGE_PX);
});

test('crest paths are stable and distinct', () => {
  assert.equal(crestPath(PNG), crestPath(PNG));
  assert.notEqual(crestPath(PNG), crestPath(SVG));
  assert.match(crestPath(PNG), /^crests\/[0-9a-f]{12}\.webp$/);
});

// Dark crests (scripts/lib/crest-outline.mjs): a black badge gets an outlined copy.
const DARK = 'https://crests.example/juve.svg';
const dark = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="#111"/><rect x="18" y="10" width="4" height="20" fill="#fff"/></svg>');

async function setupDark() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'crests-'));
  await fs.mkdir(path.join(dir, 'SA'));
  const round = {
    competition: 'SA', season: 2026, round: { key: 'md-1', label: 'Matchweek 1' },
    matches: [{ id: 1, home: { name: 'Juventus FC', crest: DARK }, away: { name: 'A', crest: PNG }, highlights: [] }],
  };
  await fs.writeFile(path.join(dir, 'SA', 'md-1.json'), JSON.stringify(round));
  const impl = async (url) => ({ ok: true, status: 200, arrayBuffer: async () => (url === DARK ? dark : png) });
  return { dir, impl, file: path.join(dir, 'SA', 'md-1.json') };
}

test('dark crests point to an outlined copy; the plain file stays; light ones are untouched', async () => {
  const { dir, impl, file } = await setupDark();
  const stats = await localizeCrests(dir, { fetchImpl: impl, log: () => {} });
  assert.equal(stats.outlined, 1);
  const m = JSON.parse(await fs.readFile(file, 'utf8')).matches[0];
  assert.equal(m.home.crest, outlinedPath(crestPath(DARK)));
  assert.match(m.home.crest, /^crests\/[0-9a-f]{12}-o\.webp$/);
  assert.equal(m.away.crest, crestPath(PNG));
  for (const p of [crestPath(DARK), outlinedPath(crestPath(DARK))]) {
    const meta = await sharp(path.join(dir, p)).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.width, CREST_PX);
    assert.equal((await sharp(path.join(dir, largePath(p))).metadata()).width, LARGE_PX);
  }

  // Again: nothing to download, outline or rewrite.
  const again = await localizeCrests(dir, { fetchImpl: impl, log: () => {} });
  assert.deepEqual(again, { files: 0, crests: 0, downloaded: 0, failed: 0, outlined: 0 });

  // A fresh ingest (remote URLs again) lands on the same outlined copy without making it again.
  const round = JSON.parse(await fs.readFile(file, 'utf8'));
  round.matches[0].home.crest = DARK;
  await fs.writeFile(file, JSON.stringify(round));
  const fresh = await localizeCrests(dir, { fetchImpl: impl, log: () => {} });
  assert.equal(fresh.outlined, 0);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).matches[0].home.crest, outlinedPath(crestPath(DARK)));
});

test('a crest the rule no longer finds dark goes back to its plain file', async () => {
  const { dir, impl, file } = await setupDark();
  await localizeCrests(dir, { fetchImpl: impl, log: () => {} });
  const round = JSON.parse(await fs.readFile(file, 'utf8'));
  round.matches[0].away.crest = outlinedPath(crestPath(PNG)); // as if a looser rule had outlined it
  await fs.writeFile(file, JSON.stringify(round));
  await localizeCrests(dir, { fetchImpl: impl, log: () => {} });
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).matches[0].away.crest, crestPath(PNG));
});
