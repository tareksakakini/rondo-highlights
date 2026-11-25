#!/usr/bin/env node
// Per-game test results for the "Highlight Selection Test Results" doc: for every country,
// league and cut with listed sources, each game tested and the video the selection plays.
//
//   npm run eval:details                     # markdown tables, one per measured row
//   npm run eval:details -- --json           # the same rows as JSON
//
// Columns: home, away, season, matchday, date (kickoff, UTC), result (correct / fallback /
// wrong / none), video link, title, length, commentary, language, hours online after kickoff,
// chapters (Y/N: the site can auto-condense it; "Not read yet" where YouTube rate-limited the read).

import { loadCorpus, evalComps, corpusFile, readJson, dataBranchFile } from './lib/corpus.mjs';
import { COUNTRIES as SERVED, slotsFor } from '../scripts/sources.mjs';
import { selectRegistry } from './lib/select.mjs';
import { labelIndex } from './lib/labels.mjs';
import { isExcludedMatch } from '../scripts/lib/excluded.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const COUNTRIES = String(args.countries ?? SERVED.join(',')).split(',');
const COUNTRY = { US: 'United States', DE: 'Germany', GB: 'United Kingdom', CA: 'Canada', FR: 'France', ES: 'Spain', IT: 'Italy', MX: 'Mexico' };
const LANG = { en: 'English', es: 'Spanish', de: 'German', fr: 'French', it: 'Italian', pt: 'Portuguese', nl: 'Dutch', sv: 'Swedish', da: 'Danish', tr: 'Turkish', ro: 'Romanian', hr: 'Croatian', sk: 'Slovak', sl: 'Slovenian' };

const corpus = loadCorpus();
const labels = labelIndex();
const sel = selectRegistry(corpus.fixtures, corpus.uploads, { channelTitles: corpus.channels });
const from = Math.max(...Object.values(corpus.channels).map((c) => Date.parse(c.since)).filter(Number.isFinite));
const to = Math.min(...Object.values(corpus.channels).map((c) => Date.parse(c.readAt)).filter(Number.isFinite)) - 3 * 86400e3;

const chaptersRead = { ...JSON.parse(dataBranchFile('cache/chapters.json') ?? '{}'), ...readJson(corpusFile('chapters-read.json'), {}) };
const sections = [];
for (const cc of COUNTRIES) {
  for (const comp of evalComps()) {
    if (!slotsFor(comp.code, cc)) continue;
    for (const cut of ['extended', 'short']) {
      const games = (corpus.fixtures.get(comp.code) ?? [])
        .filter((f) => f.status === 'FINISHED' && !isExcludedMatch(f) && Date.parse(f.utcDate) >= from && Date.parse(f.utcDate) <= to)
        .sort((a, b) => a.utcDate.localeCompare(b.utcDate) || a.homeTeam.name.localeCompare(b.homeTeam.name));
      const rows = games.map((f) => {
        const pick = sel.pick(comp.code, f.id, cc, cut, cut === 'short' ? corpus.condensed : null);
        const ok = pick && labels.verdict(pick.h.videoId, `${comp.code}:${f.id}`)?.ok;
        const result = !pick ? 'No video' : !ok ? 'Wrong' : pick.condensed ? 'Correct: key moments' : pick.h.kind !== cut ? `Fallback: the ${pick.h.kind} cut` : 'Correct';
        const h = pick?.h;
        return {
          home: f.homeTeam.shortName ?? f.homeTeam.name, away: f.awayTeam.shortName ?? f.awayTeam.name,
          season: `${f.season?.startDate?.slice(0, 4) ?? '2026'}/${String(Number(f.season?.startDate?.slice(0, 4) ?? 2026) + 1).slice(2)}`,
          matchday: f.matchday ?? '', date: f.utcDate.slice(0, 10), result,
          url: h ? `https://www.youtube.com/watch?v=${h.videoId}` : '', title: h?.title ?? '',
          minutes: h ? (pick.condensed ? `${Math.round(corpus.condensed[h.videoId].s / 6) / 10}` : `${Math.round(h.durationSec / 6) / 10}`) : '',
          commentary: h ? (h.src?.commentary ? 'Y' : h.src ? 'N' : '?') : '', language: h ? (h.src?.commentary === false ? 'None' : LANG[h.src?.lang] ?? '') : '',
          hours_online: h ? Math.round((Date.parse(h.publishedAt) - Date.parse(f.utcDate)) / 3.6e5) / 10 : '',
          chapters: h ? (corpus.condensed[h.videoId] ? 'Y' : chaptersRead[h.videoId] || h.kind !== 'extended' ? 'N' : 'Not read yet') : '',
        };
      });
      sections.push({ country: COUNTRY[cc] ?? cc, league: comp.short, cut: cut === 'extended' ? 'Extended' : 'Short', rows });
    }
  }
}

if (args.json) { console.log(JSON.stringify(sections, null, 1)); }
else {
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/([[\]*_`<>])/g, '\\$1');
  for (const s of sections) {
    const correct = s.rows.filter((r) => r.result.startsWith('Correct')).length;
    console.log(`=== ${s.country} · ${s.league} · ${s.cut}\n`);
    console.log(`${s.rows.length} games tested, ${correct} with a correct ${s.cut.toLowerCase()} cut.\n`);
    console.log('| Home | Away | Season | MD | Date | Result | Video | Min | Commentary | Language | Online after kickoff (h) | Chapters |');
    console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of s.rows) console.log(`| ${esc(r.home)} | ${esc(r.away)} | ${r.season} | ${r.matchday} | ${r.date} | ${r.result} | ${r.url ? `[${esc(r.title)}](${r.url})` : ''} | ${r.minutes} | ${r.commentary} | ${r.language} | ${r.hours_online} | ${r.chapters} |`);
    console.log('');
  }
}
