import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchSource } from '../scripts/lib/registry.mjs';

const fixture = (id, home, away, utcDate, h, a) => ({ id, utcDate, status: 'FINISHED', homeTeam: { name: home }, awayTeam: { name: away }, score: { fullTime: { home: h, away: a } } });
const upload = (videoId, title, publishedAt) => ({ videoId, title, publishedAt, durationSec: 120, channelId: 'UC_lev', embeddable: true });

test('selfNamed: a club channel title that names only the opponent matches that club\'s fixture, title kept', () => {
  const s = { handle: '@bayerleverkusen', team: 'Bayer Leverkusen', cut: 'short', format: /\bHighlights\b/i, lang: 'en', commentary: true, selfNamed: true, aliases: { 'Bayer Leverkusen': ['werkself'] } };
  const fixtures = [fixture(1, 'Lech Poznan', 'Bayer Leverkusen', '2026-10-15T19:00:00Z', 0, 4), fixture(2, 'Bayer Leverkusen', 'Besiktas', '2026-12-10T20:00:00Z', 4, 0)];
  const found = matchSource('EL', s, fixtures, [
    upload('a', '4–0 at Lech Poznan | Highlights: Schick brace, Tillman and Maza score | Europa League', '2026-10-15T22:00:00Z'),
    upload('b', 'Highlights: Dominant Werkself beat Beşiktaş 4-0 | Goals: Moreira, Kofane, Quansah', '2026-12-10T23:00:00Z'),
  ]);
  assert.deepEqual([...found.keys()].sort(), [1, 2]);
  assert.equal(found.get(1)[0].title, '4–0 at Lech Poznan | Highlights: Schick brace, Tillman and Maza score | Europa League');
  // Without selfNamed the opponent-only title matches nothing.
  const plain = matchSource('EL', { ...s, selfNamed: false }, fixtures, [upload('a', '4–0 at Lech Poznan | Highlights: Schick brace', '2026-10-15T22:00:00Z')]);
  assert.equal(plain.size, 0);
});
