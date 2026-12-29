import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Competition, DataIndex, Kind, Match, PlayItem, RoundFile } from './types';
import { fetchCondensed, fetchRound, fetchViews, loadIndex } from './lib/data';
import type { CondensedMap } from './lib/moments';
import { availableIn, awaitingIn, cutKind, cutLabel, cutSec, fmtDuration, fmtRange, fmtTotal, kindLabel, matchTitle, matchViews, pickCut, pickHighlight, resolveItem, scrubScore, uid, usable, setSelectionRegion } from './lib/format';
import { countryName, detectRegion, fetchNetworkRegion, flag } from './lib/region';
import { initialPlayback, playbackReducer, type Action } from './lib/playback';
import { usePersistentState } from './lib/storage';
import { describeYtError } from './lib/youtube';
import { compHead, compHeading, compPath, homeHead, isTeamsPath, legacyHash, resolvePath, roundHead, roundHeading, roundPath, TEAMS_PATH, teamsHead } from './lib/routes';
import { applyHead } from './lib/head';
import { track, trackRefused, trackView, trackWatch } from './lib/track';
import { addProgress, saveWatched, shareOf, type Progress, type WatchedMap } from './lib/watched';
import type { WatchTag } from './components/Player';
import { Logo } from './components/Logo';
import { TeamsLoading } from './components/TeamsLoading';
import { CompSwitcher } from './components/CompSwitcher';
import { CompRail } from './components/CompRail';
import { TabBar } from './components/TabBar';
import { RoundPicker } from './components/RoundPicker';
import { MatchCard } from './components/MatchCard';
import { Player } from './components/Player';
import { TableCard, useMatchTables } from './components/TableCard';
import { hasTable } from './lib/table';
import { QueueBar, QueueSuggestions, Suggestions, UpNext } from './components/UpNext';
import { Settings } from './components/Settings';
import { isExcludedMatch } from './lib/excluded';
import { accountsAvailable } from './lib/account';
import { useFollows } from './lib/follows';
import { loadFresh } from './lib/reload';
import type { TeamMatch } from './lib/digest';

// "★ My teams" (the digest and team picker) and the account sheet are chunks of their own,
// loaded the first time they're wanted, so visitors who never open them don't download them.
// A tab opened before a deploy can't load them any more: it loads the page afresh (src/lib/reload.ts).
const loadMyTeams = () => import('./components/MyTeams').catch((e) => { loadFresh(TEAMS_PATH); throw e; });
const loadAccountSheet = () => import('./components/AccountSheet').catch((e) => { loadFresh(); throw e; });
const MyTeams = lazy(() => loadMyTeams().then((m) => ({ default: m.MyTeams })));
const AccountSheet = lazy(() => loadAccountSheet().then((m) => ({ default: m.AccountSheet })));

function readQueue(): PlayItem[] {
  try {
    const items: PlayItem[] = JSON.parse(localStorage.getItem('rondo:queue') ?? '[]');
    return items.filter((it) => it?.match && !isExcludedMatch(it.match));
  } catch { return []; }
}

/** Below this width the queue has no column of its own: playing opens a watch view instead. */
const NARROW = '(max-width: 1099px)';
/**
 * Phones get a layout of their own (styles.css, "phones"): a tab bar along the bottom, the
 * competitions as a row of chips, matches as rows, and the player pinned to the top of the screen.
 */
const PHONE = '(max-width: 760px)';
/** A phone on its side: the full player fits the screen's height (see styles.css). */
const SIDEWAYS = '(orientation: landscape) and (max-height: 500px)';
/** How long a video that refused to embed stays missing, and the failures that count against its channel. */
const EMBED_FAIL_DAYS = 30;
/** Failed videos from one channel (in one country) before all of its videos count as missing. */
const EMBED_FAIL_CHANNEL = 5;
function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return on;
}

/** Report a setting when the visitor changes it (not the value it loads with). `name`: a-z, up to 12 letters. */
function useTrackSetting(name: string, value: string) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    track('setting', { [name]: value });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
}

/** Where a match card's match comes from, when it isn't the round on screen (the favorites digest). */
type CardCtx = { comp: Competition; roundLabel: string };

/** Which kind of page the URL names: the app shows a round on the first three; 'teams' is "★ My teams". */
type Page = 'home' | 'comp' | 'round' | 'teams';

/** Follow an in-app link with a plain click; let modified clicks (new tab etc.) through. */
/** A round's URL; rounds without fixtures have no page of their own, so they use the competition's. */
const pathFor = (c: Competition, key: string | null) =>
  key && c.rounds.find((r) => r.key === key)?.matches ? roundPath(c, key) : compPath(c);

/** A competition's state for the "new highlights" dot: its current round and how many matches have highlights. */
const seenSig = (c: Competition) => `${c.currentRound}:${c.rounds.find((r) => r.key === c.currentRound)?.withHighlights ?? 0}`;

function onNav(e: React.MouseEvent, go: () => void) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go();
}

/** `onReady`: called once the first screen has its data (the round, or an error), see main.tsx. */
export default function App({ onReady }: { onReady?: () => void } = {}) {
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [compCode, setCompCode] = usePersistentState<string | null>('comp', null);
  const [roundKey, setRoundKey] = useState<string | null>(null);
  const [page, setPage] = useState<Page>('home');
  const [round, setRound] = useState<RoundFile | null>(null);
  const [pref, setPref] = usePersistentState<Kind>('length', 'short');
  const [spoilerFree, setSpoilerFree] = usePersistentState('spoilerFree', false);
  const [autoplay, setAutoplay] = usePersistentState('autoplay', true);
  // Auto-condense (on by default): a match with no short cut plays the key moments
  // of its extended cut instead, when YouTube's chapters give us those moments.
  const [autoCondense, setAutoCondense] = usePersistentState('autoCondense', true);
  // Table cards (experimental): the table before each league match, and how the result moved it after.
  const [tableCards, setTableCards] = usePersistentState('tableCards', true);
  const [condensed, setCondensed] = useState<CondensedMap | null>(null);
  const [views, setViews] = useState<Record<string, number> | null>(null);
  const [watched, setWatched] = usePersistentState<WatchedMap>('watched', {});
  const cmap = autoCondense ? condensed : null;
  const [moment, setMoment] = useState<number | null>(null);
  const [revealTitle, setRevealTitle] = useState(false);
  /** The player fills the screen (its own full screen; see Player). */
  const [full, setFull] = useState(false);
  const [pins, setPins] = useState<Record<string, Kind>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Country: your choice in Settings > what our CDN sees (same signal YouTube uses) > time zone.
  const tzRegion = useMemo(detectRegion, []);
  const [netRegion, setNetRegion] = useState<string | null>(null);
  const detected = netRegion ?? tzRegion;
  const detectedFrom: 'network' | 'timezone' | null = netRegion ? 'network' : tzRegion ? 'timezone' : null;
  const [regionOverride, setRegionOverride] = usePersistentState('region', '');
  const region = regionOverride || detected;
  setSelectionRegion(region); // the registry's per-country ranking (lib/format.ts videosFor)
  useTrackSetting('length', pref);
  useTrackSetting('condense', autoCondense ? 'on' : 'off');
  useTrackSetting('spoilers', spoilerFree ? 'hidden' : 'shown');
  useTrackSetting('autoplay', autoplay ? 'on' : 'off');
  useTrackSetting('tables', tableCards ? 'on' : 'off');
  useTrackSetting('country', regionOverride || 'auto');
  const [embedErrors, setEmbedErrors] = useState(0);
  // Videos whose embeds failed with 101/150, per country: videoId -> [channelId, when],
  // remembered for EMBED_FAIL_DAYS. Those videos count as missing, and so do all of a
  // channel's once EMBED_FAIL_CHANNEL of its videos have failed (it refuses embeds here).
  const [embedFailed, setEmbedFailed] = usePersistentState<Record<string, Record<string, [string, number]>>>('embedFailed', {});
  const avoid = useMemo(() => {
    const since = Date.now() - EMBED_FAIL_DAYS * 864e5;
    const fresh = Object.entries(embedFailed[region ?? '??'] ?? {}).filter(([, [, t]]) => t > since);
    const perChannel = new Map<string, number>();
    for (const [, [ch]] of fresh) if (ch) perChannel.set(ch, (perChannel.get(ch) ?? 0) + 1);
    return [...fresh.map(([id]) => id), ...[...perChannel].filter(([, n]) => n >= EMBED_FAIL_CHANNEL).map(([ch]) => ch)];
  }, [embedFailed, region]);
  // The list this replaced held whole channels after a single failure.
  useEffect(() => { try { localStorage.removeItem('rondo:embedBlocked'); } catch { /* ignore */ } }, []);

  useEffect(() => {
    let alive = true;
    fetchNetworkRegion().then((c) => { if (alive && c) setNetRegion(c); });
    return () => { alive = false; };
  }, []);
  const [toast, setToast] = useState<string | null>(null);
  // "★ My teams": your teams, kept with an account (src/lib/follows.ts).
  const fol = useFollows();
  const [pb, dispatch] = useReducer(playbackReducer, undefined, () => initialPlayback(readQueue()));
  const stageRef = useRef<HTMLDivElement>(null);
  // The YouTube player loads its API, embed page and ~2 MB of player code before it can
  // play anything. Mount it (hidden) once the page is idle and keep it mounted, so the
  // first Play only has to load the video.
  const [playerWarm, setPlayerWarm] = useState(false);
  useEffect(() => {
    const warm = () => setPlayerWarm(true);
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(warm, 1500);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; }, []);
  const returnTo = useRef<{ y: number; match: Match['id'] | null }>({ y: 0, match: null });
  const onStageEntry = useRef(false);
  // On the player's history entry (see toStage). On narrow screens that entry is the watch
  // view: player and queue only. Leaving it shows the matches with the video in the mini player.
  const [stageEntry, setStageEntry] = useState(false);
  const narrow = useMedia(NARROW);
  const narrowRef = useRef(narrow);
  narrowRef.current = narrow;
  const phone = useMedia(PHONE);
  /** Phones, nothing playing: the queue as a sheet (the tab bar's "Up next"). */
  const [queueOpen, setQueueOpen] = useState(false);
  useEffect(() => { if (!phone) setQueueOpen(false); }, [phone]);
  // What the viewer last saw of each competition (current round + highlight count), for the
  // "new highlights" dots in the competition picker.
  const [seen, setSeen] = usePersistentState<Record<string, string>>('seen', {});

  // ---- data loading ----
  // Latest values for the index loader, which outlives the render that started it.
  const live = useRef({ page, compCode, roundKey });
  live.current = { page, compCode, roundKey };
  useEffect(() => {
    let alive = true;
    const load = loadIndex();
    load.first
      .then(async (shown) => {
        // A page newer than the saved index (a round added since): wait for the fresh one.
        let idx = shown;
        if (load.saved && !resolvePath(idx.competitions, location.pathname)) idx = await load.fresh.catch(() => shown);
        if (!alive) return;
        setIndex(idx);
        const byCode = (code: string | null | undefined) => idx.competitions.find((c) => c.code === code);
        // The URL decides (/premier-league/matchweek-5/); an unknown path (404 page) goes home.
        const onTeams = accountsAvailable && isTeamsPath(location.pathname);
        let route = onTeams ? { code: null, round: null } : resolvePath(idx.competitions, location.pathname);
        if (!route) {
          history.replaceState(null, '', '/');
          route = { code: null, round: null };
        }
        // Old links: /#/PL/md-5 becomes /premier-league/matchweek-5/.
        const legacy = route.code === null ? legacyHash(location.hash) : null;
        if (legacy) {
          const lc = byCode(legacy.code);
          const lr = lc?.rounds.some((r) => r.key === legacy.round) ? legacy.round : null;
          if (lc) route = { code: lc.code, round: lr };
          history.replaceState(null, '', lc ? (lr ? roundPath(lc, lr) : compPath(lc)) : '/');
        }
        const comp = byCode(route.code) ?? byCode(compCode) ?? idx.competitions[0];
        if (comp) {
          setCompCode(comp.code);
          setRoundKey(route.round ?? comp.currentRound);
        }
        setPage(onTeams ? 'teams' : route.round ? 'round' : route.code ? 'comp' : 'home');
        if (idx !== shown || !load.saved) return;

        // Showing last visit's index: swap in the network's when it arrives.
        const fresh = await load.fresh.catch(() => null);
        if (!alive || !fresh || JSON.stringify(fresh) === JSON.stringify(shown)) return;
        setIndex(fresh);
        const { page: p, compCode: code, roundKey: key } = live.current;
        const before = shown.competitions.find((c) => c.code === code);
        const now = fresh.competitions.find((c) => c.code === code);
        if (!now) {
          // The competition left the data: show the first one instead.
          const first = fresh.competitions[0];
          if (first) { setCompCode(first.code); setRoundKey(first.currentRound); }
          return;
        }
        // Still on the round shown by default (home and competition pages) and the
        // competition has moved on to a new round: follow it.
        if (p !== 'round' && before && key === before.currentRound && now.currentRound !== before.currentRound) {
          setRoundKey(now.currentRound);
        }
      })
      .catch((e: Error) => setLoadError(e.message));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const comp: Competition | undefined = index?.competitions.find((c) => c.code === compCode);

  // The competition on screen counts as seen; ones never seen before start from now (no dot).
  useEffect(() => {
    if (!index) return;
    setSeen((prev) => {
      const next = { ...prev };
      for (const c of index.competitions) {
        if (next[c.code] == null || c.code === compCode) next[c.code] = seenSig(c);
      }
      return Object.keys(next).length === Object.keys(prev).length && Object.keys(next).every((k) => next[k] === prev[k]) ? prev : next;
    });
  }, [index, compCode, setSeen]);

  // The round on screen. A newer index for the same round (fresh data replacing last
  // visit's) swaps the matches in place instead of going back to loading placeholders.
  const shownRound = useRef<string | null>(null);
  useEffect(() => {
    if (!comp || !roundKey) return;
    let stale = false;
    const id = `${comp.code}/${roundKey}`;
    if (shownRound.current !== id) setRound(null);
    fetchRound(comp.code, roundKey)
      .then((r) => { if (!stale) { shownRound.current = id; setRound(r); } })
      .catch((e: Error) => { setToast(e.message); onReady?.(); });
    return () => { stale = true; };
  }, [comp, roundKey]);

  // The first screen is ready to replace the prerendered one: the round's cards, or an error.
  useEffect(() => {
    if (loadError || (index && (round || !comp))) onReady?.();
  }, [loadError, index, round, comp]);

  // ---- URLs: each competition and round has its own page ----
  /** Show a competition (its current round) or one round, as a new history entry. */
  const navigate = (c: Competition, key: string | null) => {
    setCompCode(c.code);
    setRoundKey(key ?? c.currentRound);
    setPage(key ? 'round' : 'comp');
    const path = pathFor(c, key);
    if (location.pathname !== path || location.hash) history.pushState(null, '', path);
  };

  useEffect(() => {
    if (!index) return;
    const onPop = (e: PopStateEvent) => {
      // Back from the player's history entry: return to the list where the match was picked.
      const leavingStage = onStageEntry.current && !e.state?.rondoStage;
      const enteringStage = !onStageEntry.current && !!e.state?.rondoStage;
      onStageEntry.current = !!e.state?.rondoStage;
      setStageEntry(onStageEntry.current);
      // Narrow screens swap views instead (see the layout effect below).
      if (enteringStage && !narrowRef.current) requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: 'start' }));
      // Back/Forward to another round: show its list from the top (we restore scroll ourselves).
      if (!leavingStage && !enteringStage) {
        requestAnimationFrame(() => {
          const browse = document.querySelector<HTMLElement>('.browse');
          if (browse && browse.getBoundingClientRect().top < 0) browse.scrollIntoView({ block: 'start' });
        });
      }
      if (leavingStage && !narrowRef.current) {
        // After the next render (closing removes the player above the list): back to the
        // card that was played, else to where the page was.
        const { y, match } = returnTo.current;
        requestAnimationFrame(() => {
          const card = match != null ? document.querySelector(`.card[data-match="${CSS.escape(String(match))}"]`) : null;
          if (card) card.scrollIntoView({ block: 'center' });
          else window.scrollTo({ top: y });
        });
      }
      if (accountsAvailable && isTeamsPath(location.pathname)) { setPage('teams'); return; }
      const route = resolvePath(index.competitions, location.pathname);
      if (!route) return;
      const c = index.competitions.find((x) => x.code === route.code);
      if (c) {
        setCompCode(c.code);
        setRoundKey(route.round ?? c.currentRound);
      }
      setPage(route.round ? 'round' : route.code ? 'comp' : 'home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [index, setCompCode]);

  const roundMeta = comp?.rounds.find((r) => r.key === roundKey);
  const fixtures = round && round.round.key === roundKey && round.competition === comp?.code
    ? round.matches.map((m) => `${m.home.short || m.home.name} v ${m.away.short || m.away.name}`)
    : [];
  const fixturesKey = fixtures.join('|');
  useEffect(() => {
    if (page === 'teams') { applyHead(teamsHead()); return; }
    if (!comp) return;
    if (page === 'home') applyHead(homeHead());
    else if (page === 'comp' || !roundMeta) applyHead(compHead(comp));
    else applyHead(roundHead(comp, roundMeta, fixtures));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, comp, roundMeta, fixturesKey]);
  // A page view once the URL is settled (old links and unknown paths are rewritten on load).
  useEffect(() => {
    if (index || loadError) trackView(location.pathname);
  }, [index, loadError, page, compCode, roundKey]);
  const heading = page === 'teams' ? 'My teams' : page === 'home' || !comp ? 'Football highlights, back to back'
    : page === 'comp' || !roundMeta ? compHeading(comp) : roundHeading(comp, roundMeta);

  useEffect(() => {
    try { localStorage.setItem('rondo:queue', JSON.stringify(pb.queue)); } catch { /* ignore */ }
  }, [pb.queue]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Read at the data commit the index names, so again when a fresher index arrives.
  const dataRev = index?.rev ?? null;
  useEffect(() => {
    if (!autoCondense || !index) return;
    let alive = true;
    fetchCondensed().then((c) => { if (alive) setCondensed(c); }).catch(() => { /* not generated yet */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCondense, !!index, dataRev]);

  // View counts load after the cards and never hold them up.
  useEffect(() => {
    if (!index || views) return;
    let alive = true;
    fetchViews().then((v) => { if (alive) setViews(v); }).catch(() => { /* not generated yet */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!index]);

  // ---- helpers ----
  const toItem = useCallback(
    (m: Match, kind?: Kind, ctx?: CardCtx): PlayItem => {
      const c = ctx?.comp ?? comp!;
      return {
        uid: uid(), match: m, kind,
        comp: { code: c.code, name: c.name, color: c.color },
        roundLabel: ctx?.roundLabel ?? round!.round.label,
      };
    },
    [comp, round],
  );
  const cutFor = (m: Match) => pickCut(m, pins[m.id] ?? pref, cmap, [], region, avoid);
  const byDate = useMemo(() => round?.matches.filter((m) => pickHighlight(m, pref, [], region, avoid)) ?? [], [round, pref, region, avoid]);
  // Most viewed on YouTube first (the count each card shows: all of the match's videos),
  // once the counts are in, in spoiler-free mode too; Play all and the suggestions follow the same order.
  const viewsOf = (m: Match) => matchViews(m, views) ?? -1;
  const playable = views ? [...byDate].sort((a, b) => viewsOf(b) - viewsOf(a)) : byDate;
  // A match whose only videos so far don't play here stays with the ones not in yet for a
  // couple of days (the local broadcaster's cut often comes hours after another country's),
  // and only then moves to "Not available in …".
  const blockedHere = useMemo(() => round?.matches.filter((m) => usable(m, avoid).length && !pickHighlight(m, pref, [], region, avoid) && !awaitingIn(m, region, avoid)) ?? [], [round, pref, region, avoid]);
  const notYet = useMemo(() => round?.matches.filter((m) => !usable(m, avoid).length || awaitingIn(m, region, avoid)) ?? [], [round, region, avoid]);
  const roundTotal = playable.reduce((t, m) => { const c = cutFor(m); return t + (c ? cutSec(c) : 0); }, 0);
  const condensedHere = playable.filter((m) => cutFor(m)?.condensed).length;

  // ---- "★ My teams": the favorites digest, src/components/MyTeams.tsx ----
  // On its page, accounts are needed straight away (opened from a link, or a reload).
  useEffect(() => { if (page === 'teams') fol.start(); }, [page, fol.start]);
  /** How "★ My teams" was last opened, until the digest has acted on it (it may open the picker). */
  const [teamsArrival, setTeamsArrival] = useState<{ pick: boolean } | null>(null);
  /** "★ My teams": the account comes first, then the digest (and the picker, the first time). */
  const openMyTeams = (pick = false) => {
    // Their code loads alongside the account's.
    loadMyTeams();
    loadAccountSheet();
    fol.withAccount(() => {
      setTeamsArrival({ pick });
      setPage('teams');
      if (!isTeamsPath(location.pathname)) history.pushState(null, '', TEAMS_PATH);
      window.scrollTo({ top: 0 });
    });
  };
  const playSlate = (ms: TeamMatch[]) => {
    track('play', { from: 'teams' });
    dispatch({ type: 'playRound', items: ms.map((tm) => toItem(tm.match, pins[tm.match.id], { comp: tm.comp, roundLabel: tm.roundLabel })), start: 0 });
    toStage();
  };

  /**
   * Starting a match from the list scrolls up to the player. That also adds a history
   * entry (same URL), so Back returns to where you were in the list while the video keeps
   * playing in the mini player, like YouTube on phones. A second Back leaves as usual.
   */
  const toStage = (matchId?: Match['id']) => {
    if (!watching) returnTo.current = { y: window.scrollY, match: matchId ?? null };
    if (!history.state?.rondoStage) history.pushState({ rondoStage: true }, '');
    onStageEntry.current = true;
    setStageEntry(true);
    if (!narrowRef.current) requestAnimationFrame(() => stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  /** Narrow screens: from the watch view back to the matches; the video carries on in the mini player. */
  const toBrowse = () => {
    if (history.state?.rondoStage) history.back();
    else { onStageEntry.current = false; setStageEntry(false); }
  };
  /** Closing the player from its own history entry steps back to the list too. */
  const closePlayer = () => {
    dispatch({ type: 'stop' });
    if (history.state?.rondoStage) history.back();
  };
  /** Play what's queued (nothing playing yet). */
  const playQueue = () => {
    track('play', { from: 'queue', comp: pb.queue[0]?.comp.code });
    dispatch({ type: 'next' });
    toStage();
  };

  // ---- phones: the tab bar ----
  /**
   * Off the player's history entry without going Back (a tab takes the viewer elsewhere):
   * the entry stays in the history as a plain one, and the next page opens from its top.
   */
  const dropStage = () => {
    if (history.state?.rondoStage) history.replaceState(null, '');
    onStageEntry.current = false;
    setStageEntry(false);
    returnTo.current = { y: 0, match: null };
  };
  const toTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const tabMatches = () => {
    if (page === 'teams') {
      dropStage();
      if (comp) navigate(comp, roundKey !== comp.currentRound ? roundKey : null);
      window.scrollTo({ top: 0 });
    } else if (watching) toBrowse();
    else toTop();
  };
  const tabTeams = () => {
    if (page === 'teams') { if (watching) toBrowse(); else toTop(); return; }
    dropStage();
    openMyTeams();
  };
  /** Up next: what's playing and the queue under it; with nothing playing, the queue as a sheet. */
  const tabQueue = () => {
    if (!current) setQueueOpen(true);
    else if (watching) toTop();
    else toStage();
  };
  /** The queue sheet's controls: starting a match there closes it and opens the player. */
  const sheetDispatch = (a: Action) => {
    queueDispatch(a);
    if (a.type === 'next' || a.type === 'playQueued') { setQueueOpen(false); toStage(); }
  };
  /** The Up next panel's own controls: starting a match from the queue counts as a play. */
  const queueDispatch = (a: Action) => {
    if (a.type === 'playQueued') track('play', { from: 'queue', comp: pb.queue.find((q) => q.uid === a.uid)?.comp.code });
    else if (a.type === 'next' && !pb.current) track('play', { from: 'queue', comp: pb.queue[0]?.comp.code });
    dispatch(a);
  };
  /** Play all: the round from its first match, the rest of it at the front of the queue. */
  const playAll = () => {
    track('play', { from: 'all', comp: comp?.code });
    dispatch({ type: 'playRound', items: playable.map((m) => toItem(m, pins[m.id])), start: 0 });
    toStage();
  };
  /** Play on one card: just that match; the queue carries on after it. */
  const playMatch = (m: Match, kind?: Kind, ctx?: CardCtx) => {
    track('play', { from: ctx ? 'teams' : 'card', comp: (ctx?.comp ?? comp)?.code });
    dispatch({ type: 'playOne', item: toItem(m, kind ?? pins[m.id], ctx) });
    toStage(m.id);
  };
  const queueMatch = (m: Match, kind?: Kind, ctx?: CardCtx) => {
    if (pb.queue.some((q) => q.match.id === m.id)) {
      dispatch({ type: 'dequeueMatch', matchId: m.id });
      setToast(`Removed ${matchTitle(m)} from the queue`);
      return;
    }
    track('queue', { from: ctx ? 'teams' : 'card', comp: (ctx?.comp ?? comp)?.code });
    dispatch({ type: 'enqueue', items: [toItem(m, kind, ctx)] });
    setToast(`Queued ${matchTitle(m)}`);
  };
  const queueAll = () => {
    const inQueue = new Set(pb.queue.map((q) => q.match.id));
    const adding = playable.filter((m) => !inQueue.has(m.id) && m.id !== pb.current?.match.id);
    if (adding.length) track('queue', { from: 'all', comp: comp?.code });
    dispatch({ type: 'enqueue', items: adding.map((m) => toItem(m, pins[m.id])) });
    setToast(adding.length ? `Queued ${adding.length} matches from ${round!.round.label}` : 'Already in your queue');
  };

  // ---- current video ----
  const current = pb.current;
  const picked = current ? resolveItem(current, pref, cmap, pb.failed[current.uid], region, avoid) : null;
  const video = picked?.h ?? null;
  const cut = picked?.condensed ?? null;

  // ---- table cards ----
  // Each match goes card before → video → card after (league matches, while the setting is
  // on). The player holds the video while a card is up.
  const tables = useMatchTables(tableCards ? current : null, tableCards ? pb.queue[0] ?? null : null, index?.competitions);
  const [phase, setPhase] = useState<{ uid: string; at: 'pre' | 'video' | 'post' } | null>(null);
  const cardsFor = (it: PlayItem) => tableCards && hasTable(index?.competitions.find((c) => c.code === it.comp.code));
  const at = !current ? null : phase?.uid === current.uid ? phase.at : cardsFor(current) ? 'pre' : 'video';
  const tablesNow = current && tables.uid === current.uid ? tables : null;
  const toVideo = useCallback((u: string) => setPhase({ uid: u, at: 'video' }), []);
  // Before: wait up to a moment and a half for the tables (cached after the first match of a
  // competition); without them, or before anybody has played, go straight to the video.
  useEffect(() => {
    if (!current || at !== 'pre') return;
    if (tablesNow && !tablesNow.loading) {
      if (!tablesNow.data?.before) toVideo(current.uid);
      return;
    }
    const t = setTimeout(() => toVideo(current.uid), 1500);
    return () => clearTimeout(t);
  }, [current, at, tablesNow, toVideo]);
  // Starting the same match over (Previous at the start of the history) plays the video again.
  const seqSeen = useRef(pb.seq);
  useEffect(() => {
    if (pb.seq === seqSeen.current) return;
    seqSeen.current = pb.seq;
    setPhase((p) => (p && current && p.uid === current.uid && p.at === 'post' ? { ...p, at: 'video' } : p));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pb.seq]);
  const afterRef = useRef<string | null>(null);
  afterRef.current = current && tablesNow?.data?.after && tablesNow.data.before ? current.uid : null;
  const showPre = at === 'pre' && !!tablesNow?.data?.before;
  const showPost = at === 'post' && !!tablesNow?.data?.after && !!tablesNow.data.before;
  const tableCover = current && (showPre || showPost) ? (
    <TableCard
      key={`${current.uid}:${at}`}
      mode={showPre ? 'pre' : 'post'}
      tables={tablesNow!.data!}
      match={{ ...current.match, score: tablesNow!.data!.score }}
      comp={current.comp}
      timed={showPre || autoplay}
      onDone={() => (showPre ? toVideo(current.uid) : dispatch({ type: 'next' }))}
      onSkip={() => (showPre ? toVideo(current.uid) : dispatch({ type: 'next' }))}
      onDisable={() => {
        setTableCards(false);
        setToast('Table cards are off. Turn them back on any time in Settings.');
        if (showPre) toVideo(current.uid);
        else dispatch({ type: 'next' });
      }}
    />
  ) : current && at === 'pre' ? <div className="table-card loading" /> : null;

  // The lengths the match playing comes in here ("short" may be the auto-condensed stand-in):
  // on phones the panel under the player switches between them, for this match only.
  const nowCuts = current ? (['short', 'extended'] as Kind[]).map((k) => {
    const official = usable(current.match, avoid).find((h) => h.kind === k && availableIn(h, region));
    const stand = !official && k === 'short' ? pickCut(current.match, 'short', cmap, [], region, avoid) : null;
    const sec = official ? official.durationSec : stand?.condensed ? cutSec(stand) : null;
    return { k, sec, auto: !official && !!stand?.condensed };
  }) : [];
  const nowKind = picked ? (picked.condensed ? 'short' : picked.h.kind) : null;
  const setNowKind = (k: Kind) => {
    if (!current || k === nowKind) return;
    setPins((p) => ({ ...p, [current.match.id]: k }));
    dispatch({ type: 'setKind', kind: k });
  };

  // Narrow screens: watching = player + queue; otherwise the matches, with any video docked.
  const watching = narrow && !!current && stageEntry;
  const docked = narrow && !!current && !stageEntry;
  const sideways = useMedia(SIDEWAYS);
  const wasWatching = useRef(watching);
  const wasSideways = useRef(sideways);
  useLayoutEffect(() => {
    const turned = wasSideways.current !== sideways;
    wasSideways.current = sideways;
    if (wasWatching.current === watching && !(watching && turned)) return;
    wasWatching.current = watching;
    if (watching) {
      // A phone on its side: the player fills the screen, so show just that (the top bar is above).
      const show = () => {
        const slot = stageRef.current?.querySelector('.player-slot');
        if (slot && sideways) slot.scrollIntoView({ block: 'center' });
        else window.scrollTo({ top: 0 });
      };
      // Turning the phone: once the page has settled at its new size.
      if (turned) requestAnimationFrame(show);
      else show();
      return;
    }
    // Back to the matches (Back, "Matches", or the queue ran out): where the match was picked.
    const { y, match } = returnTo.current;
    const card = match != null ? document.querySelector(`.card[data-match="${CSS.escape(String(match))}"]`) : null;
    if (card) card.scrollIntoView({ block: 'center' });
    else window.scrollTo({ top: y });
  }, [watching, sideways]);

  useEffect(() => {
    if (current && !video) {
      setToast(`Skipped ${matchTitle(current.match)}: no video plays in ${region ? countryName(region) : 'your country'}`);
      dispatch({ type: 'next' });
    }
  }, [current, video]);

  useEffect(() => setRevealTitle(false), [current?.uid]);

  // Each match that starts playing counts once, whatever started it (a button, autoplay,
  // Next); a cut that fails and is replaced by another isn't a second one.
  const playing = current && picked ? { comp: current.comp.code, cut: cutKind(picked) } : null;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const trackedUid = useRef<string | null>(null);
  useEffect(() => {
    if (!current || !playing || trackedUid.current === current.uid) return;
    trackedUid.current = current.uid;
    track('video', playing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.uid, !!playing]);

  // What the player reports back about the video it has loaded: once it stops being watched,
  // to the stats (trackWatch); and as it goes, to this browser's list of watched matches
  // (the cards' progress bar and "Watched"), saved at once so a reload can't lose it.
  const watchTag = current && picked && playing
    ? { ...playing, match: String(current.match.id), len: String(cutSec(picked)), condensed: picked.condensed ? '1' : '', ch: video?.channelId ?? '' }
    : null;
  const watchedRef = useRef(watched);
  watchedRef.current = watched;
  const onProgress = useCallback((p: Progress, tag: WatchTag) => {
    if (!tag.match) return;
    const before = watchedRef.current;
    const next = addProgress(before, tag.match, shareOf(p, Number(tag.len), !!tag.condensed), p.ended);
    if (next === before) return;
    watchedRef.current = next;
    saveWatched(next);
    setWatched(next);
  }, [setWatched]);

  const onEnded = useCallback(() => {
    if (playingRef.current) track('finish', playingRef.current);
    // The table after the match first; it moves on to the next one itself.
    const after = afterRef.current;
    if (after) { setPhase({ uid: after, at: 'post' }); return; }
    if (autoplay) dispatch({ type: 'next' });
  }, [autoplay]);
  const onError = useCallback(
    (code: number) => {
      if (!video) return;
      setToast(`${video.channel}: ${describeYtError(code)}. Trying another cut`);
      // 101/150 also show up when a video is blocked in the viewer's country: after a
      // couple of those, suggest checking the country setting (VPNs, travel).
      if (code === 101 || code === 150) {
        trackRefused(video.videoId, video.channelId, code);
        setEmbedErrors((n) => n + 1);
        const key = region ?? '??';
        const since = Date.now() - EMBED_FAIL_DAYS * 864e5;
        setEmbedFailed((f) => ({
          ...f,
          [key]: { ...Object.fromEntries(Object.entries(f[key] ?? {}).filter(([, [, t]]) => t > since)), [video.videoId]: [video.channelId ?? '', Date.now()] },
        }));
      }
      dispatch({ type: 'failed', videoId: video.videoId });
    },
    [video, region, setEmbedFailed],
  );

  // Keyboard: Shift+N next, Shift+P previous
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || (e.target as HTMLElement)?.closest('input,select,textarea')) return;
      if (e.key === 'N') dispatch({ type: 'next' });
      if (e.key === 'P') dispatch({ type: 'prev' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);


  const queuedIds = new Set(pb.queue.map((q) => q.match.id));
  /** `first`: one of the first cards on screen, whose thumbnail loads ahead of the rest. `ctx`: a match from another round. */
  const renderCard = (m: Match, first = false, ctx?: CardCtx) => (
    <MatchCard
      key={m.id}
      match={m}
      first={first}
      pref={pref}
      condensed={cmap}
      region={region}
      avoid={avoid}
      spoilerFree={spoilerFree}
      playing={current?.match.id === m.id}
      queued={queuedIds.has(m.id)}
      pinned={pins[m.id]}
      onPin={(k) => setPins((p) => ({ ...p, [m.id]: k }))}
      onPlay={(k) => playMatch(m, k, ctx)}
      onQueue={(k) => queueMatch(m, k, ctx)}
      views={views}
      watched={watched[String(m.id)]}
      comp={ctx && { name: ctx.comp.short ?? ctx.comp.name, color: ctx.comp.color }}
    />
  );

  const roundIdx = comp?.rounds.findIndex((r) => r.key === roundKey) ?? -1;
  const fresh = useMemo(() => new Set(
    (index?.competitions ?? []).filter((c) => seen[c.code] != null && seen[c.code] !== seenSig(c)).map((c) => c.code)), [index, seen]);
  const hasUpNext = pb.queue.length > 0;
  // While a match plays, the queue column stays on wide screens even when the queue is
  // empty, so the player keeps its size. While something plays it suggests the rest of the
  // browsed round, under the queue too (minus what's queued), so adding one keeps the others.
  const showAside = phone ? watching : narrow ? watching || (hasUpNext && !current) : hasUpNext || !!current;
  const suggestions = current && round && round.competition === comp?.code
    ? playable.filter((m) => m.id !== current.match.id && !queuedIds.has(m.id)).map((m) => toItem(m, pins[m.id]))
    : [];
  const suggestProps = {
    items: suggestions,
    roundName: comp && round ? `${comp.short ?? comp.name} · ${round.round.label}` : 'this round',
    pref, condensed: cmap, region, avoid,
    onPlay: (it: PlayItem) => { track('play', { from: 'suggestion', comp: it.comp.code }); dispatch({ type: 'playOne', item: it }); },
    onQueue: (it: PlayItem) => {
      track('queue', { from: 'suggestion', comp: it.comp.code });
      dispatch({ type: 'enqueue', items: [it] });
      setToast(`Queued ${matchTitle(it.match)}`);
    },
    onQueueAll: queueAll,
  };

  // The regular site and "★ My teams", as two tabs over the page.
  const viewTabs = accountsAvailable && (
    <nav className="view-tabs" aria-label="Views">
      <a href={comp ? pathFor(comp, page === 'round' ? roundKey : null) : '/'} aria-current={page !== 'teams' ? 'page' : undefined}
        onClick={(e) => onNav(e, () => { if (page === 'teams' && comp) navigate(comp, roundKey !== comp.currentRound ? roundKey : null); })}>
        Competitions
      </a>
      <a href={TEAMS_PATH} aria-current={page === 'teams' ? 'page' : undefined}
        onClick={(e) => onNav(e, () => { if (page !== 'teams') openMyTeams(); })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.6 5.5 6 .7-4.4 4.1 1.1 5.9L12 16.5l-5.3 2.9 1.1-5.9-4.4-4.1 6-.7z" /></svg>
        My teams
      </a>
    </nav>
  );

  return (
    <div className={`app${watching ? ' watching' : ''}${docked ? ' docked' : ''}`}>
      <header className="topbar">
        <Logo />
        {/* Phones: the top bar is the logo and the tagline; the controls are by the matches and in Settings. */}
        <p className="top-tagline">The whole match week, <span>back to back</span></p>
        <div className="prefs">
          <div className="seg" role="radiogroup" aria-label="Preferred highlight length">
            {(['short', 'extended'] as Kind[]).map((k) => (
              <button key={k} role="radio" aria-checked={pref === k} className={pref === k ? 'on' : ''} onClick={() => setPref(k)}>
                {k === 'extended' ? <><span className="lbl-long">Extended</span><span className="lbl-short">Ext.</span></> : kindLabel(k)}
              </button>
            ))}
          </div>
          <button className={`toggle cond-toggle${autoCondense ? ' on' : ''}`} aria-pressed={autoCondense} onClick={() => setAutoCondense(!autoCondense)}
            title="Auto-condense: when a match has no short cut, play just the key moments of the extended cut, found from YouTube's chapters. It can occasionally skip a goal."
            aria-label="Auto-condense matches with no short cut">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3z" /></svg>
            <span className="toggle-text">Auto-condense</span><sup>*</sup>
          </button>
          <button className={`toggle spoiler-toggle${spoilerFree ? ' on' : ''}`} aria-pressed={spoilerFree} onClick={() => setSpoilerFree(!spoilerFree)}
            title="Spoiler-free: hide scores and thumbnails" aria-label="Spoiler-free">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {spoilerFree
                ? <path d="M12 7a5 5 0 0 1 5 5c0 .6-.1 1.3-.4 1.8l2.9 2.9A11.8 11.8 0 0 0 23 12c-1.7-4.4-6-7.5-11-7.5-1.4 0-2.7.3-4 .7l2.2 2.2c.5-.3 1.1-.4 1.8-.4M2 4.3l2.3 2.3.4.4A11.8 11.8 0 0 0 1 12c1.7 4.4 6 7.5 11 7.5 1.5 0 3-.3 4.4-.8l.4.4 2.9 2.9 1.3-1.3L3.3 3zM7.5 9.8 9 11.4v.6a3 3 0 0 0 3 3h.6l1.6 1.6A5 5 0 0 1 7 12c0-.8.2-1.5.5-2.2m4.3-.8 3.2 3.2V12a3 3 0 0 0-3-3z" />
                : <path d="M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10m0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6" />}
            </svg>
            <span className="toggle-text">Spoiler-free</span>
          </button>
          <button className="toggle settings-btn" onClick={() => setSettingsOpen(true)} aria-label={`Settings (country: ${region ? countryName(region) : 'unknown'})`} title="Settings">
            <span className="flag" aria-hidden="true">{region ? flag(region) : '🌐'}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.4 7.4 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7 7 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.4 7.4 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1l.4 2.6h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7" /></svg>
          </button>
        </div>
      </header>

      {index?.source === 'sample' && (
        <div className="notice">
          Showing a sample snapshot. Run <code>npm run ingest</code> with your API keys to load live fixtures and highlights for every competition.
        </div>
      )}

      <div className={`layout${showAside ? ' with-aside' : ''}`}>
        <main>
          {(current || playerWarm) && (
            <section className={`stage${docked ? ' is-docked' : ''}`} ref={stageRef} aria-label="Now playing" hidden={!current}>
              {watching && (
                <button className="watch-back" onClick={toBrowse}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z" /></svg>
                  <span>Matches</span>
                </button>
              )}
              <Player
                videoId={video?.videoId ?? null}
                seq={pb.seq}
                label={current ? matchTitle(current.match) : ''}
                moments={cut?.m ?? null}
                onMoment={setMoment}
                onEnded={onEnded}
                onError={onError}
                onClose={closePlayer}
                onNext={() => dispatch({ type: 'next' })}
                docked={docked}
                onExpand={docked ? () => toStage() : watching ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : undefined}
                tag={watchTag}
                onWatched={trackWatch}
                onProgress={onProgress}
                full={full && !!current}
                onFull={setFull}
                hold={!!current && (at === 'pre' || at === 'post')}
                cover={tableCover}
              />
              {current && <div className="now">
                <div className="now-main">
                  <div className="now-kicker">
                    <i className="comp-dot" style={{ background: current.comp.color }} />
                    {current.comp.name} · {current.roundLabel}
                    {picked && (cut && moment != null
                      ? <span className="kind-tag condensed" title="The key moments of the extended cut, found from YouTube's chapters. It can skip a goal.">{cutLabel(cutKind(picked))} · {fmtDuration(cutSec(picked))}</span>
                      : <span className={`kind-tag ${picked.h.kind}`}>{kindLabel(picked.h.kind)} · {fmtDuration(picked.h.durationSec)}</span>)}
                    {cut && moment != null && <span className="moment-count">Moment {moment + 1} of {cut.m.length}</span>}
                  </div>
                  <h2 className="now-title">{matchTitle(current.match)}</h2>
                  {video && (
                    <p className="yt-meta">
                      {spoilerFree && !revealTitle ? (
                        <button className="linkish" onClick={() => setRevealTitle(true)}>{scrubScore(video.title)} <em>(reveal)</em></button>
                      ) : (
                        <a href={`https://www.youtube.com/watch?v=${video.videoId}`} target="_blank" rel="noreferrer">{video.title}</a>
                      )}
                      <span className="yt-channel">{video.channel}</span>
                    </p>
                  )}
                </div>
                {/* Phones: short or extended for this match (the cards have no chips there). */}
                {nowCuts.some((c) => c.sec != null) && (
                  <div className="now-cuts" role="radiogroup" aria-label="Highlight length for this match">
                    {nowCuts.map(({ k, sec, auto }) => (
                      <button key={k} role="radio" aria-checked={nowKind === k} className={nowKind === k ? 'on' : ''} disabled={sec == null} onClick={() => setNowKind(k)}>
                        {auto ? 'Auto-condensed' : kindLabel(k)}<span>{sec != null ? fmtDuration(sec) : '—'}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="transport">
                  <button className="btn-icon" onClick={() => dispatch({ type: 'prev' })} aria-label="Previous (Shift+P)" title="Previous (Shift+P)">
                    <svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" /></svg>
                  </button>
                  <button className="btn-icon" onClick={() => dispatch({ type: 'next' })} aria-label="Next (Shift+N)" title="Next (Shift+N)">
                    <svg viewBox="0 0 24 24"><path d="m6 18 8.5-6L6 6zM16 6v12h2V6z" /></svg>
                  </button>
                  <button className="btn-icon" onClick={() => setFull(true)} aria-label="Full screen" title="Full screen">
                    <svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7zm-2-4h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z" /></svg>
                  </button>
                  <button className="btn-icon now-close" onClick={closePlayer} aria-label="Stop and close the player" title="Close the player">
                    <svg viewBox="0 0 24 24"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z" /></svg>
                  </button>
                  <label className="switch" title="Play the next match automatically">
                    <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
                    <span className="track"><span className="thumb-dot" /></span>
                    Autoplay
                  </label>
                </div>
              </div>}
              {embedErrors >= 2 && (
                <div className="region-note hint">
                  <span>Several videos wouldn&apos;t play here. If you&apos;re using a VPN or travelling, set the country YouTube sees you in.</span>
                  <button className="btn-ghost sm" onClick={() => { setSettingsOpen(true); setEmbedErrors(0); }}>Check country</button>
                </div>
              )}
            </section>
          )}

          {loadError && (
            <div className="empty-state">
              <h2>No highlight data yet</h2>
              <p>Run <code>npm run sample</code> for the offline snapshot, or <code>npm run ingest</code> with API keys.</p>
            </div>
          )}

          {!index && !loadError && page === 'teams' && <TeamsLoading tabs={null} />}
          {!index && !loadError && page !== 'teams' && (
            <section className="browse" aria-label="Loading highlights" aria-busy="true">
              {/* The same shapes and sizes as the loaded page, so nothing jumps when it arrives. */}
              {!current && <p className="tagline">The whole match week, <span>back to back</span></p>}
              <div className="comp-rail" aria-hidden="true"><span className="cr-item cr-skel" /><span className="cr-item cr-skel" /><span className="cr-item cr-skel" /></div>
              <div className="round-bar" aria-hidden="true">
                <div className="headline">
                  <span className="hl-skel hl-skel-comp" />
                  <span className="hl-skel hl-skel-round" />
                </div>
                <p className="round-meta muted">&nbsp;</p>
                <div className="round-actions">
                  <button className="btn-primary" disabled tabIndex={-1}>
                    <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                    <span className="pa-text">Play all<span className="pa-sub">&nbsp;</span></span>
                  </button>
                  <button className="btn-ghost" disabled tabIndex={-1}>+ Queue all</button>
                </div>
                <div className="quick-prefs" />
              </div>
              <div className="grid loading">
                {Array.from({ length: 6 }, (_, i) => <div key={i} className="card skeleton" />)}
              </div>
            </section>
          )}

          {index && page !== 'teams' && (
            <section className="browse" aria-label="Browse">
              {viewTabs}
              <h1 className="sr-only">{heading}</h1>
              {!current && <p className="tagline">The whole match week, <span>back to back</span></p>}
              {comp && <CompRail comps={index.competitions} current={comp} fresh={fresh} onPick={(c, e) => onNav(e, () => navigate(c, null))} />}
              {comp && (
                <div className="round-bar">
                  {/* One headline: "Premier League / Matchweek 5"; each half is its own picker. */}
                  <div className="headline">
                  <CompSwitcher comps={index.competitions} current={comp} fresh={fresh}
                    onPick={(c, e) => onNav(e, () => navigate(c, null))} />
                  <span className="hl-sep" aria-hidden="true">/</span>
                  <div className="round-nav">
                    <RoundLink comp={comp} roundKey={roundIdx > 0 ? comp.rounds[roundIdx - 1].key : null} label="Previous round" navigate={navigate}>
                      <svg viewBox="0 0 24 24"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4-4.6-4.6z" /></svg>
                    </RoundLink>
                    <RoundPicker comp={comp} roundKey={roundKey} hrefFor={(k) => pathFor(comp, k)}
                      onPick={(k, e) => onNav(e, () => navigate(comp, k))} />
                    <RoundLink comp={comp} roundKey={roundIdx >= 0 && roundIdx < comp.rounds.length - 1 ? comp.rounds[roundIdx + 1].key : null} label="Next round" navigate={navigate}>
                      <svg viewBox="0 0 24 24"><path d="M8.6 16.6 10 18l6-6-6-6-1.4 1.4 4.6 4.6z" /></svg>
                    </RoundLink>
                  </div>
                  </div>
                  {/* Holds its line while the round loads, so the cards don't move down when it fills in. */}
                  {!(round && round.matches.length > 0) && <p className="round-meta muted" aria-hidden="true">&nbsp;</p>}
                  {round && round.matches.length > 0 && (
                    <p className="round-meta muted">
                      <span>{fmtRange(round.matches[0].utcDate, round.matches[round.matches.length - 1].utcDate)}</span>
                      <span>
                        {playable.length}/{round.matches.length} playable{region ? ` in ${flag(region)}` : ''}
                        {blockedHere.length > 0 && <button className="linkish inline" onClick={() => setSettingsOpen(true)}>why?</button>}
                      </span>
                      {roundTotal > 0 && <span className="rm-total">{fmtTotal(roundTotal)}</span>}
                    </p>
                  )}
                  <div className="round-actions">
                    <button className="btn-primary" disabled={!playable.length} onClick={playAll}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                      {/* Phones: a second line under "Play all", what it plays and how long that takes. */}
                      <span className="pa-text">Play all<span className="pa-sub">
                        {playable.length ? `${playable.length} ${playable.length === 1 ? 'match' : 'matches'}${roundTotal > 0 ? ` · ${fmtTotal(roundTotal)}` : ''}` : round ? 'No highlights yet' : '\u00a0'}
                      </span></span>
                    </button>
                    <button className="btn-ghost" disabled={!playable.length} onClick={queueAll}>+ Queue all</button>
                  </div>
                  {/* Phones: the two controls that change the list, by the list (the rest is in Settings). */}
                  <div className="quick-prefs">
                    <div className="seg" role="radiogroup" aria-label="Preferred highlight length">
                      {(['short', 'extended'] as Kind[]).map((k) => (
                        <button key={k} role="radio" aria-checked={pref === k} className={pref === k ? 'on' : ''} onClick={() => setPref(k)}>{kindLabel(k)}</button>
                      ))}
                    </div>
                    <button className={`toggle${spoilerFree ? ' on' : ''}`} aria-pressed={spoilerFree} onClick={() => setSpoilerFree(!spoilerFree)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        {spoilerFree
                          ? <path d="M12 7a5 5 0 0 1 5 5c0 .6-.1 1.3-.4 1.8l2.9 2.9A11.8 11.8 0 0 0 23 12c-1.7-4.4-6-7.5-11-7.5-1.4 0-2.7.3-4 .7l2.2 2.2c.5-.3 1.1-.4 1.8-.4M2 4.3l2.3 2.3.4.4A11.8 11.8 0 0 0 1 12c1.7 4.4 6 7.5 11 7.5 1.5 0 3-.3 4.4-.8l.4.4 2.9 2.9 1.3-1.3L3.3 3zM7.5 9.8 9 11.4v.6a3 3 0 0 0 3 3h.6l1.6 1.6A5 5 0 0 1 7 12c0-.8.2-1.5.5-2.2m4.3-.8 3.2 3.2V12a3 3 0 0 0-3-3z" />
                          : <path d="M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10m0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6" />}
                      </svg>
                      Spoiler-free
                    </button>
                  </div>
                </div>
              )}

              {round && !playable.length && !notYet.length && blockedHere.length > 0 && (
                <div className="region-note">
                  <strong>None of this round&apos;s highlights are licensed on YouTube in {region ? `${flag(region)} ${countryName(region)}` : 'your country'}.</strong>
                  <span> Broadcasters sell highlight rights country by country. Try another competition, or <button className="linkish inline" onClick={() => setSettingsOpen(true)}>change your country</button> if we guessed wrong.</span>
                </div>
              )}

              <div className={`grid${round ? '' : ' loading'}`}>
                {!round && comp && Array.from({ length: 6 }, (_, i) => <div key={i} className="card skeleton" />)}
                {[...playable, ...notYet].map((m, i) => renderCard(m, i < 2))}
              </div>
              {/* A footnote under the cards: it only shows once condensed.json and the round are in,
                  and above the cards it would push them down. */}
              {condensedHere > 0 && (
                <p className="cond-note" title="These matches have no short cut here, so they play the key moments of the extended cut, found from YouTube's chapters.">
                  <sup>*</sup> {condensedHere === 1 ? '1 match' : `${condensedHere} matches`} auto-condensed: key moments only, may skip a goal.
                  <button className="linkish inline" onClick={() => setAutoCondense(false)}>Turn off</button>
                </p>
              )}

              {blockedHere.length > 0 && (playable.length > 0 || notYet.length > 0) && (
                <details className="blocked-group">
                  <summary>
                    Not available in {region ? `${flag(region)} ${countryName(region)}` : 'your country'} <span className="count">{blockedHere.length}</span>
                  </summary>
                  <div className="grid">{blockedHere.map((m) => renderCard(m))}</div>
                </details>
              )}
              {blockedHere.length > 0 && !playable.length && !notYet.length && <div className="grid">{blockedHere.map((m) => renderCard(m))}</div>}
            </section>
          )}

          {index && page === 'teams' && (
            <Suspense fallback={<TeamsLoading tabs={viewTabs} />}>
              <MyTeams index={index} fol={fol} tabs={viewTabs} arrival={teamsArrival} onArrived={() => setTeamsArrival(null)}
                openMyTeams={openMyTeams} pref={pref} region={region} avoid={avoid} cutFor={cutFor} renderCard={renderCard} onPlay={playSlate} />
            </Suspense>
          )}
        </main>

        {showAside && (
          <aside className={`aside${hasUpNext ? '' : ' aside-suggest'}`}>
            {narrow && !current ? (
              <QueueBar state={pb} pref={pref} condensed={cmap} region={region} avoid={avoid} onPlay={playQueue} onClear={() => dispatch({ type: 'clearQueue' })} />
            ) : hasUpNext ? (
              <UpNext state={pb} pref={pref} condensed={cmap} region={region} avoid={avoid} dispatch={queueDispatch}>
                <Suggestions {...suggestProps} />
              </UpNext>
            ) : (
              <QueueSuggestions {...suggestProps} />
            )}
            {watching && (
              <button className="btn-ghost browse-more" onClick={toBrowse}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h4v4H4zm6 0h10v4H10zM4 10h4v4H4zm6 0h10v4H10zm-6 5h4v4H4zm6 0h10v4H10z" /></svg>
                Browse matches
              </button>
            )}
          </aside>
        )}
      </div>

      <footer className="foot muted">
        <p>
          Showing highlights that play in {region ? `${flag(region)} ${countryName(region)}` : 'your country'}.{' '}
          <button className="linkish inline" onClick={() => setSettingsOpen(true)}>Change</button>
        </p>
        <p>
          Videos are embedded from official YouTube channels; Rondo Highlights hosts no video. Football data provided by the Football-Data.org API; Europa League and Nations League fixtures by Highlightly.
          {index && ` Updated ${new Date(index.generatedAt).toLocaleString()}.`}
        </p>
      </footer>

      <Settings
        open={settingsOpen} onClose={() => setSettingsOpen(false)}
        autoplay={autoplay} setAutoplay={setAutoplay}
        pref={pref} setPref={setPref} spoilerFree={spoilerFree} setSpoilerFree={setSpoilerFree}
        autoCondense={autoCondense} setAutoCondense={setAutoCondense}
        tableCards={tableCards} setTableCards={setTableCards}
        detected={detected} detectedFrom={detectedFrom} override={regionOverride} setOverride={(c) => { setRegionOverride(c); setEmbedErrors(0); }}
        account={accountsAvailable ? { name: fol.user ? fol.user.name || fol.user.email : null, open: () => { setSettingsOpen(false); loadAccountSheet(); fol.openAccount(); } } : undefined}
      />
      {fol.ready && <Suspense fallback={null}><AccountSheet f={fol} onEditTeams={() => openMyTeams(true)} /></Suspense>}

      {/* Phones, nothing playing: the queue, from the tab bar's "Up next". */}
      {queueOpen && !current && (
        <div className="sheet-backdrop" onClick={() => setQueueOpen(false)}>
          <div className="sheet queue-sheet" role="dialog" aria-modal="true" aria-label="Up next" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" aria-hidden="true" />
            {hasUpNext ? (
              <UpNext state={pb} pref={pref} condensed={cmap} region={region} avoid={avoid} dispatch={sheetDispatch} />
            ) : (
              <div className="queue-empty">
                <h2>Up next</h2>
                <p className="muted">Nothing queued yet. <strong>Play all</strong> lines up a whole round, and the + on a match adds just that one. Your queue plays back to back, across competitions.</p>
                <button className="btn-ghost" onClick={() => setQueueOpen(false)}>Got it</button>
              </div>
            )}
          </div>
        </div>
      )}

      <TabBar
        active={watching || queueOpen ? 'queue' : page === 'teams' ? 'teams' : 'matches'}
        matchesHref={comp ? pathFor(comp, page === 'round' ? roundKey : null) : '/'}
        teamsHref={accountsAvailable ? TEAMS_PATH : null}
        queued={pb.queue.length} playing={!!current}
        onMatches={tabMatches} onTeams={tabTeams} onQueue={tabQueue} onSettings={() => setSettingsOpen(true)}
      />

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

/** Previous/next round: a real link (crawlable, opens in a new tab), or a disabled button at either end. */
function RoundLink({ comp, roundKey, label, navigate, children }: {
  comp: Competition; roundKey: string | null; label: string;
  navigate: (c: Competition, key: string | null) => void; children: React.ReactNode;
}) {
  if (!roundKey) return <button className="btn-icon" disabled aria-label={label}>{children}</button>;
  return (
    <a className="btn-icon" href={pathFor(comp, roundKey)} aria-label={label} title={label}
      onClick={(e) => onNav(e, () => navigate(comp, roundKey))}>
      {children}
    </a>
  );
}
