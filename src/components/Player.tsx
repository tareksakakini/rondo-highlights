import { createContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { loadYouTubeApi, type YTPlayer } from '../lib/youtube';
import { FADE_IN_MS, FADE_OUT_MS, LEAD_SEC, momentAt, type Moment } from '../lib/moments';
import type { Progress } from '../lib/watched';

const PLAYING = 1;

/**
 * The player's volume (0-1, 0 when muted) for what takes its place (the table cards' sound
 * follows the video's).
 */
export const PlayerVolume = createContext<() => number>(() => 1);

/** What a watch is reported with (onWatched): the competition and cut that played. */
export type WatchTag = Record<string, string>;

interface Props {
  videoId: string | null;
  /** changes whenever playback (re)starts, so the same video can be replayed */
  seq: number;
  label: string;
  /** Condensed cut: play only these [start, end] ranges, in order (experimental). */
  moments?: Moment[] | null;
  /** Which moment is playing; null when the video plays in full (no moments, or the viewer scrubbed away). */
  onMoment?: (index: number | null) => void;
  onEnded: () => void;
  onError: (code: number) => void;
  onClose: () => void;
  /** The mini player's Next (shown on phones, where the mini player is the bar under the pinned video). */
  onNext?: () => void;
  /** Keep it in the mini player (narrow screens, while browsing the matches). */
  docked?: boolean;
  /** What the mini player's Expand does; by default, scroll back to the full player. */
  onExpand?: () => void;
  /** Handed back with onWatched for the video loaded with it. */
  tag?: WatchTag | null;
  /**
   * Once per video load, when it stops being watched (the viewer moved on or closed it,
   * it ended, or the page went away): the seconds it actually played, pauses and
   * buffering left out, and whether it played to the end.
   */
  onWatched?: (seconds: number, ended: boolean, tag: WatchTag) => void;
  /**
   * How far the video loaded with `tag` has got: every couple of seconds while it plays,
   * when it pauses, and when it stops being watched (as onWatched; also the last report).
   */
  onProgress?: (p: Progress, tag: WatchTag) => void;
  /**
   * Our own full screen: the player covers the page (and takes the screen's full screen where
   * the browser lets a page have it). YouTube's own button is hidden: on an iPhone it opens the
   * system video player, which closes at the end of every video and stops the queue there.
   */
  full?: boolean;
  onFull?: (on: boolean) => void;
  /**
   * Keep the video from loading (it pauses if one is playing) while `cover` takes the
   * player's place: the table cards before and after a match. Nothing is ever put over a
   * playing video. When it's lifted, the video loads as usual.
   */
  hold?: boolean;
  cover?: ReactNode;
}

interface Watch {
  /** time spent playing so far, not counting the stretch in progress */
  ms: number;
  /** when the stretch in progress started playing; null while not playing */
  since: number | null;
  /** the video loaded with it; null once it's unloaded (onProgress stops) */
  tag: WatchTag | null;
  /** onWatched has had it (the stats get one report per load); progress goes on */
  done: boolean;
}

/** Phones and tablets: leaving the tab pauses an embed, so it ends the watch. */
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

interface Run {
  moments: Moment[] | null;
  idx: number;
  /** the viewer scrubbed outside the moments: stop steering and play the video as is */
  free: boolean;
  /** a jump between moments is in progress */
  busy: boolean;
  lastT: number;
  /** ignore time jumps until then (our own seeks, video start) */
  settleUntil: number;
  /** volume to restore if a fade is interrupted */
  base: number | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Inside a tap or key press (or just after one); true where the browser can't tell. */
const inGesture = () => (navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true;

/** How long a newly loaded video has to start before we say it's waiting for a tap. */
const STALL_MS = 2500;

/**
 * Leave the screen's full screen if the player holds it. With nothing left to play the player
 * gets hidden, and a hidden full-screen element still covers the page and swallows every click.
 */
const leaveFullscreen = (el: HTMLElement | null) => {
  const fs = document.fullscreenElement;
  if (fs && el && (el === fs || el.contains(fs))) document.exitFullscreen().catch(() => {});
};

/**
 * YouTube IFrame player with a "mini player" mode: when the page scrolls the
 * player out of view it docks (bottom-right on desktop, top on phones) so it
 * stays visible — YouTube's embed policy requires the player to be visible
 * (>= 50%, >= 200x200) before we auto-play the next video.
 *
 * With `moments`, it plays a condensed cut: it starts at the first moment, and as
 * each one ends it fades the sound out, seeks to the next and fades back in. If the
 * viewer scrubs to somewhere between moments, it stops steering for that video.
 */
export function Player({ videoId, seq, label, moments = null, onMoment, onEnded, onError, onClose, onNext, docked = false, onExpand, tag = null, onWatched, onProgress, full = false, onFull, hold = false, cover = null }: Props) {
  const slotRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const ready = useRef(false);
  const pending = useRef<{ id: string | null; moments: Moment[] | null; tag: WatchTag | null }>({ id: videoId, moments, tag });
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const cb = useRef({ onEnded, onError, onMoment, onWatched, onProgress, onFull });
  cb.current = { onEnded, onError, onMoment, onWatched, onProgress, onFull };
  const watch = useRef<Watch>({ ms: 0, since: null, tag: null, done: true }); // nothing loaded
  const gen = useRef(0);
  const run = useRef<Run>({ moments: null, idx: 0, free: false, busy: false, lastT: 0, settleUntil: 0, base: null });
  const [scrolledAway, setScrolledAway] = useState(false);
  const mini = !full && (docked || scrolledAway);
  const [apiError, setApiError] = useState<string | null>(null);
  /** The video loaded but hasn't started (the browser wants a tap on play). */
  const [stalled, setStalled] = useState(false);
  /** Full screen on a phone on its side with Safari's bars still showing (a swipe up hides them). */
  const [bars, setBars] = useState(false);
  /** The video loaded has played at all. */
  const started = useRef(false);
  /** The embed has played a video: iOS lets it start the next ones without a tap. */
  const unlocked = useRef(false);
  /**
   * A muted start made only to unlock the embed, behind a card (see load): the load it belongs
   * to, and whether the player was muted before, for when it's paused.
   */
  const priming = useRef<{ g: number; id: string; wasMuted: boolean } | null>(null);

  /** Where the video loaded is (onProgress), while it's still the one loaded. */
  const report = (ended: boolean) => {
    const w = watch.current;
    const p = player.current;
    if (!w.tag || !p) return;
    const played = (w.ms + (w.since != null ? performance.now() - w.since : 0)) / 1000;
    let pos = 0;
    let dur = 0;
    try { pos = p.getCurrentTime() || 0; dur = p.getDuration() || 0; } catch { /* not ready */ }
    cb.current.onProgress?.({ played, pos, dur, ended }, w.tag);
  };

  /**
   * The watch of the video loaded ends here for the stats: report how long it played, once
   * (onWatched). Its progress is reported again too, and keeps being reported while it
   * stays loaded (a phone tab that comes back, say).
   */
  const flush = (ended: boolean) => {
    const w = watch.current;
    report(ended);
    if (w.done) return;
    w.done = true;
    const ms = w.ms + (w.since != null ? performance.now() - w.since : 0);
    if (w.tag && ms >= 1000) cb.current.onWatched?.(ms / 1000, ended, w.tag);
  };
  const NONE: Watch = { ms: 0, since: null, tag: null, done: true };

  const load = () => {
    const p = player.current;
    const { id, moments: m } = pending.current;
    if (!p || !ready.current) return;
    flush(false);
    const prev = priming.current;
    priming.current = null;
    gen.current++;
    const r = run.current;
    if (r.base != null) { p.setVolume(r.base); r.base = null; }
    setStalled(false);
    started.current = false;
    if (holdRef.current) {
      // A card is up: stop what was playing, but stay in full screen (the video comes next).
      watch.current = { ...NONE };
      run.current = { ...run.current, moments: null };
      if (id && !unlocked.current && (prev?.id === id || inGesture())) {
        // iOS Safari plays a video with sound only if it starts inside a tap, and the card
        // takes the tap that started the first match: the video would load seconds later and
        // wait for another tap. So start it now, muted and behind the card, and pause it as
        // soon as it plays (onStateChange): once an embed has played, it can start later
        // videos on its own, as it does for every match after the first. (Loaded again while
        // it starts: let it carry on, and keep the viewer's mute from before ours.)
        priming.current = { g: gen.current, id, wasMuted: prev ? prev.wasMuted : p.isMuted() };
        if (prev?.id === id) return;
        p.mute();
        p.loadVideoById(id);
        return;
      }
      if (prev && !prev.wasMuted) p.unMute();
      try { p.pauseVideo(); } catch { /* nothing loaded yet */ }
      return;
    }
    if (prev && !prev.wasMuted) p.unMute();
    if (!id) {
      watch.current = { ...NONE };
      p.pauseVideo();
      leaveFullscreen(shellRef.current);
      cb.current.onFull?.(false);
      return;
    }
    watch.current = { ms: 0, since: null, tag: pending.current.tag, done: false };
    const steer = m?.length ? m : null;
    run.current = { moments: steer, idx: 0, free: false, busy: false, lastT: steer ? steer[0][0] : 0, settleUntil: performance.now() + 4000, base: null };
    p.loadVideoById(steer ? { videoId: id, startSeconds: steer[0][0] } : id);
    cb.current.onMoment?.(steer ? 0 : null);
    const g = gen.current;
    setTimeout(() => {
      // Still waiting to start (unstarted, cued, or stuck buffering when the browser won't play it).
      if (g === gen.current && !started.current) setStalled(true);
    }, STALL_MS);
  };

  // Create the player once.
  useEffect(() => {
    let cancelled = false;
    const shell = shellRef.current;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        // Mount into a fresh child: the API replaces its target element with an iframe.
        const target = document.createElement('div');
        hostRef.current.replaceChildren(target);
        player.current = new YT.Player(target, {
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, fs: 0, origin: window.location.origin },
          events: {
            onReady: () => {
              ready.current = true;
              load();
            },
            onStateChange: (e: { data: number }) => {
              const w = watch.current;
              if (w.tag) {
                if (e.data === YT.PlayerState.PLAYING) w.since ??= performance.now();
                else if (w.since != null) { w.ms += performance.now() - w.since; w.since = null; }
                if (e.data === YT.PlayerState.PAUSED) report(false);
              }
              const pr = priming.current;
              if (pr) {
                // The unlocking start (load): pause it behind the card and give the sound back.
                if (e.data === YT.PlayerState.PLAYING && pr.g === gen.current && player.current) {
                  player.current.pauseVideo();
                  if (!pr.wasMuted) player.current.unMute();
                  priming.current = null;
                  unlocked.current = true;
                }
                return;
              }
              if (e.data === YT.PlayerState.PLAYING) { started.current = true; unlocked.current = true; setStalled(false); }
              if (e.data === YT.PlayerState.ENDED) {
                flush(true);
                cb.current.onEnded();
              }
            },
            onError: (e: { data: number }) => cb.current.onError(e.data),
          },
        });
      })
      .catch((e: Error) => setApiError(e.message));
    return () => {
      cancelled = true;
      flush(false);
      watch.current = { ...NONE };
      leaveFullscreen(shell);
      player.current?.destroy();
      player.current = null;
      hostRef.current?.replaceChildren();
      ready.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load a new video whenever the item changes.
  const momentsKey = moments ? JSON.stringify(moments) : '';
  useEffect(() => {
    pending.current = { id: videoId, moments, tag };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, seq, momentsKey, hold]);

  // Condensed cuts: watch the clock and move from one moment to the next.
  useEffect(() => {
    const ramp = async (from: number, to: number, ms: number, g: number) => {
      const steps = Math.max(1, Math.round(ms / 50));
      for (let i = 1; i <= steps; i++) {
        if (g !== gen.current) return false;
        player.current?.setVolume(Math.round(from + ((to - from) * i) / steps));
        await sleep(ms / steps);
      }
      return g === gen.current;
    };

    const jump = async (next: number | null) => {
      const p = player.current;
      const r = run.current;
      const m = r.moments;
      if (!p || !m) return;
      const g = gen.current;
      r.busy = true;
      const fade = !p.isMuted();
      const base = p.getVolume();
      r.base = base;
      if (fade && !(await ramp(base, 0, FADE_OUT_MS, g))) return;
      if (next === null) {
        // Last moment done: that's the end of this highlight.
        p.pauseVideo();
        p.setVolume(base);
        run.current = { ...r, free: true, busy: false, base: null };
        flush(true);
        cb.current.onEnded();
        return;
      }
      r.idx = next;
      r.lastT = m[next][0];
      r.settleUntil = performance.now() + 3000;
      p.seekTo(m[next][0], true);
      cb.current.onMoment?.(next);
      await sleep(150); // the state reads PLAYING straight after a seek, before buffering starts
      for (let i = 0; i < 30 && g === gen.current && p.getPlayerState() !== PLAYING; i++) await sleep(100);
      if (fade && !(await ramp(0, base, FADE_IN_MS, g))) return;
      p.setVolume(base);
      r.base = null;
      r.busy = false;
    };

    const timer = setInterval(() => {
      const p = player.current;
      const r = run.current;
      const m = r.moments;
      if (!p || !ready.current || !m || r.free || r.busy) return;
      if (p.getPlayerState() !== PLAYING) return;
      const t = p.getCurrentTime();
      const now = performance.now();
      if (now < r.settleUntil) {
        // Just started or just jumped: make sure we're inside the moment (a start time can be ignored).
        if (t < m[r.idx][0] - 2) p.seekTo(m[r.idx][0], true);
        r.lastT = t;
        return;
      }
      if (Math.abs(t - r.lastT) > 2.5) {
        // The viewer scrubbed. Inside a moment: carry on from there. Between moments: let them watch.
        const i = momentAt(m, t);
        if (i < 0) {
          r.free = true;
          cb.current.onMoment?.(null);
          return;
        }
        if (i !== r.idx) { r.idx = i; cb.current.onMoment?.(i); }
      }
      r.lastT = t;
      if (t >= m[r.idx][1] - LEAD_SEC) void jump(r.idx + 1 < m.length ? r.idx + 1 : null);
    }, 200);
    return () => clearInterval(timer);
  }, []);

  // While a video plays, report how far it has got every couple of seconds, so the cards
  // keep up and a reload or a closed tab loses at most that.
  useEffect(() => {
    const timer = setInterval(() => { if (watch.current.since != null) report(false); }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the page ends the watch. So does hiding the tab on phones, where the embed
  // pauses; on a computer the video keeps playing in a background tab, so it goes on counting.
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden' && coarse()) flush(false); };
    const gone = () => flush(false);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', gone);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', gone);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dock into a mini player when scrolled out of view.
  useEffect(() => {
    const el = slotRef.current;
    if (!el) return;
    // Hidden (mounted ahead of the first play) has no size: that isn't scrolled away.
    const io = new IntersectionObserver(([e]) => setScrolledAway(e.boundingClientRect.width > 0 && e.intersectionRatio < 0.5), { threshold: [0, 0.5, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Full screen: the screen's own where the browser allows it (Android, iPad, computers); on an
  // iPhone, which keeps that for its video player, the player just covers the page. Either way
  // the embed stays where it is, so the next video plays on in full screen.
  useEffect(() => {
    const shell = shellRef.current;
    if (!full || !shell) return;
    if (shell.requestFullscreen && document.fullscreenEnabled && document.fullscreenElement !== shell) {
      shell.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    // A page can't hide Safari's bars on an iPhone; scrolling down does. So the page stays
    // scrollable under the player, with room below to scroll into, and goes back where it was.
    const y = window.scrollY;
    const root = document.documentElement;
    root.classList.add('player-full');
    const fit = () => setBars(
      coarse() && !document.fullscreenElement && innerWidth > innerHeight
        && innerHeight < Math.min(screen.width, screen.height) - 40,
    );
    fit();
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cb.current.onFull?.(false); };
    // Leaving the screen's full screen (Android's Back, Esc) leaves ours too.
    const onChange = () => { if (!document.fullscreenElement) cb.current.onFull?.(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      root.classList.remove('player-full');
      window.scrollTo({ top: y });
      setBars(false);
      window.removeEventListener('resize', fit);
      window.visualViewport?.removeEventListener('resize', fit);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onChange);
      leaveFullscreen(shell);
    };
  }, [full]);

  // The cards' volume: the viewer's, so not the mute of our unlocking start behind the first
  // card of a queue (load), which would leave that card silent.
  const volume = () => {
    const p = player.current;
    if (!p || !ready.current) return 1;
    try { return (priming.current ? priming.current.wasMuted : p.isMuted()) ? 0 : p.getVolume() / 100; } catch { return 1; }
  };
  const expand = onExpand ?? (() => slotRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));

  return (
    <div className="player-slot" ref={slotRef}>
      <div className={`player-shell${mini ? ' mini' : ''}${full ? ' full' : ''}`} ref={shellRef}>
        {mini && (
          <div className="mini-bar">
            <button className="mini-title linkish" onClick={expand} tabIndex={-1}>{label}</button>
            <button className="btn-ghost sm mini-expand" onClick={expand} aria-label="Back to full player">Expand</button>
            {onNext && (
              <button className="btn-ghost sm mini-next" onClick={onNext} aria-label="Next match">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 18 8.5-6L6 6zM16 6v12h2V6z" /></svg>
              </button>
            )}
            <button className="btn-ghost sm mini-close" onClick={onClose} aria-label="Stop and close player">✕</button>
          </div>
        )}
        <div className="player-frame">
          <div className="player-host" ref={hostRef} />
          {apiError && <div className="player-error">{apiError}. Check your connection or ad-blocker.</div>}
          {stalled && !cover && <div className="player-stalled">Tap ▶ to play {label}</div>}
          {cover && <div className="player-cover"><PlayerVolume.Provider value={volume}>{cover}</PlayerVolume.Provider></div>}
        </div>
        {full && bars && <div className="player-bars-hint">Swipe up to hide Safari&apos;s bars</div>}
        {full && (
          <button className="player-unfull" onClick={() => onFull?.(false)} aria-label="Exit full screen" title="Exit full screen (Esc)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16h3v3h2v-5H5zm3-8H5v2h5V5H8zm6 11h2v-3h3v-2h-5zm2-11V5h-2v5h5V8z" /></svg>
          </button>
        )}
      </div>
    </div>
  );
}
