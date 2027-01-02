/**
 * A recording and what is said in it. The file KEY.tape beside KEY.m4a holds the words with their times. Words are gathered
 * into passages, some sentences up to a pause, since that is what one marks; five minutes of the clock are a section, so a place
 * in a link does not depend on how much was said before it.
 */
import type { Node, Section } from './epub-text.ts';
import type { Spot, TextItem } from './pdf-text.ts';

/** Start and end in hundredths of a second, and the word with its signs. */
export type Said = [from: number, to: number, word: string];
/** What is to be done with a recording that has no transcript yet. */
export interface Order { /** Bytes of the sound that was made for it and is about to lie beside it: so an attempt that was cut off just then knows its own file again. */ sound?: number; /** Your file, on the computer it was added on; without a slash the name of one that lies beside the transcript, put there on a phone. */ path: string; /** The files that follow it, if the recording is in several. */ and?: string[]; /** What they were all called, which the phone does not keep. */ names?: string[]; language: string; /** Whisper, if you chose it; else what is there. */ engine?: 'whisper'; /** Names and terms the speaker uses. */ terms?: string }
/** Whether the path of an order leads to your own file on that computer, and not to one beside the transcript. Windows writes its paths with the other slash. */
export const elsewhere = (path: string): boolean => /[\\/]/.test(path);
export interface Tape {
  v: 1; by: string; language: string; source: string; seconds: number; words: Said[];
  /** Loudness, so many bytes a second, in base64: as recorded, and with the noise taken out. */
  rate: number; raw: string; clean: string; cleaned?: boolean;
  /** Of a recording made of several files: when each begins, in seconds, and its name. */
  parts?: [at: number, name: string][];
  order?: Order;
}

/** What you may add, by the ending of its name: what this Mac can read, or a program that is often on it. */
export const SOUND = /\.(?:wav|mp3|m4a|m4b|aac|aif|aiff|aifc|caf|flac|ogg|oga|opus|wma|amr|mp4|m4v|mov)$/i;
export const SECTION = 300;
/** Seconds: a passage is not ended before, and not carried on after; a silence that ends it in any case, and one that is a pause for breath. */
const LEAST = 10, MOST = 25, SILENCE = 3.5, PAUSE = 0.8, GOOD = 16;

export function readTape(text: string): Tape {
  const t = JSON.parse(text) as Partial<Tape> | null;
  if (t?.v !== 1 || !Array.isArray(t.words)) throw new Error('This is no transcript');
  const words = t.words.filter((w): w is Said => Array.isArray(w) && Number.isFinite(w[0]) && Number.isFinite(w[1]) && typeof w[2] === 'string' && !!w[2].trim());
  const parts = Array.isArray(t.parts) ? t.parts.filter((p): p is [number, string] => Array.isArray(p) && Number.isFinite(p[0]) && typeof p[1] === 'string') : [];
  return { v: 1, by: String(t.by ?? ''), language: String(t.language ?? ''), source: String(t.source ?? ''), seconds: Number(t.seconds) || (words.at(-1)?.[1] ?? 0) / 100, words, rate: Number(t.rate) || 10, raw: String(t.raw ?? ''), clean: String(t.clean ?? ''), ...(t.cleaned === false ? { cleaned: false } : {}), ...(parts.length ? { parts } : {}), ...(t.order ? { order: t.order } : {}) };
}
/** One that waits for its transcript. */
export const ordered = (source: string, order: Order): string => `${JSON.stringify({ v: 1, by: '', language: order.language, source, seconds: 0, words: [], rate: 10, raw: '', clean: '', order })}\n`;

export function bytes(b64: string): Uint8Array {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** 12:34, or 1:02:34. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds + 1e-6)), two = (n: number): string => String(n).padStart(2, '0'), h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
/** What you type to go somewhere: 12:34, 1:02:34, or minutes alone. */
export function unclock(text: string): number | null {
  const t = text.trim();
  if (/^\d{1,4}$/.test(t)) return Number(t) * 60;
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]?\d)$/.exec(t);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** Some sentences said in one go. `from` and `to` in seconds; `words` are those of the tape from the first up to, not with, the last. */
export interface Passage { from: number; to: number; first: number; last: number }

export const ENDS = /[.?!…]["'”’)\]]*$/, BREAKS = /[,;:–—]["'”’)\]]*$/;
/** `starts`: where another file begins, in seconds. No passage goes over that. */
export function passages(words: Said[], starts: number[] = []): Passage[] {
  const out: Passage[] = [], at = (i: number): number => words[i][0] / 100, till = (i: number): number => words[i][1] / 100;
  const mid = (i: number): number => (at(i) + till(i)) / 2, seam = (i: number): boolean => starts.some((s) => mid(i) < s && mid(i + 1) >= s);
  const gap = (i: number): number => (i + 1 < words.length && !seam(i) ? at(i + 1) - till(i) : Infinity);
  const add = (first: number, last: number): void => { out.push({ from: at(first), to: till(last - 1), first, last }); };
  for (let first = 0; first < words.length;) {
    // The best place to stop in reach: the end of a sentence, late rather than early, and where you draw breath.
    let best = -1, most = -Infinity, i = first;
    for (; i < words.length; i++) {
      const long = till(i) - at(first), pause = gap(i);
      if (i > first && long > MOST) break;
      if (pause >= SILENCE) { best = i; break; }
      if (long < LEAST) continue;
      const ends = ENDS.test(words[i][2]), worth = (ends ? 10 : BREAKS.test(words[i][2]) ? 3 : 0) + Math.min(4, pause / PAUSE * 2) - Math.abs(long - GOOD) / 4;
      if (worth > most) { most = worth; best = i; }
    }
    if (i >= words.length && best < words.length - 1 && till(words.length - 1) - at(first) <= MOST) best = words.length - 1;
    if (best < first) best = Math.max(first, i - 1);
    add(first, best + 1);
    first = best + 1;
  }
  return out;
}

/** A passage in its place: the item it is in its section, and where in its text each word stands. */
export interface Placed extends Passage { page: number; item: number; /** The letter each word begins at. */ starts: number[]; text: string }
/** Between two paragraphs, as in a book. */
const STEP = 30;

/** `cut`: the passages, where they are known already; a corrected transcript keeps those of the recogniser, and one may have no word left. */
export function sections(words: Said[], seconds: number, starts: number[] = [], cut = passages(words, starts)): { parts: Section[]; all: Placed[] } {
  const many = Math.max(1, Math.ceil(seconds / SECTION), Math.floor((words.at(-1)?.[0] ?? 0) / 100 / SECTION) + 1, Math.floor((cut.at(-1)?.from ?? 0) / SECTION) + 1), parts: Section[] = Array.from({ length: many }, () => ({ root: { tag: 'div', attrs: {}, kids: [] }, items: [], tall: STEP, ids: new Map(), pages: [], styles: [], own: [] }));
  const all = cut.map((p, n): Placed => {
    const page = Math.floor(p.from / SECTION) + 1, s = parts[page - 1], item = s.items.length, starts: number[] = [];
    let text = '';
    for (const w of words.slice(p.first, p.last)) { if (text) text += ' '; starts.push(text.length); text += w[2].trim(); }
    const time: Node = { tag: 'span', attrs: { class: 'pdfr-time', 'data-at': String(p.from) }, kids: [{ text: clock(p.from), item: -1, at: 0 }] };
    s.root.kids.push({ tag: 'p', attrs: { class: text ? 'pdfr-pass' : 'pdfr-pass is-bare', 'data-pass': String(n) }, kids: [time, { text, item, at: 0 }] });
    s.items.push({ str: text, hasEOL: true, x: 0, y: s.tall, w: 100, h: 10 } satisfies TextItem);
    s.tall += text.length + STEP;
    return { ...p, page, item, starts, text };
  });
  return { parts, all };
}

/** The last passage that has begun; -1 before the first. */
export function passageAt(all: Passage[], t: number): number {
  let a = 0, b = all.length;
  while (a < b) { const m = (a + b) >> 1; if (all[m].from <= t) a = m + 1; else b = m; }
  return a - 1;
}
/** The word at a letter of a passage. */
export const wordAt = (p: Placed, offset: number): number => p.first + Math.max(0, p.starts.findLastIndex((s) => s <= offset));
/** The last word that has begun. */
export function wordNow(words: Said[], p: Placed, t: number): number {
  let i = p.first;
  while (i + 1 < p.last && words[i + 1][0] / 100 <= t) i++;
  return i;
}
/** The sentence around a word of a passage, in letters. */
export function sentenceOf(words: Said[], p: Placed, word: number): { from: number; to: number } {
  if (p.first === p.last) return { from: 0, to: 0 };
  let a = word, b = word;
  while (a > p.first && !ENDS.test(words[a - 1][2])) a--;
  while (b + 1 < p.last && !ENDS.test(words[b][2])) b++;
  const end = b + 1 < p.last ? p.starts[b + 1 - p.first] - 1 : p.text.length;
  return { from: p.starts[a - p.first], to: end };
}

export interface Stretch { page: number; range: { from: Spot; to: Spot } }
const whole = (ps: Placed[], from: Spot, to: Spot): Stretch[] => {
  const out: Stretch[] = [];
  ps.forEach((p, i) => {
    const a = i ? { item: p.item, offset: 0 } : from, b = i === ps.length - 1 ? to : { item: p.item, offset: p.text.length }, last = out.at(-1);
    if (last?.page === p.page) last.range.to = b; else out.push({ page: p.page, range: { from: a, to: b } });
  });
  return out;
};
/** Whole passages, from one to another. */
export const these = (all: Placed[], a: number, b: number): Stretch[] => { const ps = all.slice(a, b + 1); return ps.length ? whole(ps, { item: ps[0].item, offset: 0 }, { item: ps.at(-1)!.item, offset: ps.at(-1)!.text.length }) : []; };
/** The words said between two moments: those of which more than half lies within. */
export function between(words: Said[], all: Placed[], from: number, to: number): Stretch[] {
  const mid = (w: Said): number => (w[0] + w[1]) / 200, a = words.findIndex((w) => mid(w) >= from), b = words.findLastIndex((w) => mid(w) <= to);
  if (a < 0 || b < a) return [];
  const pa = all.findIndex((p) => a < p.last), pb = all.findIndex((p) => b < p.last), last = all[pb], i = b - last.first;
  return whole(all.slice(pa, pb + 1), { item: all[pa].item, offset: all[pa].starts[a - all[pa].first] }, { item: last.item, offset: i + 1 < last.starts.length ? last.starts[i + 1] - 1 : last.text.length });
}
/** The first words of a passage, for a list. */
export const begins = (text: string, most = 44): string => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}…`);
/** A title out of the name of a file. */
export const titleFrom = (file: string): string => { const t = file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** Files of one recording in the order they are played: by their names, 2 before 10. */
export const inOrder = <T extends { name: string }>(files: T[]): T[] => [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }));
/** What the names of several files have in common, as the title of the whole; the name of the first if that is nothing. */
export function titleOfAll(names: string[]): string {
  const all = names.map((n) => titleFrom(n).split(' ')), first = all[0] ?? [];
  let n = 0;
  while (all.length > 1 && n < first.length && all.every((w) => w[n]?.toLowerCase() === first[n].toLowerCase())) n++;
  const same = first.slice(0, n);
  // "Part" of "Part 1, Part 2" belongs to the number that is gone.
  while (same.length && /^(?:part|pt|disc|disk|cd|tape|track|side|session|no|vol|volume|#|[-,.]+)\.?$/i.test(same.at(-1)!)) same.pop();
  return same.join(' ').replace(/[\s,.:-]+$/, '') || titleFrom(names[0] ?? '');
}
