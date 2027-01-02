/**
 * From what whisper.cpp writes to the words of a transcript, for computers without the Mac's helper. The rules are
 * those of helper/reader-tape/main.swift, without a second recogniser beside it: Whisper alone gives the words and their times. Pure.
 */
import type { Said } from './tape.ts';

/** In seconds. */
export interface Heard { from: number; to: number; text: string }

/** Loudness of each tenth of a second, of as many channels as lie side by side in 16-bit samples. */
export class Meter {
  readonly out: number[][];
  private sum: number[]; private filled = 0; private channels: number; private per: number;
  constructor(rate: number, channels: number) { this.channels = channels; this.per = rate / 10; this.sum = Array(channels).fill(0) as number[]; this.out = this.sum.map(() => []); }
  add(s: Int16Array): void {
    for (let i = 0; i + this.channels <= s.length; i += this.channels) {
      for (let c = 0; c < this.channels; c++) { const x = s[i + c] / 32768; this.sum[c] += x * x; }
      if (++this.filled === this.per) this.close();
    }
  }
  /** What is left at the end counts too. */
  close(): void { if (!this.filled) return; this.sum.forEach((x, c) => { this.out[c].push(Math.sqrt(x / this.filled)); this.sum[c] = 0; }); this.filled = 0; }
}
const loud = (raw: number[]): number => [...raw].sort((a, b) => a - b)[Math.min(raw.length - 1, Math.floor(raw.length * 19 / 20))] ?? 0;
/** One scale for both channels, 60 dB over the byte; loud speech comes to 230. In base64, as a tape keeps it. */
export function levels(raw: number[], clean: number[]): { raw: string; clean: string } {
  const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-7)), top = db(loud(raw));
  const pack = (a: number[]): string => { let s = ''; for (const x of a) s += String.fromCharCode(Math.floor(Math.min(255, Math.max(0, 230 + (db(x) - top) * 255 / 60)))); return btoa(s); };
  return { raw: pack(raw), clean: pack(clean) };
}

/** Where the tape is cut for Whisper: stretches of about ten minutes, at the quietest half second, and where a new file begins. What it gets wrong by leaning on its own last words cannot go further than the end of a stretch. */
export function stretches(raw: number[], seconds: number, starts: number[] = []): [number, number][] {
  const cuts = [0];
  for (const end of [...starts.filter((s) => s > 0 && s < seconds - 5), seconds]) {
    if (end - cuts.at(-1)! <= 5 && end !== seconds) continue;
    while (end - cuts.at(-1)! > 900) {
      let best = 0, least = Infinity;
      for (let i = Math.floor((cuts.at(-1)! + 570) * 10), to = i + 600; i < to; i++) { let n = 0; for (let k = i - 2; k <= i + 2; k++) n += raw[k] ?? 0; if (n < least) { least = n; best = i; } }
      cuts.push(best / 10 + 0.05);
    }
    if (end < seconds) cuts.push(end);
  }
  return cuts.map((a, i) => [a, cuts[i + 1] ?? seconds]);
}

interface Token { text?: unknown; offsets?: { from?: number; to?: number }; t_dtw?: number }
/**
 * The segments of a file of `whisper-cli -ojf`. A letter such as ś may be cut into two tokens, each half of it not valid text: so the
 * file is given as Latin-1, a byte a letter, and only whole words are put back into UTF-8.
 */
export function segments(latin1: string): Heard[][] {
  const all = (JSON.parse(latin1) as { transcription?: { offsets?: { from?: number }; tokens?: Token[] }[] }).transcription;
  if (!Array.isArray(all)) throw new Error('What Whisper wrote cannot be read.');
  const utf = new TextDecoder();
  return all.map((seg) => {
    const words: Heard[] = [], start = (seg.offsets?.from ?? 0) / 1000;
    for (const t of seg.tokens ?? []) {
      const text = t.text;
      if (typeof text !== 'string' || text.startsWith('[_') || text.startsWith('<|')) continue;
      const dtw = t.t_dtw ?? -1, by = dtw >= 0, from = by ? dtw / 100 : (t.offsets?.from ?? 0) / 1000, to = by ? dtw / 100 : (t.offsets?.to ?? 0) / 1000;
      // The time of DTW is where a token ends. A word begins where the one before it ends, or as late as its length allows. Full stops
      // are left out: theirs lies somewhere in the pause.
      if (text.startsWith(' ') || !words.length) words.push({ from: by ? Math.max(words.at(-1)?.to ?? start, to - 0.5) : from, to, text: '' });
      const w = words.at(-1)!; w.text += text.trim();
      if (/[\p{L}\p{N}]/u.test(text) || /[\x80-\xff]/.test(text)) w.to = Math.max(w.to, to);
    }
    return words.map((w) => ({ ...w, text: utf.decode(Uint8Array.from(w.text, (c) => c.charCodeAt(0))) })).filter((w) => w.text);
  });
}

const plain = (w: Heard): string => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Where the same phrase comes again and again: three words or more three times, two words six times, one word eight times. */
export function loops(words: Heard[]): { from: number; to: number; phrase: number }[] {
  const t = words.map(plain), out: { from: number; to: number; phrase: number }[] = [];
  for (let i = 0; i < t.length;) {
    let end = i;
    for (let n = 1; n <= 40 && i + 3 * n <= t.length; n++) {
      end = i + n;
      while (end < t.length && t[end] === t[end - n]) end++;
      if (Math.floor((end - i) / n) >= (n === 1 ? 8 : n === 2 ? 6 : 3)) { out.push({ from: i, to: end, phrase: n }); break; }
      end = i;
    }
    i = Math.max(end, i + 1);
  }
  return out;
}

/** What is heard becomes the words of a tape: nothing that was written over silence, no phrase in a loop, all in order and inside the tape. */
export function settle(heard: Heard[][], raw: number[], clean: number[], seconds: number, starts: number[] = []): Said[] {
  // A voice is where the cleaned channel is at most 35 dB below loud speech.
  const floor = loud(raw) * 10 ** (-35 / 20), voice = (a: number, b: number): boolean => { for (let i = Math.max(0, Math.floor(a * 10)); i <= Math.floor(b * 10) && i < clean.length; i++) if (clean[i] > floor) return true; return false; };
  let words = heard.filter((s) => s.length && voice(s[0].from, s.at(-1)!.to)).flat().filter((w) => plain(w));
  for (const l of loops(words).reverse()) words.splice(l.from + l.phrase, l.to - l.from - l.phrase);
  // A word over the seam of two files belongs to the one that holds more of it.
  words = words.map((w) => { const s = starts.find((x) => x > w.from && x < w.to); return s === undefined ? w : s - w.from > w.to - s ? { ...w, to: s } : { ...w, from: s }; });
  let last = 0;
  return words.map((w): Said => {
    const from = Math.min(Math.max(Math.round(w.from * 100), last), Math.round(seconds * 100) - 1), to = Math.max(Math.min(Math.round(w.to * 100), Math.round(seconds * 100)), from + 1);
    last = to; return [from, to, w.text];
  });
}

/** What `graph` is told for a tape of this loudness: its pauses, the quietest quarter, are to lie at 30 dB below the loudest there is. */
export const liftOf = (raw: number[]): number => Math.min(30, Math.max(-20, -30 - 20 * Math.log10(Math.max(1e-5, [...raw].sort((a, b) => a - b)[raw.length >> 2] ?? 0))));
/** What `ffmpeg -i` says of a file; null if there is no sound in it. */
export function soundIn(said: string): { seconds: number; rate: number } | null {
  const a = /Stream #.*Audio:.*?(\d+) Hz/.exec(said), d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(said);
  return a ? { rate: Number(a[1]), seconds: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0 } : null;
}
/** The sampling rate it is kept at: its own, and no more than a voice needs. */
export const keptAt = (rate: number): number => [8000, 11025, 12000, 16000, 22050, 24000].find((r) => r >= rate) ?? 32000;
/**
 * The way of the sound through ffmpeg: all files one after the other, then left as they are, right with the noise taken out. The filter
 * gives everything 25 ms late at any rate (measured), so that much is cut off. It takes noise to lie at a fixed loudness, so the tape is
 * first made as loud as it expects (`lift` in decibels), and afterwards as loud as it was. On two old tapes the pauses came out 11 and
 * 14 dB quieter, the voice 0.3 and 3.
 */
export function graph(files: number, rate: number, lift: number): string {
  const each = Array.from({ length: files }, (_, i) => `[${i}:a:0]aformat=sample_fmts=fltp:sample_rates=${rate}:channel_layouts=mono[i${i}]`), all = each.map((_, i) => `[i${i}]`).join('');
  return `${each.join(';')};${all}concat=n=${files}:v=0:a=1,asplit[l][c];[c]highpass=f=70,volume=${lift.toFixed(1)}dB,afftdn=nr=24:nf=-20:tn=1,volume=${(-lift).toFixed(1)}dB,atrim=start=0.025,asetpts=PTS-STARTPTS,apad[r];[l][r]amerge=inputs=2,asplit[sound][hear]`;
}
/** "large-v3-turbo" of "ggml-large-v3-turbo-q5_0.bin". */
export const modelName = (file: string): string => file.replace(/^.*[\\/]/, '').replace(/^ggml-/, '').replace(/\.bin$/, '');
const TIMED = ['tiny', 'tiny.en', 'base', 'base.en', 'small', 'small.en', 'medium', 'medium.en', 'large.v1', 'large.v2', 'large.v3', 'large.v3.turbo'];
/** What whisper-cli is told. Why so: helper/reader-tape/main.swift, where it was tried on tapes. */
export function whisperArgs(model: string, language: string, terms: string, files: string[]): string[] {
  const preset = modelName(model).replace(/-q\d.*$/, '').replace(/-/g, '.');
  return ['-m', model, '-l', language.split('-')[0] || 'en', '-ojf', '-pp', '-mc', terms ? '64' : '0', ...(terms ? ['--prompt', terms, '--carry-initial-prompt'] : []), ...(TIMED.includes(preset) ? ['-dtw', preset, '-nfa'] : []), ...files.flatMap((f) => ['-f', f, '-of', f.replace(/\.wav$/, '')])];
}
