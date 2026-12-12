// Sound for the table cards (src/components/TableCard.tsx), in the spirit of a sports
// broadcast's graphics: a beat under the table coming in, risers into big impacts, synth
// stabs, whooshes for things moving. All synthesized with the Web Audio API, so there are no
// files to download or license. A card schedules its whole cue on the audio clock when it
// appears (in step with its animation) and fades it out if it goes early.
//
// Browsers only let a page start audio after a tap or key press, and the cards appear seconds
// after one (the Play button, then a video), so the audio context is created and resumed on
// the viewer's taps and key presses, ready for when a card comes.

/** The shared chain every cue plays into: glue compression, make-up gain, a limiter, a room. */
interface Graph {
  c: BaseAudioContext;
  bus: AudioNode;
  room: AudioNode;
  noise: AudioBuffer;
  drive: Float32Array<ArrayBuffer>;
}

function makeGraph(c: BaseAudioContext): Graph {
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -20;
  glue.ratio.value = 3;
  glue.attack.value = 0.008;
  glue.release.value = 0.2;
  const makeup = c.createGain();
  makeup.gain.value = 1.7;
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 3;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  // The limiter lets the first instant of a hit through: a soft clipper catches it under full scale.
  const clip = c.createWaveShaper();
  const curve = new Float32Array(new ArrayBuffer(2048 * 4));
  for (let i = 0; i < curve.length; i++) curve[i] = 0.94 * Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 1.6 / 0.94);
  clip.curve = curve;
  clip.oversample = '2x';
  const pre = c.createGain();
  pre.gain.value = 1 / 1.6;
  glue.connect(makeup).connect(limiter).connect(pre).connect(clip).connect(c.destination);
  const bus = c.createGain();
  bus.connect(glue);
  const verb = c.createConvolver();
  verb.buffer = impulse(c, 2.2, 3);
  const wet = c.createGain();
  wet.gain.value = 0.4;
  verb.connect(wet).connect(glue);
  const room = c.createGain();
  room.connect(verb);
  const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const drive = new Float32Array(new ArrayBuffer(1024 * 4));
  for (let i = 0; i < drive.length; i++) drive[i] = Math.tanh(((i / (drive.length - 1)) * 2 - 1) * 4);
  return { c, bus, room, noise, drive };
}

/** A room: stereo noise fading away. */
function impulse(c: BaseAudioContext, seconds: number, decay: number) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  }
  return buf;
}

let ctx: AudioContext | null = null;
let graph: Graph | null = null;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch { return null; }
  graph = makeGraph(ctx);
  return ctx;
}

/** On a tap or key press: make sure audio can play later. */
function unlock() {
  const c = ensure();
  if (!c || c.state === 'running') return;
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

/** What a cue is built with: each sound at `at` seconds from the start of the card. */
export interface Synth {
  kick(at: number, gain: number): void;
  clap(at: number, gain: number): void;
  hat(at: number, gain: number): void;
  /** A short pitched hit: a row landing. */
  tok(at: number, freq: number, gain: number): void;
  /** Filtered noise sweeping from `from` to `to` Hz: things moving. */
  whoosh(at: number, dur: number, o: { from: number; to: number; gain: number; pan?: [number, number] }): void;
  /** Noise and a saw climbing for `dur`, into whatever hits at `at + dur`. */
  riser(at: number, dur: number, gain: number): void;
  /** The big hit: kick, a driven sub boom, a crack and a crash. */
  impact(at: number, gain: number): void;
  crash(at: number, gain: number): void;
  /** A synth chord stab (Hz), `len` seconds. */
  stab(at: number, notes: number[], gain: number, len: number): void;
  /** Bright notes one after another: a team going up, down or staying. */
  arp(at: number, notes: number[], gain: number): void;
}

/** Build the sounds into `out` (dry) and `rv` (into the room), starting at `t0` on `c`'s clock. */
function synth(g: Graph, out: AudioNode, rv: AudioNode, t0: number, keep: (n: AudioScheduledSourceNode) => void): Synth {
  const { c, noise } = g;
  const env = (p: AudioParam, at: number, peak: number, attack: number, release: number) => {
    p.setValueAtTime(0.0001, at);
    p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    p.exponentialRampToValueAtTime(0.0001, at + attack + release);
  };
  /** Send a sound's last node out, with `wet` of it into the room. */
  const route = (n: AudioNode, wet = 0) => {
    n.connect(out);
    if (wet > 0) { const s = c.createGain(); s.gain.value = wet; n.connect(s).connect(rv); }
  };
  const osc = (type: OscillatorType, at: number, end: number) => {
    const o = c.createOscillator();
    o.type = type;
    keep(o);
    o.start(at);
    o.stop(end);
    return o;
  };
  const noiseSrc = (at: number, end: number) => {
    const n = c.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    keep(n);
    n.start(at, Math.random());
    n.stop(end);
    return n;
  };
  const filter = (type: BiquadFilterType, freq: number, q = 0.7) => {
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  };
  const gain = () => c.createGain();
  const panner = (from: number, to: number, at: number, dur: number): AudioNode => {
    if (!('createStereoPanner' in c)) return gain();
    const p = c.createStereoPanner();
    p.pan.setValueAtTime(from, at);
    p.pan.linearRampToValueAtTime(to, at + dur);
    return p;
  };

  const s: Synth = {
    kick(at, v) {
      const t = t0 + at;
      const o = osc('sine', t, t + 0.45);
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
      const a = gain();
      env(a.gain, t, v, 0.003, 0.36);
      const sh = c.createWaveShaper();
      sh.curve = g.drive;
      o.connect(sh).connect(a);
      route(a);
      // The beater's click, so it's heard on small speakers.
      const n = noiseSrc(t, t + 0.03);
      const f = filter('bandpass', 3500, 1);
      const b = gain();
      env(b.gain, t, v * 0.35, 0.001, 0.018);
      n.connect(f).connect(b);
      route(b);
    },
    clap(at, v) {
      const t = t0 + at;
      const n = noiseSrc(t, t + 0.3);
      const f = filter('bandpass', 1500, 1.2);
      const hp = filter('highpass', 600);
      const a = gain();
      // Three quick bursts, then the tail.
      a.gain.setValueAtTime(0.0001, t);
      [0, 0.011, 0.022].forEach((d) => {
        a.gain.setValueAtTime(v, t + d);
        a.gain.exponentialRampToValueAtTime(v * 0.25, t + d + 0.009);
      });
      a.gain.setValueAtTime(v * 0.8, t + 0.031);
      a.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      n.connect(f).connect(hp).connect(a);
      route(a, 0.35);
    },
    hat(at, v) {
      const t = t0 + at;
      const n = noiseSrc(t, t + 0.08);
      const f = filter('highpass', 7500);
      const a = gain();
      env(a.gain, t, v, 0.001, 0.05);
      n.connect(f).connect(a);
      route(a);
    },
    tok(at, freq, v) {
      const t = t0 + at;
      const o = osc('triangle', t, t + 0.16);
      o.frequency.setValueAtTime(freq * 1.6, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.025);
      const a = gain();
      env(a.gain, t, v, 0.002, 0.12);
      o.connect(a);
      route(a, 0.15);
    },
    whoosh(at, dur, o) {
      const t = t0 + at;
      const n = noiseSrc(t, t + dur + 0.05);
      const f = filter('bandpass', o.from, 0.9);
      f.frequency.setValueAtTime(o.from, t);
      f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
      const a = gain();
      a.gain.setValueAtTime(0.0001, t);
      a.gain.exponentialRampToValueAtTime(o.gain, t + dur * 0.45);
      a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const [p0, p1] = o.pan ?? [0, 0];
      const pn = panner(p0, p1, t, dur);
      n.connect(f).connect(a).connect(pn);
      route(pn, 0.2);
    },
    riser(at, dur, v) {
      const t = t0 + at;
      const end = t + dur;
      const n = noiseSrc(t, end);
      const f = filter('bandpass', 400, 2.5);
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(7000, end);
      const a = gain();
      a.gain.setValueAtTime(0.0001, t);
      a.gain.exponentialRampToValueAtTime(v, end - 0.01);
      a.gain.linearRampToValueAtTime(0, end);
      n.connect(f).connect(a);
      route(a, 0.25);
      for (const det of [-12, 12]) {
        const o = osc('sawtooth', t, end);
        o.detune.value = det;
        o.frequency.setValueAtTime(110, t);
        o.frequency.exponentialRampToValueAtTime(880, end);
        const lp = filter('lowpass', 500, 3);
        lp.frequency.setValueAtTime(500, t);
        lp.frequency.exponentialRampToValueAtTime(6000, end);
        const b = gain();
        b.gain.setValueAtTime(0.0001, t);
        b.gain.exponentialRampToValueAtTime(v * 0.22, end - 0.01);
        b.gain.linearRampToValueAtTime(0, end);
        o.connect(lp).connect(b);
        route(b, 0.2);
      }
    },
    impact(at, v) {
      const t = t0 + at;
      s.kick(at, v);
      // Sub boom, driven so it carries on a phone.
      const o = osc('sine', t, t + 1.6);
      o.frequency.setValueAtTime(90, t);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.9);
      const sh = c.createWaveShaper();
      sh.curve = g.drive;
      const a = gain();
      env(a.gain, t, v * 0.9, 0.004, 1.4);
      o.connect(sh).connect(a);
      route(a, 0.2);
      // The crack.
      const n = noiseSrc(t, t + 0.4);
      const f = filter('bandpass', 2200, 0.8);
      const b = gain();
      env(b.gain, t, v * 0.7, 0.002, 0.3);
      n.connect(f).connect(b);
      route(b, 0.6);
      s.crash(at, v * 0.35);
    },
    crash(at, v) {
      const t = t0 + at;
      const n = noiseSrc(t, t + 2);
      const f = filter('highpass', 4500);
      const a = gain();
      env(a.gain, t, v, 0.003, 1.8);
      n.connect(f).connect(a);
      route(a, 0.4);
    },
    stab(at, notes, v, len) {
      const t = t0 + at;
      const each = v / Math.sqrt(notes.length);
      notes.forEach((fr, i) => {
        const voices: [OscillatorType, number, number][] = [['sawtooth', fr, -9], ['sawtooth', fr, 9], ...(i === 0 ? [['square', fr / 2, 0] as [OscillatorType, number, number]] : [])];
        for (const [type, f0, det] of voices) {
          const o = osc(type, t, t + len + 0.1);
          o.frequency.value = f0;
          o.detune.value = det;
          const lp = filter('lowpass', 300, 3);
          lp.frequency.setValueAtTime(300, t);
          lp.frequency.exponentialRampToValueAtTime(6500, t + 0.012);
          lp.frequency.exponentialRampToValueAtTime(1400, t + len);
          const a = gain();
          env(a.gain, t, each * (type === 'square' ? 0.6 : 0.5), 0.004, len);
          o.connect(lp).connect(a);
          route(a, 0.45);
        }
      });
    },
    arp(at, notes, v) {
      notes.forEach((fr, i) => {
        const t = t0 + at + i * 0.09;
        const len = i === notes.length - 1 ? 0.45 : 0.1;
        for (const [type, mult] of [['square', 1], ['sawtooth', 2]] as const) {
          const o = osc(type, t, t + len + 0.05);
          o.frequency.value = fr * mult;
          const lp = filter('lowpass', 3500, 1);
          const a = gain();
          env(a.gain, t, v * (mult === 1 ? 0.5 : 0.18), 0.003, len);
          o.connect(lp).connect(a);
          route(a, 0.4);
        }
      });
    },
  };
  return s;
}

export interface Cue {
  /** Fade out and stop (the card went early, or the sound was turned off). */
  stop(): void;
}

/** Play a cue at `volume` (0-1); null when audio can't play (no tap yet, muted, unsupported). */
export function playCue(volume: number, build: (s: Synth) => void): Cue | null {
  const c = ensure();
  if (!c || !graph || volume <= 0) return null;
  if (c.state !== 'running') { c.resume().catch(() => {}); return null; }
  const out = c.createGain();
  out.gain.value = volume;
  const rv = c.createGain();
  rv.gain.value = volume;
  out.connect(graph.bus);
  rv.connect(graph.room);
  const nodes: AudioScheduledSourceNode[] = [];
  build(synth(graph, out, rv, c.currentTime + 0.03, (n) => nodes.push(n)));
  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      const now = c.currentTime;
      for (const p of [out.gain, rv.gain]) {
        p.cancelScheduledValues(now);
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(0, now + 0.15);
      }
      setTimeout(() => {
        for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } }
        out.disconnect();
        rv.disconnect();
      }, 400);
    },
  };
}

/** Render a cue offline (for checking its levels; nothing on the site uses it). */
export async function renderCue(build: (s: Synth) => void, seconds: number, rate = 44100): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const g = makeGraph(off);
  const out = off.createGain();
  const rv = off.createGain();
  out.connect(g.bus);
  rv.connect(g.room);
  build(synth(g, out, rv, 0.03, () => {}));
  return off.startRendering();
}
