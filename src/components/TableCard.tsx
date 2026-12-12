import { useContext, useEffect, useRef, useState } from 'react';
import type { Competition, Match, PlayItem } from '../types';
import { TeamBadge } from './TeamBadge';
import { PlayerVolume } from './Player';
import { hasTable, matchTables, ordinal, windowRows, type MatchTables, type Row } from '../lib/table';
import { playCue, type Cue, type Synth } from '../lib/sfx';
import { usePersistentState } from '../lib/storage';

// The cards before and after a match (experimental, "Table cards" in Settings). Each is a
// short animation rather than a still:
//  - before: the table around the two teams comes in, their rows light up, then lift out of
//    it and settle side by side;
//  - after: the score, which then moves up as the table comes in at the old positions and
//    reshuffles to the new ones.
// Each has its sound (src/lib/sfx.ts), timed to the same steps, at the video's volume; the
// speaker button in the corner turns it off for good.
// They take the player's place while no video plays (YouTube's rules allow nothing over a
// playing embed), and scale with it: every size is in container units of the 16:9 frame.

/** How long each card stays up before the video (pre) or the next match (post) starts. */
export const PRE_MS = 7000;
export const POST_MS = 8000;
/** When each step of the animation starts. */
const PRE_STEPS = [0, 1900, 2800];
const POST_STEPS = [0, 1500, 3000];

export interface TablesState {
  uid: string | null;
  loading: boolean;
  data: MatchTables | null;
}

/** The tables for the item playing, loaded when it starts (and the next item's, ahead of time). */
export function useMatchTables(item: PlayItem | null, next: PlayItem | null, comps: Competition[] | undefined): TablesState {
  const [state, setState] = useState<TablesState>({ uid: null, loading: false, data: null });
  useEffect(() => {
    if (!item) return;
    const comp = comps?.find((c) => c.code === item.comp.code);
    if (!comp || !hasTable(comp)) { setState({ uid: item.uid, loading: false, data: null }); return; }
    let alive = true;
    setState((s) => (s.uid === item.uid && s.data ? s : { uid: item.uid, loading: true, data: null }));
    matchTables(comp, item.match, item.roundLabel).then(
      (data) => { if (alive) setState({ uid: item.uid, loading: false, data }); },
      () => { if (alive) setState((s) => (s.uid === item.uid && s.data ? s : { uid: item.uid, loading: false, data: null })); },
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.uid, comps]);
  // The round files the next match needs, while this one plays (they're cached for good).
  useEffect(() => {
    if (!next) return;
    const comp = comps?.find((c) => c.code === next.comp.code);
    if (comp && hasTable(comp)) matchTables(comp, next.match, next.roundLabel).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.uid, comps]);
  return state;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The step of the animation reached: one more at each of `at` (ms); the last one at once with reduced motion. */
function useStep(at: number[]) {
  const [step, setStep] = useState(() => (reducedMotion() ? at.length - 1 : 0));
  useEffect(() => {
    if (reducedMotion()) return;
    const timers = at.slice(1).map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return step;
}

/** A beat, one per `BEAT` s (about 126 bpm): the cues' hits fall on it. */
const BEAT = 0.475;

/**
 * The before card's sound, on its steps (PRE_STEPS, and the rows' CSS timings): the rows come
 * in over a beat, a riser into the two teams lighting up, a roll into the lift-out, a whoosh
 * to each side and a big landing.
 */
export const preCue = (rows: number) => (s: Synth) => {
  s.kick(0, 0.9);
  s.whoosh(0, 0.55, { from: 350, to: 3200, gain: 0.5 });
  for (let k = 1; k < 4; k++) s.kick(k * BEAT, 0.75);
  s.clap(BEAT, 0.45);
  s.clap(3 * BEAT, 0.45);
  for (let k = 0; k < 4; k++) s.hat(k * BEAT + BEAT / 2, 0.14);
  for (let i = 0; i < rows; i++) s.tok(0.26 + i * 0.06, 520 + i * 70, 0.3);
  // The two teams light up.
  s.riser(1.15, 0.75, 0.4);
  s.kick(1.9, 1);
  s.clap(1.9, 0.5);
  s.stab(1.9, [329.63, 415.3, 493.88, 659.25], 0.55, 0.42);
  s.crash(1.9, 0.25);
  // They lift out, one to each side, and land.
  [0, 0.11, 0.22, 0.32, 0.4].forEach((d, i) => s.clap(2.38 + d, 0.18 + i * 0.07));
  s.riser(2.3, 0.5, 0.35);
  s.whoosh(2.8, 0.75, { from: 2600, to: 450, gain: 0.45, pan: [0, -0.8] });
  s.whoosh(2.8, 0.75, { from: 2600, to: 450, gain: 0.45, pan: [0, 0.8] });
  s.impact(3.45, 1);
  s.stab(3.45, [220, 277.18, 329.63, 440, 554.37], 0.6, 1.4);
};

/**
 * The after card's sound (POST_STEPS): the crests slide in and the score lands on an impact,
 * a beat as the table comes in, a roll into the reshuffle, then a note per team (`moves`:
 * places gained, home first): up, down or level.
 */
export const postCue = (rows: number, moves: number[]) => (s: Synth) => {
  s.whoosh(0, 0.32, { from: 600, to: 3000, gain: 0.45, pan: [-0.9, -0.1] });
  s.whoosh(0, 0.32, { from: 600, to: 3000, gain: 0.45, pan: [0.9, 0.1] });
  s.impact(0.3, 1);
  s.stab(0.3, [261.63, 329.63, 392, 523.25], 0.6, 1.3);
  // The score moves up, the table comes in.
  s.whoosh(1.5, 0.6, { from: 450, to: 3200, gain: 0.45 });
  [0, 1, 2].forEach((k) => { s.kick(1.5 + k * BEAT, k ? 0.7 : 0.85); s.hat(1.5 + k * BEAT + BEAT / 2, 0.13); });
  s.clap(1.5 + BEAT, 0.4);
  for (let i = 0; i < rows; i++) s.tok(1.75 + i * 0.05, 520 + i * 60, 0.28);
  // The reshuffle.
  [0, 0.1, 0.19, 0.27, 0.34].forEach((d, i) => s.clap(2.6 + d, 0.18 + i * 0.07));
  s.kick(3, 1);
  s.clap(3, 0.5);
  s.whoosh(3, 0.85, { from: 900, to: 2800, gain: 0.45 });
  moves.forEach((d, i) => s.arp(3.5 + i * 0.22, d > 0 ? [659.25, 987.77] : d < 0 ? [659.25, 440] : [587.33, 587.33], 0.45));
};

/**
 * Play the card's sound from when it appears, stopping it when the card goes (or the sound is
 * turned off). Nothing with reduced motion: the card has no steps to follow then.
 */
function useCue(sound: boolean, build: (s: Synth) => void) {
  const volume = useContext(PlayerVolume);
  const cue = useRef<Cue | null>(null);
  useEffect(() => {
    if (sound && !reducedMotion()) cue.current = playCue(volume(), build);
    return () => { cue.current?.stop(); cue.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!sound) { cue.current?.stop(); cue.current = null; }
  }, [sound]);
}

/**
 * Where each row sits (in cqh from the top of the frame), rows of `order` in that order: one
 * row height apart, with half a row more where the positions jump, centred in [top, bottom].
 */
function slots(order: Row[], rank: (r: Row) => number, top: number, bottom: number, max: number) {
  const n = order.length;
  const row = Math.min(max, (bottom - top) * 0.9 / n);
  const ys: number[] = [];
  let y = 0;
  order.forEach((r, i) => {
    if (i > 0 && rank(r) !== rank(order[i - 1]) + 1) y += row * 0.5;
    ys.push(y);
    y += row;
  });
  const start = top + (bottom - top - y) / 2;
  return { row, at: new Map(order.map((r, i) => [r.key, start + ys[i]])) };
}

interface Props {
  mode: 'pre' | 'post';
  tables: MatchTables;
  match: Match;
  comp: { name: string; color: string };
  /** Calls onDone when its time is up; otherwise it stays (autoplay off, after a match). */
  timed: boolean;
  onDone: () => void;
  /** The button in the corner: Skip before a match, Next after one. */
  onSkip: () => void;
}

type CardProps = Props & { sound: boolean };

const SPEAKER = 'M3 10v4h4l5 5V5L7 10H3zm13.5 2A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06A9 9 0 0 0 14 3.23z';
const SPEAKER_OFF = 'M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zM19 12c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12a9 9 0 0 0-7-8.77v2.06A7 7 0 0 1 19 12zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a9 9 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z';

export function TableCard(p: Props) {
  const pre = p.mode === 'pre';
  const [sound, setSound] = usePersistentState('cardSound', true);
  const done = useRef(p.onDone);
  done.current = p.onDone;
  useEffect(() => {
    if (!p.timed) return;
    const t = setTimeout(() => done.current(), pre ? PRE_MS : POST_MS);
    return () => clearTimeout(t);
  }, [p.timed, pre]);
  return (
    <div className={`table-card ${p.mode}`} role="group"
      aria-label={`${pre ? 'The table before' : 'The table after'} ${p.match.home.short} v ${p.match.away.short}`}>
      <div className="tc-kicker">
        <i className="comp-dot" style={{ background: p.comp.color }} />
        <span>{p.comp.name} · {p.tables.roundLabel}</span>
      </div>
      {pre ? <Before {...p} sound={sound} /> : <After {...p} sound={sound} />}
      <div className="tc-tools">
        <button className="tc-btn tc-sound" onClick={() => setSound(!sound)} aria-pressed={sound}
          aria-label={sound ? 'Turn off the cards\' sound' : 'Turn on the cards\' sound'} title={sound ? 'Sound on' : 'Sound off'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={sound ? SPEAKER : SPEAKER_OFF} /></svg>
        </button>
        <button className="tc-btn tc-skip" onClick={p.onSkip}>
          {pre ? 'Skip' : 'Next'}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 18 8.5-6L6 6zM16 6v12h2V6z" /></svg>
        </button>
      </div>
      {p.timed && <div className="tc-timer" style={{ animationDuration: `${pre ? PRE_MS : POST_MS}ms` }} />}
    </div>
  );
}

const at = (rows: Row[], key: string) => rows.findIndex((r) => r.key === key);

/** Before: the table, then the two teams lifted out of it, side by side. */
function Before({ tables, match, sound }: CardProps) {
  const step = useStep(PRE_STEPS);
  const table = tables.before!;
  const h = at(table, tables.home);
  const a = at(table, tables.away);
  const order = windowRows(table.length, [h, a]).map((i) => table[i]);
  useCue(sound, preCue(order.length));
  const { row, at: y } = slots(order, (r) => at(table, r.key), 12, 98, 10);
  return (
    <div className={`tc-stage s${step}`}>
      {order.map((r, i) => {
        const side = r.key === tables.home ? 'home' : r.key === tables.away ? 'away' : null;
        const out = side != null && step >= 2;
        const team = side === 'home' ? match.home : side === 'away' ? match.away : r.team;
        const pos = at(table, r.key) + 1;
        return (
          <div key={r.key} className={`tc-row${side ? ` mine ${side}` : ''}${out ? ' out' : ''}`}
            style={{ ...(out ? {} : { top: `${y.get(r.key)}cqh`, height: `${row}cqh` }), '--rh': `${row}cqh`, '--d': `${i * 60}ms` } as Record<string, string>}>
            <div className="tc-line">
              <span className="c-pos">{pos}</span>
              <TeamBadge team={team} size={32} />
              <span className="c-name">{team.short}</span>
              <b className="c-pts">{r.pts}</b>
            </div>
            {side && (
              <div className="tc-big">
                <TeamBadge team={team} size={96} />
                <span className="tc-big-name">{team.short}</span>
                <span className="tc-big-pos">{ordinal(pos)}</span>
                <span className="tc-big-pts">{r.pts} pts</span>
              </div>
            )}
          </div>
        );
      })}
      <span className="tc-vs" aria-hidden="true">v</span>
    </div>
  );
}

/** After: the score, then the table moving from where they stood to where they stand now. */
function After({ tables, match, sound }: CardProps) {
  const step = useStep(POST_STEPS);
  const from = tables.before!;
  const to = tables.after!;
  const moved = step >= 2;
  const shown = moved ? to : from;
  const keys = [tables.home, tables.away];
  const hb = at(from, keys[0]);
  const ab = at(from, keys[1]);
  const ha = at(to, keys[0]);
  const aa = at(to, keys[1]);
  // Around both teams, before and after; each row keeps its element so it can slide.
  const visible = new Set([
    ...windowRows(from.length, [hb, ab, ha, aa], 9).map((i) => from[i].key),
    ...windowRows(to.length, [hb, ab, ha, aa], 9).map((i) => to[i].key),
  ]);
  const order = shown.filter((r) => visible.has(r.key));
  const { row, at: y } = slots(order, (r) => at(shown, r.key), 24, 100, 9);
  useCue(sound, postCue(order.length, [hb - ha, ab - aa]));
  return (
    <div className={`tc-stage s${step}`}>
      <div className="tc-score">
        <span className="tc-score-team home"><TeamBadge team={match.home} size={96} /></span>
        <span className="tc-goals">
          <b>{match.score.home ?? '–'}</b><i>–</i><b>{match.score.away ?? '–'}</b>
        </span>
        <span className="tc-score-team away"><TeamBadge team={match.away} size={96} /></span>
      </div>
      {step >= 1 && from.filter((r) => visible.has(r.key)).map((r0, i) => {
        const r = shown.find((x) => x.key === r0.key)!;
        const mine = keys.includes(r.key);
        const d = at(from, r.key) - at(to, r.key);
        return (
          <div key={r.key} className={`tc-row${mine ? ' mine' : ''}`}
            style={{ top: `${y.get(r.key)}cqh`, height: `${row}cqh`, '--rh': `${row}cqh`, '--d': `${i * 50}ms` } as Record<string, string>}>
            <div className="tc-line">
              <span className="c-pos" key={`p${moved}`}>{at(shown, r.key) + 1}</span>
              <TeamBadge team={r.team} size={32} />
              <span className="c-name">{r.team.short}</span>
              <b className="c-pts" key={`n${moved}`}>{r.pts}</b>
              <span className="c-move">
                {mine && moved && <i className={d > 0 ? 'up' : d < 0 ? 'down' : 'same'}>{d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '='}</i>}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
