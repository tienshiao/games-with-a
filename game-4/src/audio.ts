// Sound, all made in the browser with Web Audio: no sound files to load.
//
//   Sound effects — short synthesized blips, scrapes, thumps and whooshes for
//   what the worker does (see SFX below and where Game calls play()).
//   Music — a little Christmas music box playing public-domain carols
//   (Jingle Bells, Deck the Halls, We Wish You a Merry Christmas) over a
//   bouncing bass, soft chords and sleigh bells. See SONGS.
//
// Browsers (iPad Safari especially) won't make a sound until the player has
// touched or pressed something, so nothing starts until the first touch,
// click or key. The music can be switched off (the ♪ button, or M); that
// choice is remembered.

export type Sfx =
  | "scoop"
  | "toss"
  | "pop"
  | "pump"
  | "pick"
  | "thunk"
  | "husk"
  | "plop"
  | "close"
  | "tape"
  | "cash";

/** Shortest gap (seconds) between two plays of the same sound, for ones that come in bursts. */
const MIN_GAP: Partial<Record<Sfx, number>> = { pop: 0.045, plop: 0.07, thunk: 0.06 };

const MUSIC_KEY = "popcorn-panic.music";

export class Sound {
  private ctx: AudioContext | null = null;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private music: Music | null = null;
  private last = new Map<Sfx, number>();
  /** Whether the music should play (once sound is allowed at all). */
  musicOn: boolean;

  constructor() {
    this.musicOn = localStorage.getItem(MUSIC_KEY) !== "off";
    const unlock = () => this.unlock();
    // Capture, so buttons that stop their events still count as the first touch.
    for (const ev of ["pointerdown", "touchend", "keydown"]) window.addEventListener(ev, unlock, { capture: true });
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  /** Switch the music on or off; remembered for next time. */
  toggleMusic(): void {
    this.musicOn = !this.musicOn;
    localStorage.setItem(MUSIC_KEY, this.musicOn ? "on" : "off");
    if (!this.music) return;
    if (this.musicOn) this.music.start();
    else this.music.stop();
  }

  play(name: Sfx, opts: { pitch?: number; volume?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[name];
    if (gap !== undefined && now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    SFX[name](new Voice(ctx, this.sfxBus, this.noise, now, opts.pitch ?? 1, opts.volume ?? 1));
  }

  private unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.9;
      // A gentle limiter so a burst of pops can't clip.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 8;
      master.connect(comp).connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.6;
      this.sfxBus.connect(master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.32;
      this.musicBus.connect(master);
      this.noise = makeNoise(ctx);
      this.music = new Music(ctx, this.musicBus, this.noise);
      if (this.musicOn) this.music.start();
    }
    if (this.ctx.state !== "running") void this.ctx.resume();
  }
}

// ------------------------------------------------------------ building blocks

export function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Plays short synthesized notes and noise bursts into one output, starting at `t0`. */
export class Voice {
  constructor(
    readonly ctx: BaseAudioContext,
    private out: AudioNode,
    private noiseBuf: AudioBuffer,
    readonly t0: number,
    readonly pitch = 1,
    private volume = 1
  ) {}

  /** A tone gliding from f0 to f1 Hz, `at` seconds in, lasting `dur`, peaking at `vol`. */
  tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0, attack = 0.005): void {
    const { ctx } = this;
    const t = this.t0 + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0 * this.pitch, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * this.pitch), t + dur);
    const g = this.env(t, dur, vol, attack);
    osc.connect(g);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** A burst of filtered noise; the filter sweeps from f0 to f1 Hz. */
  noise(filter: BiquadFilterType, f0: number, f1: number, dur: number, vol: number, at = 0, q = 1, attack = 0.005): void {
    const { ctx } = this;
    const t = this.t0 + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0 * this.pitch, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * this.pitch), t + dur);
    const g = this.env(t, dur, vol, attack);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  /** A gain that rises quickly to `vol` and dies away over `dur`. */
  private env(t: number, dur: number, vol: number, attack: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * this.volume), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.out);
    return g;
  }
}

// ---------------------------------------------------------- sound effects

export const SFX: Record<Sfx, (v: Voice) => void> = {
  /** Shovel scraping along the floor. */
  scoop: (v) => {
    v.noise("bandpass", 1800, 700, 0.22, 0.5, 0, 2.5, 0.02);
    v.tone("sine", 140, 90, 0.12, 0.25);
  },
  /** A heave: a quick rising whoosh. */
  toss: (v) => {
    v.noise("bandpass", 500, 2400, 0.28, 0.75, 0, 1.5, 0.06);
  },
  /** One kernel popping: a tiny falling blip and a click. */
  pop: (v) => {
    const f = 700 + Math.random() * 500;
    v.tone("sine", f, f * 0.35, 0.06, 0.35);
    v.noise("highpass", 3000, 3000, 0.025, 0.25);
  },
  /** The pump pushing a gulp of popcorn up the pipe. */
  pump: (v) => {
    v.noise("lowpass", 300, 1400, 0.35, 0.45, 0, 1, 0.04);
    v.tone("sine", 90, 160, 0.3, 0.35, 0, 0.03);
  },
  /** A cob snapping off the stalk. */
  pick: (v) => {
    v.noise("highpass", 2500, 2500, 0.05, 0.55);
    v.tone("square", 900, 400, 0.05, 0.12);
    v.tone("sine", 500, 800, 0.1, 0.18, 0.05);
  },
  /** A cob landing in a wooden crate. */
  thunk: (v) => {
    v.tone("sine", 210, 90, 0.14, 0.5);
    v.noise("lowpass", 900, 400, 0.08, 0.3);
  },
  /** The husker crunching a cob. */
  husk: (v) => {
    for (let i = 0; i < 5; i++) v.noise("bandpass", 900 + i * 150, 500, 0.07, 0.6, i * 0.06, 3);
    v.tone("sawtooth", 70, 55, 0.35, 0.08, 0, 0.02);
  },
  /** Popcorn landing in a box. */
  plop: (v) => {
    v.noise("bandpass", 1400, 900, 0.06, 0.2, 0, 2);
  },
  /** Cardboard flaps folding shut. */
  close: (v) => {
    for (const at of [0, 0.22, 0.42]) {
      v.tone("sine", 160, 80, 0.1, 0.4, at);
      v.noise("lowpass", 1200, 500, 0.07, 0.3, at);
    }
  },
  /** Packing tape pulled across the box. */
  tape: (v) => {
    v.noise("bandpass", 2500, 4500, 0.4, 0.35, 0, 4, 0.02);
    v.noise("highpass", 5000, 5000, 0.4, 0.08, 0, 1, 0.02);
  },
  /** Ka-ching! The till drawer and its bell. */
  cash: (v) => {
    v.noise("bandpass", 1500, 800, 0.08, 0.4, 0, 2);
    v.tone("sine", 140, 100, 0.08, 0.3);
    for (const [f, at] of [
      [2093, 0.1],
      [2637, 0.16],
    ] as const) {
      v.tone("sine", f, f, 0.9, 0.3, at);
      v.tone("sine", f * 2.76, f * 2.76, 0.4, 0.08, at);
      v.tone("triangle", f * 0.5, f * 0.5, 0.6, 0.1, at);
    }
  },
};

// ------------------------------------------------------------------ music

/**
 * A song: tempo, beats in a bar, an upbeat before bar 1 (in beats), the tune
 * as "note:beats" tokens ("R" is a rest, bar lines are ignored), and a chord
 * for each bar after the upbeat.
 */
interface Song {
  bpm: number;
  beatsPerBar: number;
  pickup: number;
  tune: string;
  chords: string[];
}

// All traditional and long out of copyright.
const JINGLE_VERSE = `
  D4:1 B4:1 A4:1 G4:1 | D4:3 D4:.5 D4:.5 | D4:1 B4:1 A4:1 G4:1 | E4:4 |
  E4:1 C5:1 B4:1 A4:1 | F#4:4 | D5:1 D5:1 C5:1 A4:1 | B4:4 |
  D4:1 B4:1 A4:1 G4:1 | D4:4 | D4:1 B4:1 A4:1 G4:1 | E4:3 E4:1 |
  E4:1 C5:1 B4:1 A4:1 | D5:1 D5:1 D5:1 D5:1 | E5:1 D5:1 C5:1 A4:1 | G4:2 D5:2 |`;
const JINGLE_CHORUS = `
  B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 |
  C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | B4:1 A4:1 A4:1 B4:1 | A4:2 D5:2 |
  B4:1 B4:1 B4:2 | B4:1 B4:1 B4:2 | B4:1 D5:1 G4:1.5 A4:.5 | B4:4 |
  C5:1 C5:1 C5:1.5 C5:.5 | C5:1 B4:1 B4:1 B4:.5 B4:.5 | D5:1 D5:1 C5:1 A4:1 | G4:4 |`;
const JINGLE_VERSE_CHORDS = ["G", "G", "G", "C", "C", "D", "D", "G", "G", "G", "G", "C", "C", "D", "D", "G"];
const JINGLE_CHORUS_CHORDS = ["G", "G", "G", "G", "C", "G", "A", "D", "G", "G", "G", "G", "C", "G", "D", "G"];

const DECK_HALF = `
  D5:1.5 C5:.5 B4:1 A4:1 | G4:1 A4:1 B4:1 G4:1 | A4:.5 B4:.5 C5:.5 A4:.5 B4:1.5 A4:.5 | G4:1 F#4:1 G4:2 |`;

export const SONGS: Song[] = [
  {
    bpm: 150,
    beatsPerBar: 4,
    pickup: 0,
    tune: JINGLE_VERSE + JINGLE_CHORUS + JINGLE_CHORUS,
    chords: [...JINGLE_VERSE_CHORDS, ...JINGLE_CHORUS_CHORDS, ...JINGLE_CHORUS_CHORDS],
  },
  {
    bpm: 132,
    beatsPerBar: 4,
    pickup: 0,
    tune:
      DECK_HALF +
      DECK_HALF +
      `A4:1.5 B4:.5 C5:1 A4:1 | B4:1.5 C5:.5 D5:1 A4:1 | B4:.5 C#5:.5 D5:1 E5:.5 F#5:.5 G5:1 | F#5:1 E5:1 D5:2 |
       D5:1.5 C5:.5 B4:1 A4:1 | G4:1 A4:1 B4:1 G4:1 | E5:.5 E5:.5 E5:.5 E5:.5 D5:1.5 C5:.5 | B4:1 A4:1 G4:2 |`,
    chords: ["G", "G", "D", "G", "G", "G", "D", "G", "D", "D", "A", "D", "G", "G", "C", "G"],
  },
  {
    bpm: 168,
    beatsPerBar: 3,
    pickup: 1,
    tune: `D4:1 |
      G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 | E4:1 E4:1 E4:1 | A4:1 A4:.5 B4:.5 A4:.5 G4:.5 | F#4:1 D4:1 D4:1 |
      B4:1 B4:.5 C5:.5 B4:.5 A4:.5 | G4:1 E4:1 D4:.5 D4:.5 | E4:1 A4:1 F#4:1 | G4:2 D4:1 |
      G4:1 G4:1 G4:1 | F#4:2 F#4:1 | G4:1 F#4:1 E4:1 | D4:2 A4:1 |
      B4:1 A4:1 G4:1 | D5:1 D4:1 D4:.5 D4:.5 | E4:1 A4:1 F#4:1 | G4:3 |`,
    chords: ["G", "C", "A", "D", "E", "C", "D", "G", "G", "D", "G", "D", "G", "D", "C", "G"],
  },
];

const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" → MIDI note number. */
function midi(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  return NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** A chord name → its root as a MIDI note low in the bass, and whether it's minor. */
function chord(name: string): { root: number; minor: boolean } {
  const minor = name.endsWith("m");
  let root = midi(`${name.replace(/m$/, "")}2`);
  if (root < 40) root += 12; // keep the bass between E2 and D#3
  return { root, minor };
}

interface Event {
  t: number;
  play: (v: Voice) => void;
}

/** Turns a song into timed notes, `t` seconds from its start. */
export function arrange(song: Song): { events: Event[]; length: number } {
  const beat = 60 / song.bpm;
  const events: Event[] = [];
  let t = 0;
  for (const tok of song.tune.split(/[\s|]+/)) {
    if (!tok) continue;
    const [name, beats] = tok.split(":");
    const dur = Number(beats) * beat;
    if (name !== "R") {
      const f = hz(midi(name));
      events.push({ t, play: (v) => musicBox(v, f, dur) });
    }
    t += dur;
  }
  const length = t;

  // Bass, chords and sleigh bells, bar by bar after the upbeat.
  song.chords.forEach((name, bar) => {
    const start = (song.pickup + bar * song.beatsPerBar) * beat;
    const { root, minor } = chord(name);
    const third = minor ? 3 : 4;
    for (let b = 0; b < song.beatsPerBar; b++) {
      const at = start + b * beat;
      if (b === 0) events.push({ t: at, play: (v) => bass(v, hz(root), beat) });
      else if (b === 2 && song.beatsPerBar === 4) events.push({ t: at, play: (v) => bass(v, hz(root + 7), beat) });
      else {
        // Off-beat "pah": the chord, softly, an octave or two up.
        const notes = [root + 12, root + 12 + third, root + 19].map(hz);
        events.push({ t: at, play: (v) => notes.forEach((f) => v.tone("triangle", f, f, beat * 0.5, 0.05, 0, 0.01)) });
      }
      // Sleigh bells on every half beat, stronger on the beat.
      for (const half of [0, 0.5]) {
        const strong = half === 0;
        events.push({ t: at + half * beat, play: (v) => sleighBell(v, strong) });
      }
    }
  });
  events.sort((a, b) => a.t - b.t);
  return { events, length: Math.max(length, (song.pickup + song.chords.length * song.beatsPerBar) * beat) };
}

/** A music-box note: a bright sine with a chime of overtones, ringing away. */
function musicBox(v: Voice, f: number, dur: number): void {
  const ring = Math.min(1.6, Math.max(0.5, dur * 1.3));
  v.tone("sine", f, f, ring, 0.3);
  v.tone("sine", f * 2, f * 2, ring * 0.5, 0.08);
  v.tone("sine", f * 3.01, f * 3.01, ring * 0.25, 0.04);
  v.tone("triangle", f, f, Math.min(ring, 0.4), 0.08);
}

function bass(v: Voice, f: number, beat: number): void {
  v.tone("triangle", f, f, beat * 0.9, 0.35, 0, 0.01);
  v.tone("sine", f * 0.5, f * 0.5, beat * 0.7, 0.2, 0, 0.01);
}

function sleighBell(v: Voice, strong: boolean): void {
  // A shake of tiny bells: a few quick bright noise ticks.
  const vol = strong ? 0.09 : 0.05;
  for (let i = 0; i < 3; i++) v.noise("highpass", 7000, 7000, 0.04, vol * (1 - i * 0.25), i * 0.018, 1, 0.002);
  v.noise("bandpass", 9500, 9500, 0.12, vol * 0.6, 0, 6, 0.003);
}

/**
 * Plays the songs one after another, forever. A timer schedules the next
 * little stretch of notes ahead of time on the audio clock, so a slow frame
 * never makes the music stumble.
 */
export class Music {
  private session: GainNode | null = null;
  private timer = 0;
  private song = 0;
  private events: Event[] = [];
  private next = 0;
  private songStart = 0;
  private songEnd = 0;

  constructor(
    private ctx: BaseAudioContext,
    private out: AudioNode,
    private noise: AudioBuffer
  ) {}

  start(): void {
    if (this.session) return;
    this.session = this.ctx.createGain();
    this.session.connect(this.out);
    this.queueSong(this.ctx.currentTime + 0.2);
    this.timer = window.setInterval(() => this.tick(), 50);
    this.tick();
  }

  stop(): void {
    if (!this.session) return;
    window.clearInterval(this.timer);
    // Fade out whatever's already scheduled, then let it go.
    const s = this.session;
    const t = this.ctx.currentTime;
    s.gain.setValueAtTime(s.gain.value, t);
    s.gain.linearRampToValueAtTime(0, t + 0.25);
    window.setTimeout(() => s.disconnect(), 400);
    this.session = null;
  }

  /** Schedule everything due in the next half second. Public so a test can drive it. */
  tick(until = this.ctx.currentTime + 0.5): void {
    if (!this.session) return;
    while (true) {
      while (this.next < this.events.length && this.songStart + this.events[this.next].t < until) {
        const e = this.events[this.next++];
        e.play(new Voice(this.ctx, this.session, this.noise, this.songStart + e.t));
      }
      if (this.next < this.events.length || this.songEnd > until) return;
      // Song's over: a short breath, then the next one.
      this.song = (this.song + 1) % SONGS.length;
      this.queueSong(this.songEnd + 1.2);
    }
  }

  private queueSong(at: number): void {
    const { events, length } = arrange(SONGS[this.song]);
    this.events = events;
    this.next = 0;
    this.songStart = at;
    this.songEnd = at + length;
  }
}
