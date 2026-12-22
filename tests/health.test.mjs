import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, addPoint, competitionHealth, currentState, lastFinished, serialize } from '../scripts/lib/health.mjs';

const team = (name) => ({ name, short: name, tla: name.slice(0, 3).toUpperCase(), crest: null });
const match = (id, utcDate, highlights, status = 'FINISHED') => ({ id, utcDate, status, home: team('Home' + id), away: team('Away' + id), highlights });
const hl = (videoId, kind, extra = {}) => ({ videoId, kind, title: '', channel: '', durationSec: 60, publishedAt: '', ...extra });

test('the last 10 finished matches, newest first, once a day has passed since they ended', () => {
  const ms = Array.from({ length: 14 }, (_, i) => match(i, `2026-11-${String(i + 1).padStart(2, '0')}T15:00:00Z`, []));
  ms.push(match(99, '2026-11-10T15:00:00Z', [], 'TIMED'));
  const now = Date.parse('2026-11-15T16:00:00Z'); // 14th's match: 25 h ago, still in its grace period
  const last = lastFinished(ms, now);
  assert.equal(last.length, 10);
  assert.deepEqual(last.map((m) => m.id).slice(0, 2), [12, 11]);
  assert.ok(!last.some((m) => m.id === 99 || m.id === 13));
  assert.equal(lastFinished(ms, Date.parse('2026-11-15T17:00:00Z'))[0].id, 13); // 26 h: it counts
});

test('counts per country and cut; any cut counts once; key moments count as short', () => {
  const ms = [
    match(1, '2026-11-01T15:00:00Z', [hl('a', 'short'), hl('b', 'extended', { allow: ['US'] })]),
    match(2, '2026-11-02T15:00:00Z', [hl('c', 'extended', { block: ['US'] })]),
    match(3, '2026-11-03T15:00:00Z', []),
  ];
  const h = competitionHealth(ms, { c: { m: [[1, 2]], s: 45 } }, ['DE', 'US']);
  assert.equal(h.n, 3);
  assert.equal(h.s, '21'); // DE: 1's short + 2's key moments; US: 1's short (2 is blocked)
  assert.equal(h.e, '11'); // DE: match 2; US: match 1
  assert.equal(h.a, '21');
  assert.equal(competitionHealth(ms, {}, ['DE', 'US']).s, '11');
  const ten = competitionHealth(Array.from({ length: 10 }, (_, i) => match(i, '2026-11-01T00:00:00Z', [hl('x' + i, 'short')])), {}, ['FR']);
  assert.equal(ten.a, 'a');
});

test('a point only when something changed, listing only what changed', () => {
  const pl = { n: 10, g: 'g1', s: 'a', e: '0', a: 'a' };
  const sa = { n: 10, g: 'g2', s: '5', e: '5', a: '5' };
  const f1 = addPoint(null, { PL: pl, SA: sa }, { t: 't1', sel: 'v1' });
  assert.equal(f1.points.length, 1);
  assert.deepEqual(f1.countries, COUNTRIES);
  assert.equal(addPoint(f1, { PL: { ...pl }, SA: sa }, { t: 't2', sel: 'v2' }), f1);
  const f2 = addPoint(f1, { PL: pl, SA: { ...sa, s: '6' } }, { t: 't3', sel: 'v2' });
  assert.deepEqual(Object.keys(f2.points[1].c), ['SA']);
  assert.equal(currentState(f2).SA.s, '6');
  assert.equal(currentState(f2).PL, pl);
});

test('health.json round-trips, one point per line', () => {
  const f = addPoint(addPoint(null, { PL: { n: 1, g: 'x', s: '1', e: '0', a: '1' } }, { t: 't1', sel: 'v' }), { PL: { n: 1, g: 'x', s: '0', e: '0', a: '0' } }, { t: 't2', sel: 'v' });
  const text = serialize(f);
  assert.deepEqual(JSON.parse(text), f);
  assert.equal(text.trim().split('\n').length, 4);
});

test("videosFor: a country's own ranking, else the '*' one, else the default list", async () => {
  const { videosFor } = await import('../scripts/lib/health.mjs');
  const m = { highlights: [{ videoId: 'a', kind: 'short' }, { videoId: 'b', kind: 'extended', alt: 1 }], sel: { US: [['a', 's']], '*': [['b', 'e'], ['a', 's']] } };
  assert.deepEqual(videosFor(m, 'US').map((h) => h.videoId), ['a']);
  assert.deepEqual(videosFor(m, 'AT').map((h) => h.videoId), ['b', 'a']);
  assert.deepEqual(videosFor({ highlights: m.highlights }, 'AT').map((h) => h.videoId), ['a']);
});
