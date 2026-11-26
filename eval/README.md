# Selection eval

Measures how well a selector (the code that decides which YouTube videos are a match's
highlights) does, per competition and per visitor country, against a saved corpus and
hand-checked labels. Runs offline in about a second and never touches the live data.

## Pieces

| File | What it is |
|---|---|
| `corpus/uploads.jsonl.gz` | Every upload from the configured channels since the corpus start whose title names a team or looks like highlights, with length, embeddability and country restrictions |
| `corpus/fixtures.json.gz` | Raw fixtures as football-data and Highlightly gave them |
| `corpus/channels.json` | Per channel: id, title, from when its uploads are complete |
| `corpus/condensed.json.gz` | Key moments per extended cut (for auto-condense coverage) |
| `labels.jsonl` | What each video is; format in `lib/labels.mjs` |
| `out/baseline.json` | Per match and country, what today's selector plays (for `--against`) |

## Commands

```bash
npm run eval                                  # table for the US and Germany
npm run eval -- --countries=US,DE,GB --list=wrong
npm run eval -- --selector=v2 --against=baseline --gate   # fails if any pick got worse
npm run eval:snapshot                         # add new uploads (incremental, ~50-150 units)
npm run eval:snapshot -- --handles=@SomeChannel   # also read a candidate channel
npm run eval:review                           # unlabelled selected videos, grouped by title pattern
npm run eval:review -- --ok=g1a2b3 --bad=g4c5d6:interview
npm run eval:mine                             # known-bad videos from the data branch's history
npm run eval:sources -- --comp=PL --country=US   # per listed source: coverage, embedding, length
npm run eval:export                           # the scorecard table: one row per country, league and cut
npm run eval:chapters                         # read chapters of listed extended cuts (YouTube rate-limits after ~25-150 pages)
npm run eval:embed -- --country=US            # selected videos to test-play on the site (3 per untested channel)
```

## The scorecard and the rules doc

Two views, both keyed by country, league and cut:

- [Highlight Selection Scorecard](https://claude.ai/artifact/DeAVe1GMaeZsoE3pqWTUhS) (a spreadsheet, one row per
  country, league and cut, for all 249 countries): per row, games
  tested, games with a correct highlight, and those highlights' average length, median time online
  after kickoff, commentary languages and chapters (auto-condense). Rows without listed sources
  keep their keys with empty values.
- [Highlight Selection Rules](https://claude.ai/artifact/3796RnskxsoU7mLPvR5fMx): the selection
  per row, sources in rank order with their title formats.

After a change to `scripts/sources.mjs`, run `npm run eval:export`, upload
`eval/dashboard/selection.csv` to the scorecard spreadsheet as an asset and import it as a new sheet
(then delete the old one), and update the rules doc. A league's own channel, or any channel that
refused embeds somewhere, counts as refusing in a country until it is test-played there.
The spreadsheet's "About the numbers" tab explains how far to trust each column (labels by title,
presumed embedding, untested league channels); keep it in step by hand when the method changes.
Per row, the Caveats column comes from a source's `caveat` and from presumed-embedding channels.
`eval/dashboard/page.html` is a copy of the scorecard's page. The scorecard's "Not yet checked" column (and "Not read yet" in the test results doc) shows
checks that haven't run yet, such as chapter reads YouTube rate-limited; rerun `eval:chapters` later to clear them.

Embedding: YouTube's flags and region lists are in the corpus, but a channel can still refuse
to play in other sites (LALIGA in the US). `eval:embed` lists a few selected videos per channel;
run them with `eval/embed-check.browser.js` in the console of the live site, from that country,
and add the results to `embed-checks.jsonl`. Untested or refused channels show in the scorecard.

## Columns

`any` a cut plays in that country · `short` a real short cut plays · `short*` short or
auto-condensed · `ext` a real extended cut plays · `picks` what the site would play
(short slot + extended slot) · `labelled` / `wrong` labelled picks and the ones that
aren't highlights of that match · `pool✗` labelled-wrong videos anywhere in what plays
there · `missed` labelled highlights that play there but weren't selected.

## Limits (Phase 0)

- Recall is only measured against labelled positives, and so far only selected videos are
  labelled; the coverage columns are the practical recall measure until candidates that
  weren't selected get labels too.
- Country availability is YouTube's restriction lists plus `EMBED_BLOCKED`; embed refusals
  nobody has recorded yet are invisible here.
- The site's pick logic is mirrored in `lib/picks.mjs` (from `src/lib/format.ts`); keep them in step.
- The snapshot shares the YouTube key's daily quota with the live refresh: keep `--budget` modest.
