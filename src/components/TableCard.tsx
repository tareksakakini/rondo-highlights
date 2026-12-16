import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Competition, Match, PlayItem } from '../types';
import { TeamBadge, loadLargeCrest } from './TeamBadge';
import { PlayerVolume } from './Player';
import { hasTable, matchTables, ordinal, windowRows, type MatchTables, type Row } from '../lib/table';
import { holdAudio, playFile, preloadFile, type Cue } from '../lib/sfx';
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
// On the bars of the cards' music (133 bpm, a bar 1.8 s): the teams land on a downbeat at 3.6 s.
const PRE_STEPS = [0, 1800, 2700];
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
      (data) => {
        if (alive) setState({ uid: item.uid, loading: false, data });
        // The cards' big badges, ready before a card shows them.
        if (data) for (const t of [item.match.home, item.match.away]) loadLargeCrest(t.crest);
      },
      () => { if (alive) setState((s) => (s.uid === item.uid && s.data ? s : { uid: item.uid, loading: false, data: null })); },
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.uid, comps]);
  // The cards' sound, ready for when the first one comes.
  useEffect(() => {
    if (!item) return;
    for (const m of ['pre', 'post'] as const) preloadFile(CUE[m]);
  }, [item]);
  // The round files the next match needs, while this one plays (they're cached for good).
  useEffect(() => {
    if (!next) return;
    const comp = comps?.find((c) => c.code === next.comp.code);
    if (comp && hasTable(comp)) {
      matchTables(comp, next.match, next.roundLabel).then((data) => {
        if (data) for (const t of [next.match.home, next.match.away]) loadLargeCrest(t.crest);
      }, () => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.uid, comps]);
  return state;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A card's own clock, from when it appears: timeouts in card time, which stands still while the
 * viewer has the card paused (with its CSS animations and its sound, in TableCard).
 */
type Task = { at: number; fn: () => void; t?: ReturnType<typeof setTimeout> };
class CardClock {
  private ran = 0;
  private since: number | null = performance.now();
  private tasks = new Set<Task>();

  now() { return this.ran + (this.since == null ? 0 : performance.now() - this.since); }

  /** Call `fn` at `ms` of card time; returns a cancel. */
  at(ms: number, fn: () => void) {
    const task: Task = { at: ms, fn };
    this.tasks.add(task);
    this.arm(task);
    return () => { clearTimeout(task.t); this.tasks.delete(task); };
  }

  pause() {
    if (this.since == null) return;
    this.ran = this.now();
    this.since = null;
    this.tasks.forEach((t) => clearTimeout(t.t));
  }

  resume() {
    if (this.since != null) return;
    this.since = performance.now();
    this.tasks.forEach((t) => this.arm(t));
  }

  private arm(task: Task) {
    if (this.since == null) return;
    task.t = setTimeout(() => { this.tasks.delete(task); task.fn(); }, Math.max(0, task.at - this.now()));
  }
}

const Clock = createContext<CardClock>(new CardClock());

/** The step of the animation reached: one more at each of `at` (ms); the last one at once with reduced motion. */
function useStep(at: number[]) {
  const clock = useContext(Clock);
  const [step, setStep] = useState(() => (reducedMotion() ? at.length - 1 : 0));
  useEffect(() => {
    if (reducedMotion()) return;
    const cancels = at.slice(1).map((ms, i) => clock.at(ms, () => setStep(i + 1)));
    return () => cancels.forEach((c) => c());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return step;
}

/**
 * The cards' sound: "Epicness Trailer (Short Cut)" by NotProd (Pixabay, Pixabay Content
 * License), cut to each card's steps in public/sfx and sounding from the first frame. The first
 * card of each kind in a visit plays the full cut, the ones after a short one (one hit into the
 * track's ending). The track runs at 133 bpm, a bar every 1.8 s: PRE_STEPS sit on its bars.
 */
const CUE = { pre: '/sfx/table-pre.m4a', post: '/sfx/table-post.m4a' };
const CUE_SHORT = { pre: '/sfx/table-pre-short.m4a', post: '/sfx/table-post-short.m4a' };
/** Which match's card of each kind had the full cut this visit (by match, so a remount of the same card keeps it). */
const playedFull = new Map<'pre' | 'post', Match['id']>();
function cueFor(mode: 'pre' | 'post', match: Match['id']) {
  if (!playedFull.has(mode)) playedFull.set(mode, match);
  preloadFile(CUE_SHORT[mode]);
  return playedFull.get(mode) === match ? CUE[mode] : CUE_SHORT[mode];
}

/**
 * Play the card's sound from when it appears, stopping it when the card goes (or the sound is
 * turned off). Nothing with reduced motion: the card has no steps to follow then.
 */
function useCue(sound: boolean, mode: 'pre' | 'post', match: Match['id']) {
  const volume = useContext(PlayerVolume);
  const cue = useRef<Cue | null>(null);
  useEffect(() => {
    if (sound && !reducedMotion()) cue.current = playFile(volume(), cueFor(mode, match));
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
  /** Disable, in the corner: turn the cards off for good (Settings turns them back on), and move on. */
  onDisable: () => void;
}

type CardProps = Props & { sound: boolean };

const PLAY = 'M8 5v14l11-7z';
const PAUSE = 'M6 19h4V5H6v14zm8-14v14h4V5h-4z';
const SPEAKER = 'M3 10v4h4l5 5V5L7 10H3zm13.5 2A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06A9 9 0 0 0 14 3.23z';
const SPEAKER_OFF = 'M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zM19 12c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12a9 9 0 0 0-7-8.77v2.06A7 7 0 0 1 19 12zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a9 9 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z';

export function TableCard(p: Props) {
  const pre = p.mode === 'pre';
  const [sound, setSound] = usePersistentState('cardSound', true);
  const clock = useMemo(() => new CardClock(), []);
  const done = useRef(p.onDone);
  done.current = p.onDone;
  useEffect(() => {
    if (!p.timed) return;
    return clock.at(clock.now() + (pre ? PRE_MS : POST_MS), () => done.current());
  }, [p.timed, pre, clock]);

  // Pause, as on the YouTube player: a click on the card, Space or K, or the button bottom left.
  // The card's clock, its animations (rows, score, timer bar) and its sound all stand still.
  const [paused, setPaused] = useState(false);
  const [flash, setFlash] = useState<{ n: number; pause: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const pausedNow = useRef(paused);
  pausedNow.current = paused;
  const toggle = () => {
    const next = !pausedNow.current;
    pausedNow.current = next;
    setPaused(next);
    setFlash((f) => ({ n: (f?.n ?? 0) + 1, pause: next }));
  };
  const wasPaused = useRef(false);
  useEffect(() => {
    if (paused === wasPaused.current) return;
    wasPaused.current = paused;
    const anims = [...(root.current?.querySelectorAll('.tc-stage, .tc-kicker, .tc-timer') ?? [])]
      .flatMap((el) => el.getAnimations?.({ subtree: true }) ?? []);
    if (paused) {
      clock.pause();
      anims.forEach((a) => a.pause());
    } else {
      clock.resume();
      anims.forEach((a) => a.playState === 'paused' && a.play());
    }
    holdAudio(paused);
  }, [paused, clock]);
  useEffect(() => () => { if (wasPaused.current) holdAudio(false); }, []);
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== ' ' && e.key !== 'k' && e.key !== 'K') || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select, button, [contenteditable]')) return;
      e.preventDefault();
      toggleRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Clock.Provider value={clock}>
    <div ref={root} className={`table-card ${p.mode}${paused ? ' paused' : ''}`} role="group"
      aria-label={`${pre ? 'The table before' : 'The table after'} ${p.match.home.short} v ${p.match.away.short}`}
      onClick={(e) => { if (!(e.target as HTMLElement).closest('button, select, a')) toggle(); }}>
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
        <button className="tc-btn tc-disable" onClick={p.onDisable}
          title="Turn off table cards (back on any time in Settings)">Disable</button>
        <button className="tc-btn tc-skip" onClick={p.onSkip}>
          {pre ? 'Skip' : 'Next'}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 18 8.5-6L6 6zM16 6v12h2V6z" /></svg>
        </button>
      </div>
      <button className="tc-play" onClick={toggle} aria-label={paused ? 'Play (k)' : 'Pause (k)'} title={paused ? 'Play (k)' : 'Pause (k)'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paused ? PLAY : PAUSE} /></svg>
      </button>
      {flash && (
        <div key={flash.n} className="tc-flash" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d={flash.pause ? PAUSE : PLAY} /></svg>
        </div>
      )}
      {p.timed && <div className="tc-timer" style={{ animationDuration: `${pre ? PRE_MS : POST_MS}ms` }} />}
    </div>
    </Clock.Provider>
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
  useCue(sound, 'pre', match.id);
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
  useCue(sound, 'post', match.id);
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
