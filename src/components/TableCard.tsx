import { useEffect, useRef, useState } from 'react';
import type { Competition, Match, PlayItem } from '../types';
import { TeamBadge } from './TeamBadge';
import { hasTable, matchTables, ordinal, windowRows, type MatchTables, type Row } from '../lib/table';

// The cards before and after a match (experimental, "Table cards" in Settings). Each is a
// short animation rather than a still:
//  - before: the table around the two teams comes in, their rows light up, then lift out of
//    it and settle side by side;
//  - after: the score, which then moves up as the table comes in at the old positions and
//    reshuffles to the new ones.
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

export function TableCard(p: Props) {
  const pre = p.mode === 'pre';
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
      {pre ? <Before {...p} /> : <After {...p} />}
      <button className="tc-skip" onClick={p.onSkip}>
        {pre ? 'Skip' : 'Next'}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 18 8.5-6L6 6zM16 6v12h2V6z" /></svg>
      </button>
      {p.timed && <div className="tc-timer" style={{ animationDuration: `${pre ? PRE_MS : POST_MS}ms` }} />}
    </div>
  );
}

const at = (rows: Row[], key: string) => rows.findIndex((r) => r.key === key);

/** Before: the table, then the two teams lifted out of it, side by side. */
function Before({ tables, match }: Props) {
  const step = useStep(PRE_STEPS);
  const table = tables.before!;
  const h = at(table, tables.home);
  const a = at(table, tables.away);
  const order = windowRows(table.length, [h, a]).map((i) => table[i]);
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
function After({ tables, match }: Props) {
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
