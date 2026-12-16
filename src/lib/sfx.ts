// Sound for the table cards (src/components/TableCard.tsx): recorded cues in public/sfx, cut
// to each card's steps, fetched and decoded ahead of the card and played with the Web Audio API
// at the video's volume. They're mastered already (about -16 LUFS), so they go straight out.
//
// Browsers only let a page start audio after a tap or key press, and the cards appear seconds
// after one (the Play button, then a video), so the audio context is created and resumed on
// the viewer's taps and key presses, ready for when a card comes.

let ctx: AudioContext | null = null;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch { return null; }
  return ctx;
}

let held = false;

/**
 * Pause or resume the cards' sound (a card paused by the viewer): the audio clock stops, so a
 * cue picks up where it was, still on its card's steps.
 */
export function holdAudio(on: boolean) {
  held = on;
  if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {});
}

/** On a tap or key press: make sure audio can play later (not while a card is paused). */
function unlock() {
  const c = ensure();
  if (!c || held || c.state === 'running') return;
  c.resume().catch(() => {});
  // iOS starts the context only once something has played inside the gesture.
  const s = c.createBufferSource();
  s.buffer = c.createBuffer(1, 1, 22050);
  s.connect(c.destination);
  s.start(0);
}

if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true, passive: true });
}

export interface Cue {
  /** Fade out and stop (the card went early, or the sound was turned off). */
  stop(): void;
}

const files = new Map<string, Promise<AudioBuffer | null>>();

/** Fetch and decode a cue ahead of the card that plays it. */
export function preloadFile(url: string): Promise<AudioBuffer | null> {
  let p = files.get(url);
  if (!p) {
    const c = ensure();
    p = !c ? Promise.resolve(null) : fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => new Promise<AudioBuffer>((res, rej) => c.decodeAudioData(b, res, rej)))
      .catch(() => { files.delete(url); return null; });
    files.set(url, p);
  }
  return p;
}

/**
 * Play a cue from when the card appears. If it's still loading, it starts when it arrives,
 * that far in (so it stays on the card's steps), or not at all past a second.
 */
export function playFile(volume: number, url: string): Cue | null {
  const c = ensure();
  if (!c || volume <= 0) return null;
  if (c.state !== 'running') { c.resume().catch(() => {}); return null; }
  const asked = c.currentTime;
  const out = c.createGain();
  out.gain.value = volume;
  out.connect(c.destination);
  let src: AudioBufferSourceNode | null = null;
  let stopped = false;
  preloadFile(url).then((buf) => {
    const late = c.currentTime - asked;
    if (stopped || !buf || late > 1) return;
    src = c.createBufferSource();
    src.buffer = buf;
    src.connect(out);
    src.start(c.currentTime + 0.02, late);
  });
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0, now + 0.15);
      setTimeout(() => { try { src?.stop(); } catch { /* not started */ } out.disconnect(); }, 400);
    },
  };
}
