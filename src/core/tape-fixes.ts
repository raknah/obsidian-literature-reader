/**
 * Corrections of a transcript. What the recogniser wrote is never changed: each correction says what stood where,
 * in time, and what is said there. So a transcript made anew gets them again, each device writes a file of its own, and
 * everything can be taken back. Passages and links keep the places the recogniser's words gave them: a link counts the letters
 * that were heard, whatever has been corrected since.
 */
import type { Section } from './epub-text.ts';
import { locate } from './pdf-match.ts';
import type { Span, TextItem } from './pdf-text.ts';
import { ENDS, passages, sections, wordAt, type Passage, type Placed, type Said } from './tape.ts';

/**
 * From and to in hundredths of a second, as the words stood that are replaced; what stood there; what is said, or nothing; the word
 * before it and the one after it, empty at the two ends of a recording. Lines of the first days have no neighbours.
 */
export type Fix = [from: number, to: number, was: string, now: string, before?: string, after?: string];
/** Which recording: the name of your file and its length. Both stay when it is written down anew. */
export type Of = [source: string, seconds: number];
/** What you did in one go is one line of the file, and taken back in one go. `at`: milliseconds. `on`: the very transcript you had before you. */
export type Step = { id: string; at: number; of?: Of; on?: string } & ({ fixes: Fix[] } | { undo: string });

export const written = (s: Step): string => `${JSON.stringify(s)}\n`;
const isFix = (f: unknown): f is Fix => Array.isArray(f) && Number.isFinite(f[0]) && Number.isFinite(f[1]) && typeof f[2] === 'string' && typeof f[3] === 'string' && [f[4], f[5]].every((w) => w === undefined || typeof w === 'string');
const isOf = (o: unknown): o is Of => Array.isArray(o) && typeof o[0] === 'string' && Number.isFinite(o[1]);
const called = (s: string): string => s.normalize('NFC').trim().toLowerCase();
/** Whether two are the same recording. Another program may measure its length a little otherwise. */
export const sameRecording = (a: Of, b: Of): boolean => called(a[0]) === called(b[0]) && Math.abs(a[1] - b[1]) <= 2;
/** The files of all devices, as one list in the order it was done. `broken`: lines nobody can read. */
export function readSteps(files: string[]): { steps: Step[]; broken: number } {
  const all = new Map<string, Step>();
  let broken = 0;
  for (const l of files.flatMap((f) => f.split('\n'))) {
    if (!l.trim()) continue;
    try {
      const s = JSON.parse(l) as { id?: unknown; at?: unknown; of?: unknown; on?: unknown; fixes?: unknown; undo?: unknown };
      if (typeof s.id !== 'string' || !Number.isFinite(s.at)) throw new Error('no step');
      const head = { id: s.id, at: Number(s.at), ...(isOf(s.of) ? { of: s.of } : {}), ...(typeof s.on === 'string' ? { on: s.on } : {}) };
      if (typeof s.undo === 'string') all.set(s.id, { ...head, undo: s.undo });
      else if (Array.isArray(s.fixes) && s.fixes.every(isFix)) all.set(s.id, { ...head, fixes: s.fixes });
      else throw new Error('no step');
    } catch { broken++; }
  }
  return { steps: inOrder([...all.values()]), broken };
}
/** Each once, in the order in which you made them, on whichever device. */
export const inOrder = (steps: Step[]): Step[] => [...new Map(steps.map((s) => [s.id, s])).values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

/** A word without its signs, for comparing. Accents count: *śakti* is not *sakti*. */
export const bare = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/** The ending of whose something is. */
const OWN = /['’]s$/iu;
/** And without its accents: what a correction has most likely made of it. */
const plain = (s: string): string => bare(s).normalize('NFD').replace(/\p{M}+/gu, '') || s;
const split = (s: string): string[] => s.normalize('NFC').split(/\s+/).filter(Boolean);
/** The signs before a word, the word, and those after it. */
function cored(s: string): [string, string, string] {
  const a = s.search(/[\p{L}\p{N}]/u);
  if (a < 0) return ['', s, ''];
  const end = /[^\p{L}\p{M}\p{N}]*$/u.exec(s)!.index;
  return [s.slice(0, a), s.slice(a, end), s.slice(end)];
}

/** Which of two lists of words are the same, in order. */
function same(a: string[], b: string[]): [number, number][] {
  let i = 0, x = a.length, y = b.length;
  const out: [number, number][] = [], tail: [number, number][] = [];
  while (i < x && i < y && a[i] === b[i]) out.push([i, i++]);
  while (x > i && y > i && a[x - 1] === b[y - 1]) tail.unshift([--x, --y]);
  const n = x - i, m = y - i, w = m + 1, t = new Uint32Array((n + 1) * w);
  for (let p = n - 1; p >= 0; p--) for (let q = m - 1; q >= 0; q--) t[p * w + q] = a[i + p] === b[i + q] ? t[(p + 1) * w + q + 1] + 1 : Math.max(t[(p + 1) * w + q], t[p * w + q + 1]);
  for (let p = 0, q = 0; p < n && q < m;) { if (a[i + p] === b[i + q]) out.push([i + p++, i + q++]); else if (t[(p + 1) * w + q] >= t[p * w + q + 1]) p++; else q++; }
  return [...out, ...tail];
}

/** Hundredths of a second a letter takes, where nothing says how long a word was. */
const LETTER = 7;
const long = (s: string): number => bare(s).length + 1;
/** Words one after the other between two moments, by their length. */
function share(words: string[], from: number, to: number): Said[] {
  const all = words.reduce((n, w) => n + long(w), 0);
  let gone = 0;
  return words.map((w) => { const a = from + (to - from) * gone / all; gone += long(w); return [Math.round(a), Math.round(from + (to - from) * gone / all), w]; });
}
/** A word, and which of the old ones it stands for: `a` up to, not with, `b`; an added one stands for none, and is at `a`. */
interface Laid { w: Said; a: number; b: number }
/**
 * When the words of a correction are said. One for one they take the time of the word they replace; else those that stayed keep
 * theirs, and the others share what was replaced. An added word takes the pause after the one before it, and where there is none a
 * part of that one. `free`: when the next word begins.
 */
function lay(old: Said[], now: string[], free: number): Laid[] {
  if (!old.length || !now.length) return [];
  const one = (w: string, k: number): Laid => ({ w: [old[k][0], old[k][1], w], a: k, b: k + 1 });
  if (old.length === now.length) return now.map(one);
  const out: Laid[] = [], marks = [...same(old.map((w) => plain(w[2])), now.map(plain)), [old.length, now.length] as [number, number]];
  let i = 0, j = 0;
  for (const [p, q] of marks) {
    const fresh = now.slice(j, q), added = (w: Said): Laid => ({ w, a: p, b: p });
    if (fresh.length && p > i) out.push(...(p - i === fresh.length ? fresh.map((w, k) => one(w, i + k)) : share(fresh, old[i][0], old[p - 1][1]).map((w): Laid => ({ w, a: i, b: p }))));
    else if (fresh.length) {
      const before = out.at(-1), next = p < old.length ? old[p][0] : free, want = fresh.reduce((n, w) => n + long(w) * LETTER, 0);
      if (before && next - before.w[1] >= want) out.push(...share(fresh, before.w[1], before.w[1] + want).map(added));
      else if (before) { const [w, ...rest] = share([before.w[2], ...fresh], before.w[0], Math.max(before.w[1], Math.min(next, before.w[1] + want))); before.w = w; out.push(...rest.map(added)); }
      else { const all = share([...fresh, now[q]], old[p][0], old[p][1]); out.push(...all.slice(0, -1).map(added), { w: all.at(-1)!, a: p, b: p + 1 }); i = p + 1; j = q + 1; continue; }
    }
    if (p < old.length) out.push(one(now[q], p));
    i = p + 1; j = q + 1;
  }
  return out;
}
export const timed = (old: Said[], now: string[], free: number): Said[] => lay(old, now, free).map((l) => l.w);

/** What you changed in a passage: `old` are its words, `text` what you left there. `at`: when the passage is said, for one without a word; `beside`: the words before and after the passage. */
export function changes(old: Said[], text: string, at: { from: number; to: number }, beside: [string, string] = ['', '']): Fix[] {
  const now = split(text), all = (w: (string | Said)[]): string => w.map((x) => (typeof x === 'string' ? x : x[2].trim())).join(' ');
  if (!old.length) return now.length ? [[Math.round(at.from * 100), Math.round(at.to * 100), '', now.join(' '), ...beside]] : [];
  const runs: [number, number, number, number][] = [];
  let i = 0, j = 0;
  for (const [p, q] of [...same(old.map((w) => w[2].trim().normalize('NFC')), now), [old.length, now.length]]) {
    if (p > i || q > j) {
      let r: [number, number, number, number] = [i, p, j, q];
      // Only added: the word beside it says where.
      if (p === i) r = i ? [i - 1, p, j - 1, q] : [i, p + 1, j, q + 1];
      const last = runs.at(-1);
      if (last && r[0] < last[1]) { last[1] = r[1]; last[3] = r[3]; } else runs.push(r);
    }
    i = p + 1; j = q + 1;
  }
  // They are laid on one after the other: the word before is one of yours already, the one after still stands as it was.
  const before = (c: number): string => (c ? now[c - 1] : beside[0]), after = (b: number): string => old[b]?.[2].trim() ?? beside[1];
  return runs.flatMap(([a, b, c, d]): Fix[] => {
    if (b - a !== d - c) return [[old[a][0], old[b - 1][1], all(old.slice(a, b)), now.slice(c, d).join(' '), before(c), after(b)]];
    return old.slice(a, b).flatMap((w, k): Fix[] => (w[2].trim().normalize('NFC') === now[c + k] ? [] : [[w[0], w[1], w[2].trim(), now[c + k], before(c + k), after(a + k + 1)]]));
  });
}

/** How a correction found its place: where it was made; on the same words a little beside it, in a transcript made anew; it is written like that now; or nowhere for sure, and you are asked. */
export type Found = 'there' | 'near' | 'done' | 'ask';
/** Hundredths of a second: a recogniser does not hear the same word at the same moment twice. */
const NEAR = 200;
/** A word as it stands: `a` up to `b` are the words of the recogniser it stands for, none if it was added there; `p` its passage. */
interface Word { w: Said; a: number; b: number; p: number }
/** A word among those of some passages: the `k`th of its own. */
interface Spot { w: Said; p: number; k: number }
interface Hit { i: number; n: number; sides: number; off: number }
/** What two words have in common to be the same one. */
const key = (s: string): string => bare(s) || s.trim();
/** Whether some words are among others, one after the other. */
const within = (some: string[], all: string[]): boolean => ` ${all.join(' ')} `.includes(` ${some.join(' ')} `);
/** A short name for what a recogniser wrote, by which it is known again. */
function printOf(words: Said[]): string {
  let h = 0x811c9dc5;
  const add = (n: number): void => { h = Math.imul(h ^ n, 0x01000193) >>> 0; };
  for (const [a, b, w] of words) { add(a); add(b); for (let i = 0; i < w.length; i++) add(w.charCodeAt(i)); }
  return `${words.length.toString(36)}-${h.toString(36)}`;
}

/** One more place in the recording where the same was written, and what would stand there. */
export interface Again { fix: Fix; pass: number; before: string; said: string; now: string; after: string }

export class Transcript {
  /** As the recogniser wrote it, and its passages. */
  readonly heard: Said[];
  readonly told: Placed[];
  /** As it stands now. */
  words: Said[];
  all: Placed[];
  parts: Section[];
  /** Corrections that are not where they were made, since the transcript was made anew. */
  loose: { fix: Fix; found: Found; pass: number }[] = [];
  /** Corrections in force. */
  count = 0;
  /** The transcript as it was heard, by a short name. */
  readonly print: string;
  private now: Word[] | null = null;
  /** The same, passage by passage. */
  private rows: Word[][];
  /** When each passage begins, in hundredths of a second. */
  private readonly begins: number[];
  private readonly seconds: number;
  private readonly places = new Map<string, number>();
  private readonly own: Section[];
  private readonly passOf: Uint32Array;
  /** What has ever been written in a passage by a correction, taken back or not. */
  private ever = new Map<number, Set<string>>();

  constructor(words: Said[], seconds: number, starts: number[] = [], steps: Step[] = []) {
    // A word of two words would be one thing in the file and two in your field.
    this.heard = words.some((w) => /\S\s+\S/.test(w[2])) ? words.flatMap((w) => share(split(w[2]), w[0], w[1])) : words;
    this.seconds = seconds;
    const { all, parts } = sections(this.heard, seconds, starts, passages(this.heard, starts));
    this.told = this.all = all; this.own = this.parts = parts; this.words = this.heard;
    this.passOf = new Uint32Array(this.heard.length);
    all.forEach((p, i) => { this.places.set(`${p.page} ${p.item}`, i); this.passOf.fill(i, p.first, p.last); });
    this.begins = all.map((p) => this.heard[p.first][0]); this.rows = all.map((_p, i) => this.asHeard(i)); this.print = printOf(this.heard);
    if (steps.length) this.set(steps);
  }

  /** Everything you have corrected so far. Back come the passages that are another text now. */
  set(steps: Step[]): number[] {
    const was = this.all, gone = new Set(steps.flatMap((s) => ('undo' in s ? [s.undo] : []))), live = steps.flatMap((s) => ('fixes' in s && !gone.has(s.id) ? [s] : []));
    this.loose = []; this.ever = new Map(); this.count = live.reduce((n, s) => n + s.fixes.length, 0);
    for (const s of steps) if ('fixes' in s) for (const f of s.fixes) this.wrote(this.passAt((f[0] + f[1]) / 2), f);
    const rows = this.rows = this.told.map((_p, i) => this.asHeard(i));
    if (!this.count) { this.now = null; this.words = this.heard; this.all = this.told; this.parts = this.own; } else {
      for (const s of live) {
        const sure = s.on === this.print, touched = new Set<number>();
        for (const f of s.fixes) { const { found, pass } = this.put(rows, f, sure); if (found === 'there' || found === 'near') { touched.add(pass); this.wrote(pass, f); } if (found !== 'there') this.loose.push({ fix: f, found, pass }); }
        for (const p of touched) this.settle(rows, p);
      }
      const now = this.now = rows.flat();
      this.words = now.map((x) => x.w);
      // Each passage has its own words, whatever times they have: nothing you write in one can come into another.
      let at = 0;
      const cut = this.told.map((p, i): Passage => { const first = at; at += rows[i].length; return { from: p.from, to: p.to, first, last: at }; });
      const { all, parts } = sections(this.words, this.seconds, [], cut);
      this.all = all; this.parts = parts;
      // It stands there by now: you have written it, or took out what was left. Not if the old words still stand right beside it.
      for (const l of this.loose) if (l.found === 'ask') {
        const { a, b, said } = this.here(l.fix), n = split(l.fix[3]).length, old = split(l.fix[2]), m = old.length, is = (i: number): boolean => m > 0 && i >= 0 && old.every((w, k) => this.words[i + k] && key(this.words[i + k][2]) === key(w)); if (n ? b > a && this.says(a, a + n) === l.fix[3] && !is(a - m) && !is(a + n) : !said) l.found = 'done';
      }
    }
    return this.all.flatMap((p, i) => (p.text === was[i].text ? [] : [i]));
  }
  private asHeard(i: number): Word[] { const { first, last } = this.told[i]; return this.heard.slice(first, last).map((w, k): Word => ({ w, a: first + k, b: first + k + 1, p: i })); }
  /** A passage that reads as it was heard is as it was heard: its times too. */
  private settle(rows: Word[][], p: number): void { const { first, last } = this.told[p]; if (rows[p].length === last - first && rows[p].every((x, k) => x.w[2] === this.heard[first + k][2])) rows[p] = this.asHeard(p); }
  private wrote(p: number, f: Fix): void { const e = this.ever.get(p) ?? new Set<string>(); this.ever.set(p, e); for (const w of split(`${f[2]} ${f[3]}`)) e.add(bare(w)); }
  private passAt(hundredths: number): number {
    let a = 0, b = this.begins.length;
    while (a < b) { const m = (a + b) >> 1; if (this.begins[m] <= hundredths) a = m + 1; else b = m; }
    return Math.max(0, a - 1);
  }
  /** When the next word begins: what is added before it has to be said by then. The next passage counts, whatever you made of it. */
  private free(rows: Word[][], p: number, k: number): number { return rows[p][k]?.w[0] ?? this.begins[p + 1] ?? Math.max(Math.round(this.seconds * 100), rows[p].at(-1)?.w[1] ?? 0); }

  /** Lays one on. `sure`: it was made on this very transcript, so its place is known, and its text is never weighed against what stands there. */
  private put(rows: Word[][], f: Fix, sure: boolean): { found: Found; pass: number } {
    const [from, to, was, is] = f, fresh = split(is), home = this.passAt((from + to) / 2);
    if (!was) {
      // Into a passage without a word.
      const a = this.passAt(from), same = [a, a - 1, a + 1].filter((p) => this.begins[p] === from && Math.round(this.told[p].to * 100) === to), p = (sure ? same.find((x) => !rows[x].length) ?? same[0] : undefined) ?? home, { first, last } = this.told[p];
      if (rows[p].length) return { found: rows[p].map((x) => key(x.w[2])).join(' ') === fresh.map(key).join(' ') || this.best(this.around(rows, from, to), f, fresh.map(key)) ? 'done' : 'ask', pass: p };
      rows[p] = share(fresh, from, Math.max(from, Math.min(to, from + fresh.reduce((x, w) => x + long(w) * LETTER, 0)))).map((w): Word => ({ w, a: first, b: last, p }));
      return { found: same.includes(p) ? 'there' : 'near', pass: p };
    }
    const l = this.around(rows, from, to), exact = sure ? this.exact(l, f) : null, { found, hit } = exact ? { found: 'there' as Found, hit: exact } : this.weigh(l, f);
    if (!hit) return { found, pass: home };
    const { p, k } = l[hit.i], row = rows[p];
    if (found === 'done' || found === 'ask') return { found, pass: p };
    const old = row.slice(k, k + hit.n), end = old.at(-1)!.b;
    row.splice(k, hit.n, ...lay(old.map((x) => x.w), fresh, this.free(rows, p, k + hit.n)).map(({ w, a, b }): Word => ({ w, a: old[a]?.a ?? end, b: b > a ? old[b - 1].b : old[a]?.a ?? end, p })));
    return { found, pass: p };
  }
  /** The words of the passages around a moment, in order, with a neighbour on each side if there is one: a passage may have no word any more. */
  private around(rows: Word[][], from: number, to: number): Spot[] {
    const out: Spot[] = [];
    let p = this.passAt(from - NEAR) - 1, end = this.passAt(to + NEAR) + 1;
    while (p > 0 && !rows[p].length) p--;
    while (end < rows.length - 1 && !rows[end].length) end++;
    for (p = Math.max(0, p), end = Math.min(rows.length - 1, end); p <= end; p++) rows[p].forEach(({ w }, k) => { out.push({ w, p, k }); });
    return out;
  }
  /** How many of its two neighbours stand beside some words; of a line without neighbours nobody knows. */
  private sides(l: Spot[], [, , , , before, after]: Fix, i: number, n: number): number { const at = (k: number): string => (l[k] ? key(l[k].w[2]) : ''); return before === undefined || after === undefined ? 0 : +(at(i - 1) === key(before)) + +(at(i + n) === key(after)); }
  /** The same words, or others you have put there since, between the same two moments. Several may have the same times: then the text says which, and its neighbours. */
  private exact(l: Spot[], f: Fix): Hit | null {
    const [from, to, was] = f;
    let best: Hit | null = null, most = -1;
    l.forEach((x, i) => {
      if (x.w[0] !== from) return;
      for (let j = i, said = ''; l[j]?.p === x.p; j++) {
        said += `${said && ' '}${l[j].w[2].trim()}`;
        if (l[j].w[1] !== to) continue;
        const sides = this.sides(l, f, i, j - i + 1), same = said.normalize('NFC') === was.normalize('NFC'), is = (same ? 4 : 0) + sides;
        if (is > most && (same || l[j].w[0] <= to)) { most = is; best = { i, n: j - i + 1, sides, off: 0 }; }
      }
    });
    return best;
  }
  /** Where some words stand around that moment: between the right neighbours first, then the nearest. */
  private best(l: Spot[], f: Fix, words: string[]): Hit | null {
    let best: Hit | null = null;
    for (let i = 0; words.length && i + words.length <= l.length; i++) {
      const off = Math.abs(l[i].w[0] - f[0]);
      if (off > NEAR || !words.every((w, k) => key(l[i + k].w[2]) === w)) continue;
      const sides = this.sides(l, f, i, words.length);
      if (!best || sides > best.sides || (sides === best.sides && off < best.off)) best = { i, n: words.length, sides, off };
    }
    return best;
  }
  /** What stands between its two neighbours, in one passage, a word more or less than what stood there, and two at most that did not stand there. */
  private slot(l: Spot[], f: Fix, old: string[]): Hit | null {
    const n = old.length;
    let best: Hit | null = null;
    for (let i = 0; i < l.length; i++) for (let m = Math.max(1, n - 1); m <= n + 1 && l[i + m - 1]?.p === l[i].p; m++) {
      const off = Math.abs(l[i].w[0] - f[0]);
      if (off <= NEAR && this.sides(l, f, i, m) === 2 && l.slice(i, i + m).filter((x) => !old.includes(key(x.w[2]))).length <= 2 && (!best || off < best.off)) best = { i, n: m, sides: 2, off };
    }
    return best;
  }
  /**
   * On another transcript than the one it was made on. Whether it says the right thing by itself is asked first, then whether the old
   * words stand there again, between the same neighbours: one of them is enough for a word that is replaced; where something is only
   * added or taken out it has to be both, since the words themselves prove nothing, and not a word said twice over (*many, many*),
   * of which nobody knows which one is meant. Where the old and the new both stand there, and one has no better neighbours than the
   * other, nobody knows either. Else you decide.
   */
  private weigh(l: Spot[], f: Fix): { found: Found; hit: Hit | null } {
    const [, to, was, is, before, after] = f, told = before !== undefined && after !== undefined, old = split(was).map(key), now = split(is).map(key), o = this.best(l, f, old);
    // One passage has all of it, or none.
    const twice = told && old.length < 3 && [old[0], old.at(-1), now[0], now.at(-1)].some((w) => w === key(before) || w === key(after)), fits = !!o && l[o.i].p === l[o.i + o.n - 1].p, near = (): { found: Found; hit: Hit | null } => (fits ? { found: o!.off ? 'near' : 'there', hit: o } : { found: 'ask', hit: o });
    if (old.join(' ') === now.join(' ')) {
      // Only its signs or its capital.
      if (o && l.slice(o.i, o.i + o.n).map((x) => x.w[2].trim().normalize('NFC')).join(' ') === is) return { found: 'done', hit: o };
      return o && (o.sides || !told) ? near() : { found: 'ask', hit: o };
    }
    if (!now.length) {
      // What stood on both sides of it stands together.
      const shut = told && l.findIndex((x, i) => i > 0 && Math.abs(x.w[0] - to) <= NEAR && key(l[i - 1].w[2]) === key(before) && key(x.w[2]) === key(after));
      if (o && (told ? o.sides === 2 && !twice && (shut as number) < 0 : !o.off)) return near();
      return shut !== false && shut > 0 && o?.sides !== 2 ? { found: 'done', hit: { i: shut, n: 0, sides: 2, off: 0 } } : { found: 'ask', hit: o };
    }
    const adds = within(old, now), cuts = within(now, old), more = adds || cuts || now.length > old.length + 1;
    let c = this.best(l, f, now);
    // All of it stands around the old words already, and may have begun well before them.
    if (adds && o) for (let i = Math.max(0, o.i + o.n - now.length); i <= o.i; i++) if (now.every((w, k) => l[i + k] && key(l[i + k].w[2]) === w)) { const sides = this.sides(l, f, i, now.length); if (!c || sides > c.sides) c = { i, n: now.length, sides, off: o.off }; }
    // Just before the old words or just after them, whenever that is said.
    if (!c && told && o) for (const i of [o.i - now.length, o.i + o.n]) if (i >= 0 && now.every((w, k) => l[i + k] && key(l[i + k].w[2]) === w)) c = { i, n: now.length, sides: this.sides(l, f, i, now.length), off: Infinity };
    if (told && o && c && o.sides && o.sides === c.sides && (c.i >= o.i + o.n || o.i >= c.i + c.n)) return { found: 'ask', hit: o };
    if (c && !(cuts && o && !told) && (!o || c.sides > o.sides || (c.sides === o.sides && c.off <= o.off) || (adds && (o.sides < 2 || c.sides === 2) && c.i <= o.i && c.i + c.n >= o.i + o.n))) return { found: c.sides || !told ? 'done' : 'ask', hit: c };
    if (o && (told ? (more ? o.sides === 2 && !twice : o.sides) : !cuts || !o.off)) return near();
    // Something else again is heard there, between the same two words: you have said what it is.
    const other = told && !adds && !cuts && now.length <= old.length + 1 ? this.slot(l, f, old) : null;
    return { found: other ? 'near' : 'ask', hit: other ?? o ?? c };
  }

  /** What you changed in a passage. */
  changes(pass: number, text: string): Fix[] {
    const p = this.all[pass], old = this.words.slice(p.first, p.last), beside: [string, string] = [this.words[p.first - 1]?.[2].trim() ?? '', this.words[p.last]?.[2].trim() ?? ''], fixes = changes(old, text, p, beside);
    // Tried before it is kept. Words with the same times can be taken for each other: then the whole passage is the correction.
    return !old.length || this.holds(pass, text, fixes) ? fixes : [[old[0][0], old.at(-1)![1], old.map((w) => w[2].trim()).join(' '), split(text).join(' '), ...beside]];
  }
  private holds(pass: number, text: string, fixes: Fix[]): boolean {
    const rows = this.rows.slice(), says = (p: number): string => rows[p]?.map((x) => x.w[2].trim()).join(' ') ?? '', near = [pass - 1, pass + 1].filter((p) => rows[p]), was = near.map(says);
    for (const p of [pass, ...near]) rows[p] = rows[p].slice();
    return fixes.every((f) => { const { found, pass: at } = this.put(rows, f, true); return found === 'there' && at === pass; }) && says(pass).normalize('NFC') === split(text).join(' ') && near.every((p, i) => says(p) === was[i]);
  }
  /** When each word of your field is said, before it is kept. */
  times(pass: number, text: string): number[] {
    const p = this.all[pass], old = this.words.slice(p.first, p.last), now = split(text), t = old.length ? timed(old, now, this.free(this.rows, pass, old.length)) : share(now, p.from * 100, p.to * 100);
    return t.map((w) => w[0] / 100);
  }

  // ---- places: a link counts the letters that were heard

  /** A stretch of the text as it stands, in the letters that were heard. */
  toHeard(page: number, r: Span): Span {
    if (!this.now) return r;
    const i = this.places.get(`${page} ${r.from.item}`), j = this.places.get(`${page} ${r.to.item}`);
    if (i === undefined || j === undefined) return r;
    const p = this.all[i], q = this.all[j], x = wordAt(p, r.from.offset), y = wordAt(q, Math.max(0, r.to.offset - 1));
    let a = this.now[x] && p.last > p.first ? this.now[x].a : this.told[i].first, b = (this.now[y] && q.last > q.first ? this.now[y].b : this.told[j].last) - 1;
    // Only words you have added: what was heard just before them.
    if (b < a) a = b = Math.min(this.told[i].last - 1, Math.max(this.told[i].first, a - 1));
    const s = this.told[this.passOf[a]], e = this.told[this.passOf[b]];
    return { from: { item: s.item, offset: s.starts[a - s.first] + (this.kept(x) ? r.from.offset - p.starts[x - p.first] : 0) }, to: { item: e.item, offset: e.starts[b - e.first] + (this.kept(y) ? r.to.offset - q.starts[y - q.first] : this.heard[b][2].trim().length) } };
  }
  /** A place in a link, as the text stands now; null if the recording has no such place. */
  toNow(page: number, r: Span): Span | null { return this.find(page, r)?.range ?? null; }
  /** `gone`: nothing of it is left, and this is what stands beside it. */
  private find(page: number, r: Span): { range: Span; gone: boolean } | null {
    const i = this.places.get(`${page} ${r.from.item}`), j = this.places.get(`${page} ${r.to.item}`);
    if (!this.now) return i === undefined || j === undefined ? null : { range: r, gone: false };
    if (i === undefined || j === undefined) return null;
    const p = this.told[i], q = this.told[j], a = wordAt(p, r.from.offset), b = wordAt(q, Math.max(0, r.to.offset - 1)), all = this.all.slice(i, j + 1), lo = all[0].first, hi = all.at(-1)!.last;
    let x = -1, y = -1;
    for (let k = lo; k < hi; k++) if (this.now[k].b > a && this.now[k].a <= b) { if (x < 0) x = k; y = k; }
    // What you marked is taken out: the word beside it.
    const gone = x < 0;
    if (gone) { if (hi === lo) return { range: { from: { item: r.from.item, offset: 0 }, to: { item: r.from.item, offset: 0 } }, gone }; x = y = Math.max(lo, this.now.slice(lo, hi).findLastIndex((w) => w.a <= a) + lo); }
    const s = this.all[this.now[x].p], e = this.all[this.now[y].p], from = s.starts[x - s.first], to = e.starts[y - e.first];
    return { gone, range: { from: { item: s.item, offset: from + (this.kept(x) && this.now[x].a === a ? r.from.offset - p.starts[a - p.first] : 0) }, to: { item: e.item, offset: this.kept(y) && this.now[y].a === b ? to + r.to.offset - q.starts[b - q.first] : to + this.words[y][2].trim().length } } };
  }
  /** Whether a word is as it was heard. */
  private kept(k: number): boolean { const x = this.now?.[k]; return !x || (x.b - x.a === 1 && this.heard[x.a][2] === x.w[2]); }

  /**
   * A quotation found again. It may have been written before a word of it was corrected, or between two corrections: then
   * the place of its link holds if all that differs are words that corrections have put in or taken out there. `part`: it goes on in another section.
   */
  locate(quote: string, page: number, r: Span, part = false): { page: number; range: Span } | null {
    const at = this.find(page, r), items = (p: number): TextItem[] | null => this.parts[p - 1]?.items ?? null;
    if (at && this.ever.size) {
      const { from, to } = at.range, i = this.places.get(`${page} ${from.item}`)!, j = this.places.get(`${page} ${to.item}`)!, p = this.all[i], q = this.all[j], tail = [quote, quote.split('\n')[0]];
      if (i === j && p.text.slice(from.offset, to.offset) === quote) return { page, range: at.range };
      const empty = p.last === p.first || q.last === q.first, x = empty ? p.first : wordAt(p, from.offset), y = empty ? p.first - 1 : wordAt(q, Math.max(0, to.offset - 1)), ever = new Set<string>();
      for (let k = i; k <= j; k++) for (const w of this.ever.get(k) ?? []) ever.add(w);
      const now = at.gone ? [] : this.words.slice(x, y + 1).map((w) => bare(w[2])).filter(Boolean);
      for (const t of new Set(tail)) {
        const said = split(t).map(bare), some = said.filter(Boolean);
        if (!some.length) continue;
        // To the word as it stands, here or a few words beside it: words that were added have no place of their own among those that were heard.
        let best = -1;
        if (!empty && i === j) for (let k = Math.max(p.first, x - said.length); k <= y + 1 && k + said.length <= p.last; k++) if (said.every((w, n) => bare(this.words[k + n][2]) === w) && (best < 0 || Math.abs(k - x) < Math.abs(best - x))) best = k;
        if (best >= 0) { const e = best + said.length - 1; return { page, range: { from: { item: p.item, offset: p.starts[best - p.first] }, to: { item: p.item, offset: p.starts[e - p.first] + this.words[e][2].trim().length } } }; }
        const s = same(some, now), a = new Set(s.map((z) => z[0])), b = new Set(s.map((z) => z[1]));
        if (now.every((w, k) => b.has(k) || ever.has(w)) && (part || some.every((w, k) => a.has(k) || ever.has(w)))) return { page, range: at.range };
      }
    }
    return locate(quote, page, at?.range ?? r, items);
  }

  // ---- the same mistake elsewhere

  /** Every other place where the words stand that a correction replaced. Nothing for one that only adds, takes out, or changes signs. */
  again([, , was, is]: Fix): Again[] {
    // *Shiva's* is the same word as *Shiva*: found with it, and it keeps its ending.
    if (OWN.test(cored(was)[1]) && OWN.test(cored(is)[1])) { was = cored(was)[1].replace(OWN, ''); is = cored(is)[1].replace(OWN, ''); }
    const old = split(was), fresh = split(is).join(' '), key = old.map(bare), to = split(is).map(bare), one = key.join(' '), other = to.join(' ');
    const [, core] = cored(fresh), exact = one === other;
    if (!one.trim() || !other.trim() || key.some((k) => !k) || (!exact && (` ${other} `.includes(` ${one} `) || ` ${one} `.includes(` ${other} `)))) return [];
    // Only another capital: then only what is written exactly as it was.
    if (exact && cored(was)[1] === core) return [];
    const out: (Again & { end: number })[] = [], text = (a: number, b: number): string => this.says(a, b);
    this.all.forEach((p, pass) => {
      for (let i = p.first; i + key.length <= p.last; i++) {
        if (!key.every((k, n) => { const w = this.words[i + n][2]; return bare(w) === k || n === key.length - 1 && bare(cored(w)[1].replace(OWN, '')) === k; })) continue;
        const end = i + key.length, said = text(i, end), [lead, whole, tail] = cored(said), ending = bare(whole) === key.join('') ? '' : OWN.exec(whole)?.[0] ?? '', mid = whole.slice(0, whole.length - ending.length);
        if (exact && mid !== cored(was)[1]) continue;
        const first = i === 0 || ENDS.test(this.words[i - 1][2]), now = lead + (first && /^\p{Lu}/u.test(mid) ? core.charAt(0).toUpperCase() + core.slice(1) : core) + ending + tail;
        // The one just before it may be one of these, and is corrected by then.
        const last = out.at(-1), by = last?.end === i ? split(last.now).at(-1)! : this.words[i - 1]?.[2].trim() ?? '';
        if (now !== said) out.push({ end, fix: [this.words[i][0], this.words[end - 1][1], said, now, by, this.words[end]?.[2].trim() ?? ''], pass, before: text(Math.max(p.first, i - 6), i), said, now, after: text(end, Math.min(p.last, end + 6)) });
        i = end - 1;
      }
    });
    return out.map(({ end: _, ...a }) => a);
  }
  /** What is said now where a correction was made, by its time alone; a short word may have moved out of that: then the old words, if they stand near between both their neighbours. */
  private here(f: Fix): { pass: number; a: number; b: number; said: string } {
    const [from, to] = f, pass = this.passAt((from + to) / 2), p = this.all[pass], on = this.words.slice(p.first, p.last).flatMap((w, k) => ((w[0] + w[1]) / 2 >= from && (w[0] + w[1]) / 2 <= to ? [p.first + k] : []));
    if (on.length) return { pass, a: on[0], b: on.at(-1)! + 1, said: this.says(on[0], on.at(-1)! + 1) };
    const old = this.best(this.words.slice(p.first, p.last).map((w, k): Spot => ({ w, p: pass, k })), f, split(f[2]).map(key)), a = p.first + (old?.i ?? 0);
    return old?.sides === 2 ? { pass, a, b: a + old.n, said: this.says(a, a + old.n) } : { pass, a: 0, b: 0, said: '' };
  }
  private says(a: number, b: number): string { return this.words.slice(a, b).map((w) => w[2].trim()).join(' '); }
  /** For one without a sure place: what stands there now, and what it would become; null if nothing does. */
  offer(f: Fix): Again | null {
    const { pass, a, b, said } = this.here(f), p = this.all[pass], now = f[3];
    return !said || said === now ? null : { fix: [this.words[a][0], this.words[b - 1][1], said, now, this.words[a - 1]?.[2].trim() ?? '', this.words[b]?.[2].trim() ?? ''], pass, before: this.says(Math.max(p.first, a - 6), a), said, now, after: this.says(b, Math.min(p.last, b + 6)) };
  }
}
