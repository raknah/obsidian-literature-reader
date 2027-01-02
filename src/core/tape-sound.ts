/**
 * The sound of an old recording: what can be changed about it, in which steps, in which words, and what each step means
 * for the nodes that make it (literature-reader/tape-audio.ts). Pure: it knows no page and no loudspeaker.
 */

/** `noise`: 0 as recorded, 1 only the cleaned channel. `rumble` and `hiss`: all below or above so many Hz goes, 0 is off. `hum`: that of the mains. `clarity` and `warmth` in dB. `even`: quiet and loud speech brought together. */
export interface Sound { noise: number; rumble: number; hiss: number; hum: 0 | 50 | 60; clarity: number; warmth: number; even: number; volume: number; speed: number }
type Dial = Exclude<keyof Sound, 'hum'>;

/** Nothing done to it. */
export const UNTOUCHED: Readonly<Sound> = { noise: 0, rumble: 0, hiss: 0, hum: 0, clarity: 0, warmth: 0, even: 0, volume: 1, speed: 1 };
/** How a tape sounds until you change something: the voice, with a trace of the room, so that it does not stand in a void. */
export const SOUND: Readonly<Sound> = { ...UNTOUCHED, noise: 0.8, rumble: 80 };

/** What a preset sets. How loud and how fast you listen are yours, whatever the tape. */
type Tone = Omit<Sound, 'volume' | 'speed'>;
const tone = (t: Partial<Tone>): Tone => { const { volume: _v, speed: _s, ...rest } = UNTOUCHED; return { ...rest, ...t }; };
export interface Preset { id: string; name: string; tone: Tone }
export const PRESETS: readonly Preset[] = [
  { id: 'recorded', name: 'As recorded', tone: tone({}) },
  { id: 'voice', name: 'Clear voice', tone: tone({ noise: SOUND.noise, rumble: SOUND.rumble }) },
  // A copy of a copy: the consonants are gone first, and the lows have piled up.
  { id: 'dull', name: 'Dull tape', tone: tone({ noise: 0.8, rumble: 100, clarity: 6, warmth: -4, even: 0.3 }) },
  // You turn away from the microphone, or someone asks from the back of the room.
  { id: 'far', name: 'Far away', tone: tone({ noise: 0.9, rumble: 120, clarity: 3, warmth: -3, even: 0.8 }) },
];
export const withPreset = (s: Sound, p: Preset): Sound => ({ ...s, ...p.tone });
/** The preset it stands on, if on one. */
export const presetOf = (s: Sound): Preset | null => PRESETS.find((p) => (Object.keys(p.tone) as (keyof Tone)[]).every((k) => p.tone[k] === s[k])) ?? null;

// ---- steps -------------------------------------------------------------------------------------------

const round = (v: number): number => Math.round(v * 1000) / 1000;
const every = (least: number, most: number, step: number): number[] => Array.from({ length: Math.round((most - least) / step) + 1 }, (_, i) => round(least + i * step));
/** Every value a slider can stand on, from its left end to its right. What takes something away begins with nothing taken. */
export const STEPS: Readonly<Record<Dial, readonly number[]>> = {
  noise: every(0, 1, 0.01),
  rumble: [0, ...every(40, 300, 10)],
  hiss: [0, 12000, 11000, 10000, 9000, 8000, 7000, 6000, 5500, 5000, 4500, 4000, 3500, 3000, 2500],
  clarity: every(-6, 9, 1),
  warmth: every(-9, 6, 1),
  even: every(0, 1, 0.05),
  volume: every(0, 3, 0.05),
  speed: every(0.5, 2.5, 0.05),
};
/** Where on its slider a value stands: the nearest step. */
export function stepAt(k: Dial, v: number): number {
  const all = STEPS[k];
  // Off is not near 40 Hz: it is another thing.
  const from = (k === 'rumble' || k === 'hiss') && v > 0 ? 1 : 0;
  let best = from;
  for (let i = from; i < all.length; i++) if (Math.abs(all[i] - v) < Math.abs(all[best] - v)) best = i;
  return best;
}
/** Speed by a button: to the next round tenth. */
export function faster(speed: number, dir: 1 | -1): number {
  const n = speed * 10, to = (dir > 0 ? Math.floor(n + 0.01) + 1 : Math.ceil(n - 0.01) - 1) / 10;
  return round(Math.min(2.5, Math.max(0.5, to)));
}

const hertz = (v: number): string => (v >= 1000 ? `${v / 1000} kHz` : `${v} Hz`);
const decibels = (v: number): string => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} dB` : 'as it is');
const part = (v: number): string => `${Math.round(v * 100)}%`;
/** A value as you read it beside its slider. */
export function says(k: keyof Sound, v: number): string {
  switch (k) {
    case 'noise': return v <= 0 ? 'as recorded' : v >= 1 ? 'voice only' : `${part(v)} gone`;
    case 'rumble': return v ? `below ${hertz(v)}` : 'off';
    case 'hiss': return v ? `above ${hertz(v)}` : 'off';
    case 'hum': return v ? hertz(v) : 'off';
    case 'clarity': case 'warmth': return decibels(v);
    case 'even': return v ? part(v) : 'off';
    case 'volume': return v ? part(v) : 'silent';
    case 'speed': return `${v}×`;
  }
}

// ---- on the disk -------------------------------------------------------------------------------------

/** What is on the disk, made whole: another version or another device may have written it. */
export function soundOf(saved: unknown): Sound {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, to: Sound = { ...SOUND };
  for (const k of Object.keys(STEPS) as Dial[]) { const v = s[k]; if (typeof v === 'number' && Number.isFinite(v)) to[k] = STEPS[k][stepAt(k, v)]; }
  if (s.hum === 0 || s.hum === 50 || s.hum === 60) to.hum = s.hum;
  return to;
}
/** Only what you changed, so that a better default reaches you. */
export const changed = (s: Sound): Partial<Sound> => Object.fromEntries((Object.keys(SOUND) as (keyof Sound)[]).filter((k) => s[k] !== SOUND[k]).map((k) => [k, s[k]]));

// ---- for the nodes -----------------------------------------------------------------------------------

/** One number for each thing that can turn. Nothing is ever taken out of the path: what is off stands where it does nothing, and so can glide. */
export interface Nodes {
  raw: number; clean: number; rumble: number; hiss: number;
  /** dB of the notches at 50 Hz and at 60, with their harmonics. */
  hum50: number; hum60: number;
  clarity: number; warmth: number;
  /** The voice as it is, and the same pressed together; again the same voice, so again two gains that add up to 1. */
  free: number; pressed: number;
  volume: number;
}
/** Below and above all that is heard. */
const OPEN_LOW = 2, OPEN_HIGH = 20000;
const NOTCH = -30;
export function nodesOf(s: Sound): Nodes {
  // The voice is the same in both channels, to the sample: two gains that add up to 1 leave it as loud as it was, whatever
  // the slider. (Equal power is for sounds that have nothing to do with each other; here it would lift the voice by 3 dB
  // halfway.) What is left of the noise goes with the square, since the ear hears ratios: half the way is a quarter of it, -12 dB.
  const left = (1 - s.noise) ** 2;
  return {
    raw: left, clean: 1 - left,
    rumble: s.rumble || OPEN_LOW, hiss: s.hiss || OPEN_HIGH,
    hum50: s.hum === 50 ? NOTCH : 0, hum60: s.hum === 60 ? NOTCH : 0,
    clarity: s.clarity, warmth: s.warmth,
    free: 1 - s.even, pressed: s.even,
    volume: s.volume,
  };
}
/** The narrow cuts for one hum: its first harmonics, each about as wide in Hz as the others, since a worn tape moves them all. */
export const HARMONICS = [1, 2, 3, 4, 5] as const;
export const notch = (hum: 50 | 60, n: number): { hz: number; q: number } => ({ hz: hum * n, q: 30 * n });
/** Two of them in a row fall by 24 dB an octave and stay flat before it. The Q of these filters is in dB. */
export const STEEP = [-5.33, 2.32] as const;

/** Where *Clarity* and *Warmth* stand. */
export const CLARITY = { hz: 2800, q: 0.8 }, WARMTH = 200;
type Kind = 'highpass' | 'lowpass' | 'peaking' | 'lowshelf';
/** What one filter does to a pitch, in dB: the formulas the Web Audio API prescribes for its filters, so the same as is heard. */
export function filterAt(kind: Kind, f0: number, q: number, gain: number, hz: number, rate: number): number {
  const w0 = (2 * Math.PI * f0) / rate, c = Math.cos(w0), s = Math.sin(w0), A = 10 ** (gain / 40), flat = s / (2 * 10 ** (q / 20)), wide = s / (2 * q), slope = s * Math.SQRT1_2, r = 2 * slope * Math.sqrt(A);
  const [b0, b1, b2, a0, a1, a2] = kind === 'lowpass' ? [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + flat, -2 * c, 1 - flat]
    : kind === 'highpass' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + flat, -2 * c, 1 - flat]
    : kind === 'peaking' ? [1 + wide * A, -2 * c, 1 - wide * A, 1 + wide / A, -2 * c, 1 - wide / A]
    : [A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r), A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r];
  const w = (2 * Math.PI * hz) / rate, power = (x: number, y: number, z: number): number => (x + y * Math.cos(w) + z * Math.cos(2 * w)) ** 2 + (y * Math.sin(w) + z * Math.sin(2 * w)) ** 2;
  return 10 * Math.log10(Math.max(1e-12, power(b0, b1, b2) / power(a0, a1, a2)));
}
/** What all the filters and the volume together do to a pitch, in dB. The noise is not in it, since what it takes depends on the tape; nor *Evenness*, which goes by how loud something is and not by its pitch. */
export function shaped(s: Sound, hz: number, rate = 48000): number {
  let db = 20 * Math.log10(Math.max(1e-4, s.volume));
  if (s.rumble) for (const q of STEEP) db += filterAt('highpass', s.rumble, q, 0, hz, rate);
  if (s.hiss) for (const q of STEEP) db += filterAt('lowpass', Math.min(rate * 0.45, s.hiss), q, 0, hz, rate);
  if (s.hum) for (const n of HARMONICS) { const at = notch(s.hum, n); db += filterAt('peaking', at.hz, at.q, NOTCH, hz, rate); }
  if (s.clarity) db += filterAt('peaking', CLARITY.hz, CLARITY.q, s.clarity, hz, rate);
  if (s.warmth) db += filterAt('lowshelf', WARMTH, 0, s.warmth, hz, rate);
  return db;
}

/** Where a control works, as pitches whose line is drawn while you are at it: the end of what it cuts, the middle of what it lifts, the hum and its harmonics. */
export function reach(k: keyof Sound, s: Sound): number[] {
  switch (k) {
    case 'rumble': case 'hiss': return s[k] ? [s[k]] : [];
    case 'hum': return s.hum ? HARMONICS.map((n) => notch(s.hum as 50 | 60, n).hz) : [];
    case 'clarity': return [CLARITY.hz];
    case 'warmth': return [WARMTH];
    default: return [];
  }
}

// ---- how loud it is, as it is drawn --------------------------------------------------------------------

/** The bytes are decibels, 255 for 60 of them, loud speech at 230. Drawn so, a whisper would stand half as high as a shout: this bends them to what the ear calls half as loud. */
const FULL = 242, BEND = 2.3;
/** Loudness of both channels as heights, 0 to 1. The mean of any stretch is one subtraction, so seven hours cost no more than a minute. */
export class Loudness {
  private readonly raw: Float64Array;
  private readonly clean: Float64Array;
  private readonly rate: number;
  constructor(raw: Uint8Array, clean: Uint8Array, rate: number) {
    const high = Float64Array.from({ length: 256 }, (_, b) => Math.min(1, b / FULL) ** BEND), n = Math.min(raw.length, clean.length);
    const sums = (a: (i: number) => number): Float64Array => { const s = new Float64Array(n + 1); for (let i = 0; i < n; i++) s[i + 1] = s[i] + a(i); return s; };
    this.rate = rate;
    this.clean = sums((i) => high[clean[i]]);
    // The voice is in the recording too, so that is never the lower of the two.
    this.raw = sums((i) => high[Math.max(raw[i], clean[i])]);
  }
  private sum(s: Float64Array, at: number): number { const x = Math.min(s.length - 1, Math.max(0, at)), i = Math.floor(x); return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (x - i) : s[i]; }
  /** The voice, and with it what is left of the noise once `noise` of it is taken away. Seconds. */
  voice(from: number, to: number): number { const a = from * this.rate, b = to * this.rate; return b > a ? (this.sum(this.clean, b) - this.sum(this.clean, a)) / (b - a) : 0; }
  heard(from: number, to: number, noise: number): number { const a = from * this.rate, b = to * this.rate, v = this.voice(from, to); return b > a ? v + ((this.sum(this.raw, b) - this.sum(this.raw, a)) / (b - a) - v) * (1 - noise) : 0; }
}
