/** One open recording, with the surface a book has here: five minutes are a section, and each passage that is said an item of its text. */
import { depth, type Section } from '../core/epub-text.ts';
import type { Printed } from '../core/pdf-pages.ts';
import { Spaces } from '../core/pdf-spaces.ts';
import { Vocabulary, type Span, type Spot, type TextItem } from '../core/pdf-text.ts';
import type { Box } from '../core/pdf-trim.ts';
import { Transcript, type Step } from '../core/tape-fixes.ts';
import { begins, between, clock, passageAt, readTape, SECTION, sentenceOf, these, titleFrom, unclock, wordAt, wordNow, type Placed, type Said, type Stretch, type Tape } from '../core/tape.ts';
import { DocError, type Doc, type Heading } from './engine.ts';
import type { Deep } from './epub-engine.ts';

export class Recording implements Deep {
  readonly deep = true;
  readonly timed = true;
  readonly paged = true;
  readonly pages: number;
  readonly labels = null;
  readonly bare = new Set<number>();
  readonly spaces = new Spaces(new Vocabulary());
  outline: Heading[] = [];
  readonly meta: Doc['meta'] = {};
  readonly about: { language: string };
  readonly tape: Tape;
  /** What is said, with your corrections. */
  readonly script: Transcript;
  /** Letters before each section, and in all. */
  private from: number[] = [];
  private letters = 0;

  private constructor(tape: Tape) {
    this.tape = tape; this.about = { language: tape.language };
    this.script = new Transcript(tape.words, tape.seconds, tape.parts?.map((p) => p[0]));
    this.pages = this.parts.length;
    this.count();
  }
  /** Everything that is said, passage by passage. */
  get all(): Placed[] { return this.script.all; }
  get said(): Said[] { return this.script.words; }
  private get parts(): Section[] { return this.script.parts; }
  /** All your corrections so far. Back come the passages that read otherwise now. */
  correct(steps: Step[]): number[] { const other = this.script.set(steps); if (other.length) this.count(); return other; }
  private count(): void {
    const { tape, parts, all } = this;
    this.from = []; this.letters = 0;
    for (const p of parts) { this.from.push(this.letters); this.letters += p.tall; }
    // What each five minutes begin with: a tape has no chapters of its own. Made of several files, it has these, and the minutes stand under them.
    const minutes = parts.flatMap((p, i) => { const item = Math.max(0, p.items.findIndex((t) => t.str)); return p.items.length ? [{ title: begins(p.items[item].str), depth: 0, page: i + 1, y: 0, at: { item, offset: 0 } }] : []; }), files = (tape.parts ?? []).flatMap(([at, name]) => { const p = all.find((x) => x.from >= at - 0.5); return p ? [{ title: titleFrom(name), depth: 0, page: p.page, y: 0, at: { item: p.item, offset: 0 } }] : []; });
    const before = (a: Heading, b: Heading): number => a.page - b.page || (a.at?.item ?? 0) - (b.at?.item ?? 0) || a.depth - b.depth;
    this.outline = files.length ? [...files, ...minutes.map((m) => ({ ...m, depth: 1 }))].sort(before) : minutes;
  }
  static async open(data: ArrayBuffer): Promise<Recording> {
    try { return new Recording(readTape(new TextDecoder().decode(data))); } catch (e) { console.error('Literature Reader', e); throw new DocError('damaged'); }
  }

  // ---- time

  /** When a letter is said. */
  time(page: number, at: Spot = { item: 0, offset: 0 }): number {
    const p = this.placed(page, at.item);
    return p ? (p.first < p.last ? this.said[wordAt(p, at.offset)][0] / 100 : p.from) : (page - 1) * SECTION;
  }
  /** When the sentence begins that this place is in. */
  lineAt(page: number, at: Spot): number {
    const p = this.placed(page, at.item);
    return p ? this.time(page, { item: p.item, offset: sentenceOf(this.said, p, wordAt(p, at.offset)).from }) : this.time(page, at);
  }
  /** When a stretch ends. */
  till(page: number, at: Spot): number { const p = this.placed(page, at.item); return p ? (p.first < p.last ? this.said[wordAt(p, Math.max(0, at.offset - 1))][1] / 100 : p.to) : page * SECTION; }
  private placed(page: number, item: number): Placed | undefined { const first = this.all.findIndex((p) => p.page === page); return first < 0 ? undefined : this.all.slice(first).find((p) => p.page === page && p.item === item); }
  passageAt(t: number): number { return passageAt(this.all, t); }
  sentenceAt(t: number, i: number): { from: number; to: number } { const p = this.all[i]; return sentenceOf(this.said, p, wordNow(this.said, p, t)); }
  /** Some words around a moment, for a hint over the sound. */
  around(t: number): string {
    const p = this.all[this.passageAt(t)];
    if (!p || t > p.to + 2) return '';
    const i = wordNow(this.said, p, t);
    return this.said.slice(Math.max(p.first, i - 3), Math.min(p.last, i + 6)).map((w) => w[2].trim()).join(' ');
  }
  these(a: number, b: number): Stretch[] { return these(this.all, a, b); }
  between(from: number, to: number): Stretch[] { return between(this.said, this.all, from, to); }
  /** Where in the text a moment is. */
  spot(t: number): { page: number; y: number } {
    const p = this.all[Math.max(0, this.passageAt(t))];
    return p ? { page: p.page, y: this.deepAt(p.page, { item: p.item, offset: p.starts[wordNow(this.said, p, t) - p.first] ?? 0 }) } : { page: Math.min(this.pages, Math.floor(t / SECTION) + 1), y: 0 };
  }
  private deepAt(page: number, at: Spot): number { return Math.min(0.9999, depth(this.parts[page - 1], at)); }

  // ---- places in a note: they count the letters that were heard, whatever has been corrected since

  toLink(page: number, r: Span): Span { return this.script.toHeard(page, r); }
  fromLink(page: number, r: Span): Span | null { return this.script.toNow(page, r); }
  locate(quote: string, page: number, r: Span, part: boolean): { page: number; range: Span } | null { return this.script.locate(quote, page, r, part); }

  // ---- what a book has

  text(page: number): TextItem[] { return this.parts[page - 1]?.items ?? []; }
  async items(page: number): Promise<TextItem[]> { return this.text(page); }
  tall(page: number): number { return this.parts[page - 1].tall; }
  async size(page: number): Promise<{ w: number; h: number }> { return { w: 100, h: this.parts[page - 1].tall }; }
  async sizes(): Promise<{ w: number; h: number }[]> { return this.parts.map((p) => ({ w: 100, h: p.tall })); }
  async section(page: number): Promise<Section & { file: string }> { return { ...this.parts[page - 1], file: '' }; }
  async asset(): Promise<null> { return null; }
  async face(): Promise<null> { return null; }
  async landing(): Promise<null> { return null; }
  part(page: number, y: number): number { return (this.from[page - 1] + Math.min(1, Math.max(0, y)) * this.parts[page - 1].tall) / this.letters; }
  at(part: number): { page: number; y: number } { const want = part * this.letters, i = Math.max(0, this.from.findLastIndex((f) => f <= want)); return { page: i + 1, y: Math.min(0.9999, (want - this.from[i]) / this.parts[i].tall) }; }
  /** A time as it is written has lost its fraction: what begins within that second is meant, not what ends in it. */
  printedAt(text: string): { page: number; y: number } | null {
    const t = unclock(text);
    if (t === null || t > this.tape.seconds) return null;
    const next = this.all[this.passageAt(t + 0.999)];
    return this.spot(next && next.from > t ? next.from : t);
  }
  label(page: number, at?: Spot): Printed { const text = clock(this.time(page, at)); return { text, sure: true, as: text }; }
  async words(): Promise<string[]> { return this.parts.map((p) => p.items.map((i) => i.str).join('\n')); }
  async edges(): Promise<string[][]> { return []; }
  hyphenated = (): boolean => false;
  divided = (): boolean => false;
  nonsense(): boolean { return false; }
  scanned(): boolean { return false; }
  known(): boolean { return false; }
  attach(): void { /* Its text is there. */ }
  async rect(): Promise<[number, number, number, number]> { return [0, 0, 0, 0]; }
  async box(): Promise<Box> { return { x: 0, y: 0, w: 1, h: 0.01 }; }
  async picture(): Promise<ArrayBuffer> { throw new Error('no pictures on a tape'); }
  close(): void { /* It stays readable: a mark may still be on its way. */ }
}
