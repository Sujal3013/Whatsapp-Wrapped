import type { Music } from "./look";
import type { Slide } from "./story";

/**
 * Original background music, composed here and played by the browser itself. No audio files,
 * nothing to license and nothing to download. Each track is three layers (bed, beat, lead),
 * mixed live so the music follows the film: quiet for the opening and credits, full in between.
 */
type Note = [beat: number, midi: number, beats: number];
interface Track {
  bpm: number;
  /** Late off-beats, 0 is straight. */
  swing: number;
  /** One chord a bar, lowest note first. */
  chords: number[][];
  /** One phrase a bar. */
  melody: Note[][];
  bed: (k: Kit, bar: number, chord: number[], again: boolean) => void;
  beat: (k: Kit, bar: number, again: boolean) => void;
  lead: (k: Kit, at: number, midi: number, seconds: number) => void;
  mix: [bed: number, beat: number, lead: number];
}

const RATE = 32_000;
const TAIL = 3;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The instruments. Times are in seconds from the start of the loop. */
class Kit {
  private noise: AudioBuffer;
  dry: GainNode;
  wet: GainNode;

  /** `first` is the bar this section starts on. */
  constructor(public c: OfflineAudioContext, public track: Track, reverb: number, private first: number) {
    this.noise = c.createBuffer(1, RATE, RATE);
    const n = this.noise.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < n.length; i++) n[i] = ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
    // Takes out the inaudible offset that some instruments leave behind.
    const clean = c.createBiquadFilter();
    clean.type = "highpass";
    clean.frequency.value = 28;
    clean.connect(c.destination);
    this.dry = c.createGain();
    this.dry.connect(clean);
    this.wet = c.createGain();
    this.wet.gain.value = reverb;
    const room = c.createConvolver();
    const impulse = c.createBuffer(2, RATE * 2.2, RATE);
    for (let ch = 0; ch < 2; ch++) {
      const d = impulse.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const r = ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
        low += (r - low) * 0.35;
        d[i] = low * (1 - i / d.length) ** 3;
      }
    }
    room.buffer = impulse;
    this.wet.connect(room).connect(clean);
  }

  /** Seconds at which a beat falls, with swing on the off-beats. */
  at(bar: number, beat: number) {
    const off = Math.abs((beat % 1) - 0.5) < 0.01 ? this.track.swing : 0;
    return (((bar - this.first) * 4 + beat + off) * 60) / this.track.bpm;
  }
  len = (beats: number) => (beats * 60) / this.track.bpm;

  private out(at: number, level: number, attack: number, decay: number, pan = 0) {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    g.gain.setTargetAtTime(0, at + attack, decay / 4);
    const p = this.c.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    p.connect(this.dry);
    p.connect(this.wet);
    return g;
  }
  private osc(type: OscillatorType, freq: number, at: number, end: number, to: AudioNode, detune = 0) {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(to);
    o.start(at);
    o.stop(end);
    return o;
  }
  private low(freq: number, to: AudioNode, q = 0.5) {
    const f = this.c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(to);
    return f;
  }
  private hiss(at: number, seconds: number, type: BiquadFilterType, freq: number, q: number, level: number, pan = 0) {
    const s = this.c.createBufferSource();
    s.buffer = this.noise;
    const f = this.c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    s.connect(f).connect(this.out(at, level, 0.002, seconds, pan));
    s.start(at, (at * 7.3) % 0.5, seconds * 2);
  }

  piano(at: number, midi: number, seconds: number, v = 1, pan = (midi - 64) / 60) {
    const f = hz(midi);
    const decay = Math.max(0.9, Math.min(3.2, seconds * 2.2));
    const soft = this.low(1500 + v * 900, this.out(at, 0.2 * v, 0.006, decay, pan));
    for (const [n, a] of [[1, 1], [2, 0.36], [3, 0.14], [4, 0.06]]) {
      const g = this.c.createGain();
      g.gain.setValueAtTime(a, at);
      g.gain.setTargetAtTime(a * 0.15, at, decay / (2 + n));
      g.connect(soft);
      this.osc("sine", f * n * (1 + n * n * 0.00012), at, at + decay * 1.4, g, n % 2 ? 2 : -2);
    }
    this.hiss(at, 0.03, "lowpass", 700, 0.5, 0.03 * v, pan);
  }
  mallet(at: number, midi: number, v = 1, pan = 0) {
    const f = hz(midi);
    this.osc("sine", f, at, at + 0.9, this.out(at, 0.26 * v, 0.003, 0.55, pan));
    this.osc("sine", f * 3.93, at, at + 0.2, this.out(at, 0.08 * v, 0.002, 0.1, pan));
    if (f < 1200) this.osc("sine", f * 9.2, at, at + 0.1, this.out(at, 0.025 * v, 0.001, 0.04, pan));
  }
  keys(at: number, midi: number, seconds: number, v = 1, pan = 0) {
    const f = hz(midi);
    const end = at + seconds + 1;
    const g = this.out(at, 0.15 * v, 0.008, seconds * 2.4 + 0.5, pan);
    const carrier = this.osc("sine", f, at, end, this.low(2400, g));
    const depth = this.c.createGain();
    depth.gain.setValueAtTime(f * 1.5 * v, at);
    depth.gain.setTargetAtTime(f * 0.18, at, 0.22);
    depth.connect(carrier.frequency);
    this.osc("sine", f, at, end, depth);
  }
  pluck(at: number, midi: number, v = 1, pan = 0) {
    const g = this.out(at, 0.13 * v, 0.004, 0.42, pan);
    const f = this.low(600, g, 2);
    f.frequency.setValueAtTime(3600, at);
    f.frequency.setTargetAtTime(500, at, 0.07);
    this.osc("sawtooth", hz(midi), at, at + 0.6, f, -5);
    this.osc("triangle", hz(midi), at, at + 0.6, f, 5);
  }
  pad(at: number, notes: number[], seconds: number, v = 1, cut = 750) {
    notes.forEach((midi, i) => {
      const g = this.c.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.034 * v, at + Math.min(0.7, seconds * 0.35));
      g.gain.setValueAtTime(0.034 * v, at + seconds * 0.8);
      g.gain.linearRampToValueAtTime(0, at + seconds * 1.15);
      const p = this.c.createStereoPanner();
      p.pan.value = (i / Math.max(1, notes.length - 1) - 0.5) * 0.9;
      g.connect(p);
      p.connect(this.dry);
      p.connect(this.wet);
      const f = this.low(cut, g);
      for (const d of [-7, 7]) this.osc("sawtooth", hz(midi), at, at + seconds * 1.2, f, d);
    });
  }
  bass(at: number, midi: number, seconds: number, v = 1) {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.24 * v, at + 0.012);
    g.gain.setTargetAtTime(0.15 * v, at + 0.02, 0.15);
    g.gain.setTargetAtTime(0, at + seconds * 0.85, 0.05);
    g.connect(this.dry);
    const f = this.low(520, g);
    this.osc("sine", hz(midi), at, at + seconds + 0.4, g);
    this.osc("triangle", hz(midi), at, at + seconds + 0.4, f);
  }
  flute(at: number, midi: number, seconds: number, v = 1) {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.15 * v, at + 0.07);
    g.gain.setTargetAtTime(0.12 * v, at + 0.1, 0.3);
    g.gain.setTargetAtTime(0, at + seconds * 0.9, 0.06);
    g.connect(this.dry);
    g.connect(this.wet);
    const end = at + seconds + 0.5;
    const f = hz(midi);
    const vib = this.c.createGain();
    vib.gain.setValueAtTime(0, at);
    vib.gain.linearRampToValueAtTime(f * 0.007, at + Math.min(0.5, seconds));
    this.osc("sine", 5.2, at, end, vib);
    for (const [n, a] of [[1, 1], [2, 0.22], [3, 0.07]]) {
      const h = this.c.createGain();
      h.gain.value = a;
      h.connect(g);
      const o = this.osc("sine", f * n, at, end, h);
      // Slides up into each note, the way a bamboo flute is played.
      o.frequency.setValueAtTime(f * n * 0.96, at);
      o.frequency.exponentialRampToValueAtTime(f * n, at + 0.07);
      vib.connect(o.frequency);
    }
    this.hiss(at, Math.min(0.25, seconds), "bandpass", f * 2, 1.5, 0.02 * v);
  }
  kick(at: number, v = 1) {
    const o = this.osc("sine", 120, at, at + 0.4, this.out(at, 0.6 * v, 0.003, 0.26));
    o.frequency.setValueAtTime(130, at);
    o.frequency.exponentialRampToValueAtTime(46, at + 0.09);
  }
  snap = (at: number, v = 1) => {
    for (const d of [0, 0.011, 0.021]) this.hiss(at + d, 0.07, "bandpass", 1900, 1.4, 0.26 * v, 0.1);
  };
  brush = (at: number, v = 1) => this.hiss(at, 0.16, "bandpass", 1500, 0.6, 0.2 * v, -0.1);
  hat = (at: number, v = 1) => this.hiss(at, 0.05, "highpass", 7000, 0.7, 0.1 * v, 0.25);
  shaker = (at: number, v = 1) => this.hiss(at, 0.07, "bandpass", 5200, 0.8, 0.09 * v, -0.3);
  crackle(bar: number) {
    const from = this.at(bar, 0);
    for (let t = 0.05, i = bar * 9 + 1; t < this.len(4); i++, t += 0.09 + ((i * 37) % 23) / 60) this.hiss(from + t, 0.006, "highpass", 2500, 0.5, 0.012 + ((i * 13) % 7) / 500, ((i * 29) % 11) / 11 - 0.5);
  }
  /** Hand drums: a deep bend for the left hand and a ringing tap for the right. */
  dha(at: number, v = 1) {
    const o = this.osc("sine", 88, at, at + 0.6, this.out(at, 0.5 * v, 0.004, 0.42, -0.15));
    o.frequency.setValueAtTime(74, at);
    o.frequency.exponentialRampToValueAtTime(104, at + 0.16);
    this.na(at, v * 0.8);
  }
  na(at: number, v = 1) {
    this.osc("sine", 587, at, at + 0.4, this.out(at, 0.12 * v, 0.002, 0.24, 0.2));
    this.osc("sine", 880, at, at + 0.2, this.out(at, 0.05 * v, 0.002, 0.1, 0.2));
    this.hiss(at, 0.02, "bandpass", 2600, 1, 0.12 * v, 0.2);
  }
  ti = (at: number, v = 1) => this.hiss(at, 0.035, "bandpass", 1300, 2, 0.2 * v, 0.2);
}

const TRACKS: Record<Music, Track> = {
  warm: {
    bpm: 80, swing: 0, mix: [1, 0.55, 0.85],
    chords: [[38, 57, 62, 64, 66], [37, 57, 61, 64, 69], [35, 54, 62, 66, 69], [31, 55, 59, 62, 69], [42, 57, 62, 66, 69], [40, 55, 59, 62, 67], [33, 57, 62, 64, 69], [33, 57, 61, 64, 69]],
    melody: [
      [[0, 78, 1.5], [1.5, 76, 0.5], [2, 74, 2]], [[0, 76, 1.5], [1.5, 73, 0.5], [2, 69, 2]], [[0, 74, 1], [1, 73, 0.5], [1.5, 74, 0.5], [2, 78, 2]], [[0, 74, 1.5], [1.5, 71, 0.5], [2, 71, 2]],
      [[0, 78, 1], [1, 81, 1], [2, 78, 1], [3, 74, 1]], [[0, 79, 1.5], [1.5, 78, 0.5], [2, 76, 2]], [[0, 74, 1], [1, 76, 1], [2, 74, 2]], [[0, 73, 3]],
    ],
    bed(k, bar, [root, ...up], again) {
      k.piano(k.at(bar, 0), root, k.len(4), 0.9, -0.2);
      [0, 1, 2, 3, 2, 1, 3, 2].forEach((n, i) => k.piano(k.at(bar, i / 2), up[n], k.len(0.9), i % 4 ? 0.42 : 0.58));
      k.pad(k.at(bar, 0), up, k.len(4), again ? 0.8 : 0.5);
    },
    beat(k, bar) {
      k.kick(k.at(bar, 0), 0.55);
      k.kick(k.at(bar, 2.5), 0.3);
      for (const b of [1, 3]) k.brush(k.at(bar, b), 0.7);
      for (let b = 0; b < 4; b += 0.5) k.shaker(k.at(bar, b), b % 1 ? 0.9 : 0.5);
    },
    lead: (k, at, midi, s) => k.piano(at, midi, s * 1.3, 0.95, 0.15),
  },
  playful: {
    bpm: 108, swing: 0.12, mix: [0.95, 0.8, 1.3],
    chords: [[36, 60, 64, 67], [33, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67], [36, 60, 64, 67], [40, 59, 64, 68], [41, 60, 65, 69], [43, 59, 65, 67]],
    melody: [
      [[0, 76, 0.5], [0.5, 79, 0.5], [1.5, 76, 0.5], [2, 72, 1], [3, 74, 0.5], [3.5, 76, 0.5]], [[0, 72, 0.5], [0.5, 69, 0.5], [1.5, 72, 0.5], [2, 69, 1.5]],
      [[0, 69, 0.5], [0.5, 72, 0.5], [1.5, 77, 0.5], [2, 76, 0.5], [2.5, 74, 0.5], [3, 72, 1]], [[0, 74, 0.5], [0.5, 79, 0.5], [1.5, 74, 0.5], [2, 71, 1.5]],
      [[0, 76, 0.5], [0.5, 79, 0.5], [1.5, 76, 0.5], [2, 72, 1], [3, 74, 0.5], [3.5, 76, 0.5]], [[0, 76, 0.5], [0.5, 80, 0.5], [1.5, 76, 0.5], [2, 83, 1], [3, 80, 0.5], [3.5, 76, 0.5]],
      [[0, 81, 0.5], [0.5, 77, 0.5], [1.5, 81, 0.5], [2, 79, 0.5], [2.5, 77, 0.5], [3, 76, 0.5], [3.5, 74, 0.5]], [[0, 74, 1], [1, 71, 0.5], [1.5, 74, 0.5], [2, 79, 1.5]],
    ],
    bed(k, bar, [root, ...up]) {
      k.bass(k.at(bar, 0), root, k.len(0.7));
      k.bass(k.at(bar, 1.5), root, k.len(0.4), 0.7);
      k.bass(k.at(bar, 2), root + 7, k.len(0.7), 0.85);
      k.bass(k.at(bar, 3.5), root + 12, k.len(0.35), 0.6);
      for (const b of [0.5, 1.5, 2.5, 3.5]) up.forEach((m, i) => k.mallet(k.at(bar, b), m, 0.5, i * 0.3 - 0.3));
    },
    beat(k, bar, again) {
      k.kick(k.at(bar, 0), 0.8);
      k.kick(k.at(bar, 2), 0.7);
      if (bar % 2) k.kick(k.at(bar, 2.5), 0.5);
      for (const b of [1, 3]) k.snap(k.at(bar, b), 0.85);
      for (let b = 0; b < 4; b += 0.5) k.shaker(k.at(bar, b), b % 1 ? 1 : 0.5);
      if (again && bar % 4 === 3) for (const b of [3.25, 3.5, 3.75]) k.snap(k.at(bar, b), 0.4);
    },
    lead: (k, at, midi) => (k.mallet(at, midi + 12, 0.75, 0.15), k.mallet(at, midi, 0.5, -0.1)),
  },
  dreamy: {
    bpm: 74, swing: 0.14, mix: [0.9, 0.75, 1.9],
    chords: [[31, 58, 62, 65, 69], [36, 58, 62, 64, 67], [41, 57, 60, 64, 67], [38, 57, 60, 64, 65], [34, 57, 62, 65, 69], [33, 55, 60, 64, 67], [31, 58, 62, 65, 69], [36, 58, 60, 65, 67]],
    melody: [
      [[0.5, 74, 0.5], [1, 77, 0.5], [1.5, 81, 1.5]], [[0.5, 79, 1], [2, 76, 1.5]], [[0.5, 72, 0.5], [1, 76, 0.5], [1.5, 79, 1], [3, 77, 1]], [[1, 76, 0.5], [1.5, 74, 2]],
      [[0.5, 74, 0.5], [1, 77, 0.5], [1.5, 81, 1.5]], [[0.5, 79, 1], [2, 76, 1], [3, 72, 1]], [[0, 74, 1], [1.5, 77, 0.5], [2, 74, 1], [3.5, 72, 0.5]], [[0, 74, 3]],
    ],
    bed(k, bar, [root, ...up], again) {
      up.forEach((m, i) => k.keys(k.at(bar, 0) + i * 0.018, m, k.len(2.2), 0.62, i * 0.2 - 0.3));
      up.forEach((m, i) => k.keys(k.at(bar, 2.5) + i * 0.012, m, k.len(1.2), 0.42, i * 0.2 - 0.3));
      k.bass(k.at(bar, 0), root, k.len(1.6), 0.95);
      k.bass(k.at(bar, 2.5), root, k.len(0.9), 0.7);
      if (again) k.pad(k.at(bar, 0), up, k.len(4), 0.45, 600);
    },
    beat(k, bar) {
      k.kick(k.at(bar, 0), 0.75);
      k.kick(k.at(bar, 2.5), 0.55);
      if (bar % 2) k.kick(k.at(bar, 1.75), 0.3);
      for (const b of [1, 3]) k.brush(k.at(bar, b), 1.1);
      for (let b = 0; b < 4; b += 0.5) k.hat(k.at(bar, b), b % 1 ? 0.4 : 0.65);
      k.crackle(bar);
    },
    lead: (k, at, midi, s) => k.keys(at, midi, s, 0.8, 0.2),
  },
  upbeat: {
    bpm: 116, swing: 0, mix: [0.9, 0.75, 1.25],
    chords: [[43, 59, 62, 67], [38, 57, 62, 66], [40, 59, 64, 67], [36, 60, 64, 67], [43, 59, 62, 67], [38, 57, 62, 66], [36, 60, 64, 67], [38, 57, 62, 66]],
    melody: [
      [[0, 79, 0.75], [0.75, 78, 0.75], [1.5, 74, 0.5], [2, 71, 1], [3, 74, 1]], [[0, 78, 0.75], [0.75, 74, 0.75], [1.5, 69, 0.5], [2, 74, 2]],
      [[0, 79, 0.75], [0.75, 83, 0.75], [1.5, 79, 0.5], [2, 76, 1], [3, 79, 1]], [[0, 76, 0.75], [0.75, 79, 0.75], [1.5, 76, 0.5], [2, 72, 2]],
      [[0, 79, 0.75], [0.75, 78, 0.75], [1.5, 74, 0.5], [2, 71, 1], [3, 74, 1]], [[0, 78, 0.75], [0.75, 74, 0.75], [1.5, 69, 0.5], [2, 74, 2]],
      [[0, 84, 0.75], [0.75, 83, 0.75], [1.5, 79, 0.5], [2, 76, 2]], [[0, 78, 0.75], [0.75, 81, 0.75], [1.5, 78, 0.5], [2, 74, 2]],
    ],
    bed(k, bar, [root, ...up], again) {
      for (let b = 0; b < 4; b += 0.5) k.bass(k.at(bar, b), root, k.len(0.4), b % 1 ? 0.65 : 0.85);
      [0, 1, 2, 1, 0, 2, 1, 2].forEach((n, i) => k.pluck(k.at(bar, i / 2), up[n] + (again && i % 4 === 3 ? 12 : 0), 0.75, i % 2 ? 0.35 : -0.35));
      k.pad(k.at(bar, 0), up, k.len(4), 0.7, 900);
    },
    beat(k, bar, again) {
      for (let b = 0; b < 4; b++) k.kick(k.at(bar, b), 0.85);
      for (const b of [1, 3]) k.snap(k.at(bar, b), 1);
      for (let b = 0.5; b < 4; b++) k.hat(k.at(bar, b), 1);
      if (again) for (let b = 0.25; b < 4; b += 0.5) k.shaker(k.at(bar, b), 0.5);
    },
    lead: (k, at, midi, s) => (k.pluck(at, midi, 1.15, 0.1), k.mallet(at, midi + 12, 0.3, -0.2), k.keys(at, midi, s, 0.45, 0)),
  },
  festive: {
    bpm: 100, swing: 0.04, mix: [0.95, 0.9, 0.85],
    chords: [[38, 57, 62, 66], [38, 57, 62, 66], [35, 59, 62, 66], [33, 57, 61, 64], [38, 57, 62, 66], [38, 57, 62, 66], [31, 59, 62, 67], [38, 57, 62, 66]],
    melody: [
      [[0, 74, 1], [1, 76, 0.5], [1.5, 78, 1.5], [3, 76, 0.5], [3.5, 74, 0.5]], [[0, 81, 2], [2, 78, 0.5], [2.5, 76, 0.5], [3, 78, 1]],
      [[0, 83, 1], [1, 81, 0.5], [1.5, 78, 1], [2.5, 76, 0.5], [3, 78, 1]], [[0, 76, 3]],
      [[0, 78, 0.5], [0.5, 81, 0.5], [1, 83, 1], [2, 86, 1.5], [3.5, 83, 0.5]], [[0, 81, 1.5], [1.5, 83, 0.5], [2, 81, 0.5], [2.5, 78, 0.5], [3, 76, 1]],
      [[0, 74, 0.5], [0.5, 76, 0.5], [1, 78, 1], [2, 76, 0.5], [2.5, 74, 0.5], [3, 71, 1]], [[0, 74, 3.5]],
    ],
    bed(k, bar, [root, ...up]) {
      // A plucked drone under soft reed chords.
      [45, 50, 50, 38].forEach((m, i) => k.piano(k.at(bar, i), m, k.len(2.5), 0.42, (i - 1.5) * 0.3));
      k.pad(k.at(bar, 0), up, k.len(4), 1, 1000);
      k.bass(k.at(bar, 0), root, k.len(1.8), 0.8);
      k.bass(k.at(bar, 2.5), root, k.len(1), 0.6);
    },
    beat(k, bar, again) {
      // Keherwa: dha ge na ti, na ka dhi na.
      const b = (n: number) => k.at(bar, n);
      k.dha(b(0), 1);
      k.dha(b(0.5), 0.45);
      k.na(b(1), 1);
      k.ti(b(1.5), 0.7);
      k.na(b(2), 0.9);
      k.ti(b(2.5), 0.8);
      k.dha(b(3), 0.8);
      k.na(b(3.5), 0.9);
      if (bar % 4 === 3) for (const n of [2.25, 2.75, 3.25, 3.75]) k.na(b(n), 0.55);
      if (again) for (const n of [1, 3]) k.snap(b(n), 0.45);
      for (let n = 0; n < 4; n += 0.5) k.shaker(b(n), n % 1 ? 0.7 : 0.4);
    },
    lead: (k, at, midi, s) => k.flute(at, midi, s),
  },
};

const LAYERS = ["bed", "beat", "lead"] as const;
type Layer = (typeof LAYERS)[number];
/** How loud each layer is in each scene. */
const SCORE: Partial<Record<Slide["id"] | "guess", [number, number, number]>> = {
  opening: [1, 0, 0.9],
  total: [1, 0.8, 0],
  guess: [0.8, 0.45, 0],
  personality: [1, 1, 1],
  summary: [1, 0, 0.85],
};
const USUAL: [number, number, number] = [1, 1, 0.75];

type Rendered = Record<Layer, AudioBuffer>;
let latest: { id: Music; made: Promise<Rendered> } | null = null;

const BARS = 16;
/** Sections are rendered side by side, which is several times faster than one long take. */
const SECTION = 2;
/** Plays a track once into memory. Sixteen bars, the second eight a little fuller. */
export function render(id: Music): Promise<Rendered> {
  if (latest?.id === id) return latest.made;
  // About 30 MB each, and a film only needs one.
  const mine = (latest = { id, made: compose(TRACKS[id]) });
  mine.made.catch(() => { if (latest === mine) latest = null; });
  return mine.made;
}

/** Runs the jobs a few at a time, as each section needs a thread and some memory, and phones have little of both. */
async function few(jobs: (() => Promise<void>)[]) {
  const queue = [...jobs];
  const lanes = Math.max(2, Math.min(8, navigator.hardwareConcurrency || 4));
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  }));
}

async function compose(track: Track): Promise<Rendered> {
  const bar = (4 * 60 * RATE) / track.bpm;
  const loop = Math.round(BARS * bar);
  const layers = LAYERS.map(() => new AudioBuffer({ length: loop, numberOfChannels: 2, sampleRate: RATE }));
  await few(
    LAYERS.flatMap((layer, n) =>
      Array.from({ length: BARS / SECTION }, (_, s) => async () => {
        const first = s * SECTION;
        const c = new OfflineAudioContext(2, Math.ceil(SECTION * bar) + TAIL * RATE, RATE);
        const k = new Kit(c, track, [0.3, 0.1, 0.42][n], first);
        for (let b = first; b < first + SECTION; b++) {
          const again = b >= BARS / 2;
          if (layer === "bed") track.bed(k, b, track.chords[b % 8], again);
          else if (layer === "beat") track.beat(k, b, again);
          else for (const [beat, midi, beats] of track.melody[b % 8]) track.lead(k, k.at(b, beat), midi, k.len(beats));
        }
        const take = await c.startRendering();
        // Lay the section in place. Ringing notes run on into the next one, and from the last back to the first.
        const from = Math.round(first * bar);
        for (let ch = 0; ch < 2; ch++) {
          const src = take.getChannelData(ch);
          const to = layers[n].getChannelData(ch);
          for (let i = 0, at = from; i < src.length; i++) {
            to[at] += src[i] * track.mix[n];
            if (++at === loop) at = 0;
          }
        }
      }),
    ),
  );
  // Same loudness for every track, and no clipping when all layers play.
  const data = layers.flatMap((l) => [l.getChannelData(0), l.getChannelData(1)]);
  let sum = 0;
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) {
    const [a, b, c] = [data[ch], data[2 + ch], data[4 + ch]];
    for (let i = 0; i < loop; i++) {
      const v = a[i] + b[i] + c[i];
      sum += v * v;
      if (v > peak) peak = v;
      else if (-v > peak) peak = -v;
    }
  }
  const gain = Math.min(0.13 / Math.sqrt(sum / (loop * 2)), 0.95 / peak);
  for (const d of data) for (let i = 0; i < loop; i++) d[i] *= gain;
  return Object.fromEntries(LAYERS.map((l, n) => [l, layers[n]])) as Rendered;
}

/** Seconds for one beat. */
export const beat = (id: Music) => 60 / TRACKS[id].bpm;

/** The music for a whole film in one piece, following its scenes the way the player does. */
export async function mixdown(id: Music, cues: { scene: Slide["id"]; at: number }[], seconds: number, rate: number): Promise<AudioBuffer> {
  const layers = await render(id);
  const c = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const out = c.createGain();
  out.gain.setValueAtTime(0, 0);
  out.gain.linearRampToValueAtTime(1, 0.25);
  out.gain.setValueAtTime(1, Math.max(0.25, seconds - 2));
  out.gain.linearRampToValueAtTime(0, seconds);
  out.connect(c.destination);
  LAYERS.forEach((layer, i) => {
    const gain = c.createGain();
    cues.forEach(({ scene, at }, n) => {
      const level = (SCORE[scene] ?? USUAL)[i];
      if (n) gain.gain.setTargetAtTime(level, at, 0.3);
      else gain.gain.setValueAtTime(level, 0);
    });
    gain.connect(out);
    const s = c.createBufferSource();
    s.buffer = layers[layer];
    s.loop = true;
    s.connect(gain);
    s.start(0);
  });
  return c.startRendering();
}

/** One player for the whole app. Call `unlock` inside a tap: phones only allow sound after one. */
class Player {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private now: { id: Music; layers: Record<Layer, GainNode>; sources: AudioBufferSourceNode[]; out: GainNode } | null = null;
  private wanted: Music | null = null;
  /** Goes up with every play and stop, so a song still being made can't start after it's no longer wanted. */
  private turn = 0;
  /** Only one tab of the app plays at a time. */
  private tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("yap-talkies-music");
  private levels: [number, number, number] = [1, 1, 1];
  private volume = 1;
  muted = false;

  unlock() {
    if (!this.ctx) {
      if (typeof AudioContext === "undefined") return;
      this.tabs?.addEventListener("message", () => this.stop());
      addEventListener("pagehide", () => this.stop());
      this.ctx = new AudioContext();
      const squash = this.ctx.createDynamicsCompressor();
      squash.threshold.value = -10;
      squash.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.connect(squash);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) void this.ctx?.suspend();
        else if (this.wanted) void this.ctx?.resume();
      });
    }
    void this.ctx.resume();
  }

  async play(id: Music) {
    this.unlock();
    if (!this.ctx || !this.master || (this.now?.id === id && this.wanted === id)) return;
    this.wanted = id;
    const mine = ++this.turn;
    let buffers: Rendered;
    try {
      buffers = await render(id);
    } catch {
      return; // The film works without sound.
    }
    if (this.turn !== mine) return;
    this.fadeOut(0.1);
    this.tabs?.postMessage("playing");
    const { ctx } = this;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, ctx.currentTime);
    out.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
    out.connect(this.master);
    const layers = {} as Record<Layer, GainNode>;
    const at = ctx.currentTime + 0.06;
    const sources = LAYERS.map((layer, i) => {
      const gain = ctx.createGain();
      gain.gain.value = this.levels[i];
      gain.connect(out);
      layers[layer] = gain;
      const s = ctx.createBufferSource();
      s.buffer = buffers[layer];
      s.loop = true;
      s.connect(gain);
      s.start(at);
      return s;
    });
    this.now = { id, layers, sources, out };
  }

  private fadeOut(seconds: number) {
    if (!this.ctx || !this.now) return;
    const { out, sources } = this.now;
    out.gain.cancelScheduledValues(this.ctx.currentTime);
    out.gain.setTargetAtTime(0, this.ctx.currentTime, seconds / 4);
    sources.forEach((s) => s.stop(this.ctx!.currentTime + seconds * 1.5));
    this.now = null;
  }
  stop() {
    this.wanted = null;
    this.turn++;
    this.fadeOut(0.4);
  }
  /** Ends this player for good, when an edited version takes over during development. */
  close() {
    this.stop();
    this.tabs?.close();
    void this.ctx?.close();
    this.ctx = this.master = null;
  }

  /** Follow the film. */
  scene(id: Slide["id"] | "guess") {
    this.levels = SCORE[id] ?? USUAL;
    LAYERS.forEach((l, i) => this.now?.layers[l].gain.setTargetAtTime(this.levels[i], this.ctx!.currentTime, 0.45));
  }
  private apply() {
    if (this.ctx) this.master?.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.12);
  }
  /** Quieter while something else needs attention: 1 is normal, 0 silent. */
  duck(volume: number) {
    this.volume = volume;
    this.apply();
  }
  mute(on: boolean) {
    this.muted = on;
    this.apply();
  }
}
const home = globalThis as { yapPlayer?: { close(): void } };
home.yapPlayer?.close();
export const player = new Player();
home.yapPlayer = player;
