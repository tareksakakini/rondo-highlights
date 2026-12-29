import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addHit, ageDays, dayKey, device, emptyDay, isBot, lastDays, parseHit, summarize, WATCH_MAX } from '../netlify/lib/analytics.mjs';

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_TAB = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36';

test('bots and scripts are recognised, browsers are not', () => {
  for (const ua of ['', 'Googlebot/2.1 (+http://www.google.com/bot.html)', 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/129.0', 'curl/8.4.0', 'python-requests/2.31']) {
    assert.equal(isBot(ua), true, ua);
  }
  for (const ua of [CHROME, IPHONE, ANDROID_TAB]) assert.equal(isBot(ua), false, ua);
});

test('devices', () => {
  assert.equal(device(CHROME), 'desktop');
  assert.equal(device(IPHONE), 'mobile');
  assert.equal(device(ANDROID_TAB), 'tablet');
});

test('parseHit keeps what the site sends and drops the rest', () => {
  assert.deepEqual(parseHit({ t: 'view', p: '/premier-league/matchweek-6/', l: 1, r: 'www.Google.com' }),
    { type: 'view', path: '/premier-league/matchweek-6/', landing: true, ref: 'google.com' });
  // Referrers only count on landing.
  assert.deepEqual(parseHit({ t: 'view', p: '/', r: 'google.com' }), { type: 'view', path: '/', landing: false });
  assert.equal(parseHit({ t: 'view', p: '/<script>' }).path, '(other)');
  assert.equal(parseHit({ t: 'view', p: '/', l: 1, r: 'evil.com/<x>' }).ref, undefined);
  assert.deepEqual(parseHit({ t: 'event', n: 'play', p: '/', d: { from: 'all', comp: 'PL', Bad: 'x', huge: 'x'.repeat(50), num: 3 } }),
    { type: 'event', name: 'play', path: '/', props: { from: 'all', comp: 'PL' } });
  assert.equal(parseHit({ t: 'event', n: 'hack' }), null);
  assert.equal(parseHit({ t: 'other' }), null);
  assert.equal(parseHit(null), null);
  assert.equal(parseHit('view'), null);
});

const who = (id, extra = {}) => ({ id, country: 'US', device: 'desktop', ...extra });

test('addHit counts views, visitors, landings and events', () => {
  const day = emptyDay();
  addHit(day, parseHit({ t: 'view', p: '/', l: 1, r: 'google.com' }), who('a'));
  addHit(day, parseHit({ t: 'view', p: '/la-liga/' }), who('a'));
  addHit(day, parseHit({ t: 'event', n: 'play', p: '/la-liga/', d: { from: 'all', comp: 'PD' } }), who('a'));
  addHit(day, parseHit({ t: 'event', n: 'video', p: '/la-liga/', d: { comp: 'PD', cut: 'short' } }), who('a'));
  addHit(day, parseHit({ t: 'event', n: 'video', p: '/la-liga/', d: { comp: 'PD', cut: 'extended' } }), who('a'));
  addHit(day, parseHit({ t: 'view', p: '/', l: 1 }), who('b', { country: null, device: 'mobile' }));

  assert.equal(day.views, 3);
  assert.deepEqual(day.v, { a: [2, 1, 2], b: [1, 0, 0] });
  assert.deepEqual(day.pages, { '/': 2, '/la-liga/': 1 });
  assert.deepEqual(day.entries, { '/': 2 });
  assert.deepEqual(day.refs, { 'google.com': 1 });
  // Countries and devices count visitors, not hits.
  assert.deepEqual(day.countries, { US: 1, '??': 1 });
  assert.deepEqual(day.devices, { desktop: 1, mobile: 1 });
  assert.deepEqual(day.events.video, { n: 2, by: { comp: { PD: 2 }, cut: { short: 1, extended: 1 } } });
  assert.deepEqual(day.events.play, { n: 1, by: { from: { all: 1 }, comp: { PD: 1 } } });
});

test('a day keeps a bounded number of distinct paths', () => {
  const day = emptyDay();
  for (let i = 0; i < 600; i++) addHit(day, parseHit({ t: 'view', p: `/x-${i}/` }), who(`v${i}`));
  assert.equal(Object.keys(day.pages).length, 501);
  assert.equal(day.pages['(other)'], 100);
  assert.equal(day.views, 600);
});

test('one visitor flooding the collector stops counting', () => {
  const day = emptyDay();
  for (let i = 0; i < 2500; i++) addHit(day, parseHit({ t: 'view', p: '/' }), who('spam'));
  assert.equal(day.views, 2000);
});

test('days are UTC unless a time zone is given, oldest first', () => {
  const to = new Date('2026-10-09T23:30:00-07:00'); // Oct 10 in UTC
  assert.equal(dayKey(to), '2026-10-10');
  assert.deepEqual(lastDays(3, to), ['2026-10-08', '2026-10-09', '2026-10-10']);
  assert.equal(dayKey(to, 'America/Los_Angeles'), '2026-10-09');
  assert.deepEqual(lastDays(2, to, 'America/Los_Angeles'), ['2026-10-08', '2026-10-09']);
  assert.equal(dayKey(to, 'Not/AZone'), '2026-10-10');
  // Across the end of daylight saving time (Nov 1 2026 in the US), every date once.
  assert.deepEqual(lastDays(3, new Date('2026-11-02T12:00:00-08:00'), 'America/Los_Angeles'), ['2026-10-31', '2026-11-01', '2026-11-02']);
});

test('summarize adds up days and ranks the lists', () => {
  const d1 = emptyDay();
  addHit(d1, parseHit({ t: 'view', p: '/', l: 1, r: 'google.com' }), who('a'));
  addHit(d1, parseHit({ t: 'event', n: 'video', p: '/', d: { comp: 'PL', cut: 'short' } }), who('a'));
  addHit(d1, parseHit({ t: 'event', n: 'finish', p: '/', d: { comp: 'PL', cut: 'short' } }), who('a'));
  addHit(d1, parseHit({ t: 'view', p: '/', l: 1 }), who('b'));
  const d2 = emptyDay();
  addHit(d2, parseHit({ t: 'view', p: '/serie-a/', l: 1, r: 'google.com' }), who('a2', { country: 'IT' }));
  addHit(d2, parseHit({ t: 'view', p: '/', l: 0 }), who('a2', { country: 'IT' }));
  addHit(d2, parseHit({ t: 'event', n: 'setting', p: '/', d: { length: 'extended' } }), who('a2'));

  const s = summarize([['2026-10-07', d1], ['2026-10-08', null], ['2026-10-09', d2]]);
  assert.equal(s.from, '2026-10-07');
  assert.equal(s.to, '2026-10-09');
  assert.deepEqual(s.totals, { views: 4, visitors: 3, watchers: 1, plays: 0, videos: 1, oneView: 1, fresh: 0, back: 0 });
  assert.deepEqual(s.daily.map((d) => [d.day, d.visitors, d.watchers]), [['2026-10-07', 2, 1], ['2026-10-08', 0, 0], ['2026-10-09', 1, 0]]);
  assert.deepEqual(s.pages, [['/', 3], ['/serie-a/', 1]]);
  assert.deepEqual(s.refs, [['google.com', 2]]);
  assert.deepEqual(s.countries, [['US', 2], ['IT', 1]]);
  assert.deepEqual(s.events.finish, { n: 1, by: { comp: [['PL', 1]], cut: [['short', 1]] } });
  assert.deepEqual(s.events.setting, { n: 1, by: { length: [['extended', 1]] } });
});

test('landing views carry the hours since the first visit', () => {
  assert.equal(parseHit({ t: 'view', p: '/', l: 1, a: 30 }).hours, 30);
  assert.equal(parseHit({ t: 'view', p: '/', l: 1, a: -1 }).hours, -1);
  assert.equal(parseHit({ t: 'view', p: '/', a: 30 }).hours, undefined);
  for (const a of [-2, 1.5, '3', 1e7, null]) assert.equal(parseHit({ t: 'view', p: '/', l: 1, a }).hours, undefined, String(a));
});

test('ageDays counts calendar days in the stats time zone', () => {
  const now = new Date('2026-10-10T01:00:00Z');
  assert.equal(ageDays(0, now), 0);
  assert.equal(ageDays(2, now), 1); // Oct 9, 23:00 UTC
  assert.equal(ageDays(-1, now), -1);
  assert.equal(ageDays(24 * 400, now), 31);
  // 6pm Oct 9 in Los Angeles, first visit 8am the same day there.
  assert.equal(ageDays(10, now, 'America/Los_Angeles'), 0);
});

test('a visitor keeps the age of their landing view', () => {
  const day = emptyDay();
  addHit(day, parseHit({ t: 'event', n: 'play', p: '/' }), who('a'));
  addHit(day, parseHit({ t: 'view', p: '/', l: 1 }), who('a', { age: 3 }));
  addHit(day, parseHit({ t: 'view', p: '/', l: 1 }), who('a', { age: 0 }));
  addHit(day, parseHit({ t: 'view', p: '/', l: 1 }), who('b'));
  assert.deepEqual(day.v, { a: [2, 1, 0, 3], b: [1, 0, 0] });
});

test('summarize tells new visitors from returning ones and follows each day\'s new ones', () => {
  const days = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05'];
  const visits = [
    // [day index, visitor, age]
    [0, 'n1', 0], [0, 'n2', 0], [0, 'n3', 0], [0, 'old', -1],
    [1, 'n1', 1], [1, 'm1', 0], [1, 'x', undefined],
    [2, 'n2', 2], [2, 'm1', 1],
    [3, 'n1', 3],
    [4, 'n3', 4], // today: still counting, not a return day
  ];
  const recs = days.map(() => emptyDay());
  for (const [i, id, age] of visits) addHit(recs[i], parseHit({ t: 'view', p: '/', l: 1 }), who(id, { age }));
  const s = summarize(days.map((d, i) => [d, recs[i]]));
  assert.deepEqual(s.daily.map((d) => [d.fresh, d.back]), [[3, 1], [1, 1], [0, 2], [0, 1], [0, 1]]);
  assert.equal(s.totals.fresh, 4);
  assert.equal(s.totals.back, 6);
  assert.deepEqual(s.retention.cohorts.map((c) => [c.day, c.size, c.back.slice(0, 4)]), [
    ['2026-10-01', 3, [1, 1, 1, null]],
    ['2026-10-02', 1, [1, 0, null, null]],
    ['2026-10-03', 0, [0, null, null, null]],
    ['2026-10-04', 0, [null, null, null, null]],
  ]);
  assert.deepEqual(s.retention.rates[1], { back: 2, of: 4 });
  assert.equal(s.retention.rates[7], null);
});

test('watch lengths add up into minute bins by cut, ended or not', () => {
  const watch = (min) => parseHit({ t: 'event', n: 'watch', p: '/', d: { comp: 'PL', cut: min.split(':')[0], min } });
  assert.deepEqual(watch('short:3:1').props, { comp: 'PL', cut: 'short', min: 'short:3:1' });
  const d1 = emptyDay();
  const d2 = emptyDay();
  for (const m of ['short:3:1', 'short:3:0', 'short:0:0', 'extended:12:1']) addHit(d1, watch(m), who('a'));
  for (const m of ['short:3:1', 'condensed:5:0', 'extended:20:1', 'extended:95:0']) addHit(d2, watch(m), who('b'));
  // Not ours: skipped, not counted anywhere.
  addHit(d2, parseHit({ t: 'event', n: 'watch', p: '/', d: { min: 'other:3:1' } }), who('b'));
  addHit(d2, parseHit({ t: 'event', n: 'watch', p: '/', d: { min: 'short:-1:1' } }), who('b'));

  const { watch: w } = summarize([['2026-10-16', d1], ['2026-10-17', d2]]);
  assert.equal(w.max, WATCH_MAX);
  assert.equal(w.bins.length, WATCH_MAX + 1);
  assert.deepEqual(w.bins[0], { short: [1, 0], extended: [0, 0], condensed: [0, 0] });
  assert.deepEqual(w.bins[3], { short: [3, 2], extended: [0, 0], condensed: [0, 0] });
  assert.deepEqual(w.bins[5].condensed, [1, 0]);
  assert.deepEqual(w.bins[12].extended, [1, 1]);
  // 20 minutes and over share the last bin.
  assert.deepEqual(w.bins[WATCH_MAX].extended, [2, 1]);
  const total = w.bins.reduce((t, b) => t + b.short[0] + b.extended[0] + b.condensed[0], 0);
  assert.equal(total, 8);
});

test('no watches yet gives empty bins', () => {
  const { watch: w } = summarize([['2026-10-17', null]]);
  assert.ok(w.bins.every((b) => b.short[0] + b.extended[0] + b.condensed[0] === 0));
});

test('landing views carry their campaign', () => {
  assert.equal(parseHit({ t: 'view', p: '/', l: 1, c: 'youtube/test-1/hook-a' }).camp, 'youtube/test-1/hook-a');
  assert.equal(parseHit({ t: 'view', p: '/', l: 1, c: 'google-ads' }).camp, 'google-ads');
  assert.equal(parseHit({ t: 'view', p: '/', c: 'youtube' }).camp, undefined);
  for (const c of ['YouTube', 'a/b/c/d', 'x'.repeat(31), '<b>', '', 3]) assert.equal(parseHit({ t: 'view', p: '/', l: 1, c }).camp, undefined, String(c));
});

test('summarize follows each campaign\'s visitors, new and returning', () => {
  const d1 = emptyDay();
  addHit(d1, parseHit({ t: 'view', p: '/', l: 1, c: 'youtube/test-1/hook-a' }), who('a', { age: 0 }));
  addHit(d1, parseHit({ t: 'event', n: 'video', p: '/', d: { cut: 'short' } }), who('a'));
  addHit(d1, parseHit({ t: 'event', n: 'video', p: '/', d: { cut: 'short' } }), who('a'));
  addHit(d1, parseHit({ t: 'view', p: '/', l: 1, c: 'youtube/test-1/hook-a' }), who('a'));
  addHit(d1, parseHit({ t: 'view', p: '/', l: 1, c: 'youtube/test-1/hook-b' }), who('b', { age: 0 }));
  addHit(d1, parseHit({ t: 'view', p: '/', l: 1 }), who('c', { age: 0 }));
  assert.deepEqual(d1.camps, { 'youtube/test-1/hook-a': 2, 'youtube/test-1/hook-b': 1 });
  assert.deepEqual(d1.vc, { a: 'youtube/test-1/hook-a', b: 'youtube/test-1/hook-b' });
  // A day saved before campaigns were counted.
  const d2 = { ...emptyDay(), camps: undefined, vc: undefined };
  addHit(d2, parseHit({ t: 'view', p: '/', l: 1, c: 'youtube/test-1/hook-a' }), who('a2', { age: 1 }));

  const s = summarize([['2026-10-07', d1], ['2026-10-08', d2]]);
  assert.deepEqual(s.campaigns, [
    { tag: 'youtube/test-1/hook-a', landings: 3, visitors: 2, fresh: 1, back: 1, watchers: 1, videos: 2 },
    { tag: 'youtube/test-1/hook-b', landings: 1, visitors: 1, fresh: 1, back: 0, watchers: 0, videos: 0 },
  ]);
});

test('embed reports carry the visitor\'s network country with the channel', async () => {
  const { withCountry } = await import('../netlify/lib/analytics.mjs');
  const refused = parseHit({ t: 'event', n: 'refused', p: '/', d: { ch: 'UC6UL29enLNe4mqwTfAyeNuw', code: '150' } });
  assert.deepEqual(withCountry(refused, 'TH').props, { code: '150', k: 'TH:UC6UL29enLNe4mqwTfAyeNuw' });
  assert.equal(withCountry(refused, null).props.k, '??:UC6UL29enLNe4mqwTfAyeNuw');
  const watch = parseHit({ t: 'event', n: 'watch', p: '/', d: { comp: 'BL1', cut: 'short', min: 'short:3:1', ch: 'UC6UL29enLNe4mqwTfAyeNuw' } });
  assert.deepEqual(withCountry(watch, 'DE').props, { comp: 'BL1', cut: 'short', min: 'short:3:1', k: 'DE:UC6UL29enLNe4mqwTfAyeNuw' });
  // Events without a channel are left as they are.
  const play = parseHit({ t: 'event', n: 'play', p: '/', d: { from: 'all' } });
  assert.equal(withCountry(play, 'DE'), play);
  // Every country and channel survives the summary (other lists keep their top 30).
  const day = emptyDay();
  for (let i = 0; i < 40; i++) addHit(day, withCountry(refused, ['DE', 'TH', 'GR', 'ET', 'NO'][i % 5]), who(`r${i}`));
  const s = summarize([['2026-12-29', day]]);
  assert.equal(s.events.refused.n, 40);
  assert.deepEqual(new Set(s.events.refused.by.k.map(([k]) => k.split(':')[0])), new Set(['DE', 'TH', 'GR', 'ET', 'NO']));
});

test('eval:visitors suggests blocks and lifts from visitors\' reports', async () => {
  const { embedReports } = await import('../eval/visitor-embeds.mjs');
  const s = { events: { refused: { by: { k: [['TH:UCx', 3], ['DE:UCy', 1]] } }, watch: { by: { k: [['AT:UCy', 4], ['TH:UCz', 2]] } } } };
  const rows = embedReports(s, { UCy: ['AT', 'DE'] }, 2);
  const by = Object.fromEntries(rows.map((r) => [`${r.cc}:${r.ch}`, r.suggest]));
  assert.deepEqual(by, { 'TH:UCx': 'block', 'DE:UCy': '', 'AT:UCy': 'lift', 'TH:UCz': '' });
});
