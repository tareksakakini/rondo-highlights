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
npm run eval:export -- --run=<id> --label="..."  # record a run for the scorecard dashboard
```

## The scorecard dashboard

[Highlight Selection Scorecard](https://claude.ai/artifact/DUENbDSahGvh8Fmwatf1hp) tracks every run:
latest numbers against the run before, run-by-run charts, the competition × country grid, the
listed sources, the wrong videos still live and the run log. To record a run after a change:

```bash
npm run eval:export -- --run=2026-12-01-a --label="La Liga · US on listed sources" --note="What changed, in a sentence"
```

That rewrites `eval/dashboard/{runs,runlog,issues,sources}.json` (a run id replaces its own rows).
Then upload the four files to the dashboard as assets and point its four datasets (`runs`,
`runlog`, `issues`, `sources`) at the new `/_blob/<id>` URLs with a fresh `updated` date.
`eval/dashboard/page.html` is a copy of the page as stored in the dashboard.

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
