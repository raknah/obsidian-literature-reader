/**
 * Spaces that PDF.js does not report. It takes a gap for a space from 0.102 of the type size on; a line that was set tight has
 * its word spaces below that. Established on one book: they begin near 0.07, while the space between two letters of a word
 * ends near 0.06. A gap alone proves nothing, so the words of the document decide with it; in doubt nothing is changed.
 */
import { accents, type Vocabulary } from './pdf-text.ts';

export const NARROW = 0.07;
const SPACE = 102;
/** What comes before a space even where the next word is not known. */
const STOP = /[,;:)]$|[\p{L}\p{M}]{3}\.$|\p{L}\.\p{L}\.$/u;
const clean = (s: string): string => accents(s).replace(/[ﬀ-ﬆ]/g, (c) => c.normalize('NFKD')).normalize('NFC');
const EDGE = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu;

/** What a run of text is given: letters, and by how much the next one is pulled back. */
type Glyph = number | { unicode?: string; isSpace?: boolean } | null;

export class Spaces {
  private words: Vocabulary;
  /** Words with a narrow gap in them, as the text has them, and their parts. */
  private tight = new Map<string, string[]>();
  /** Words that also stand without one. */
  private whole = new Set<string>();
  /** A mark a run begins with and the word after it: whether there is a narrow gap between. The word before it is in another run. */
  private led = new Map<string, boolean>();
  constructor(words: Vocabulary) { this.words = words; }

  /** A page, as PDF.js has it for drawing. */
  add(fn: number[], args: unknown[], ops: { showText: number; setCharSpacing?: number; setFont?: number; save?: number; restore?: number }): void {
    // Some files put a space after every letter and pull the next one back; only both together are the gap.
    let set = { after: 0, size: 1 };
    const kept: (typeof set)[] = [];
    fn.forEach((f, k) => {
      const a = args[k] as unknown[] | null | undefined;
      if (f === ops.showText) this.run((a?.[0] ?? []) as Glyph[], set.after / set.size * 1000);
      else if (f === ops.setCharSpacing) set = { ...set, after: Number(a?.[0]) || 0 };
      else if (f === ops.setFont) set = { ...set, size: Math.abs(Number(a?.[1])) || 1 };
      else if (f === ops.save) kept.push(set);
      else if (f === ops.restore) set = kept.pop() ?? set;
    });
  }
  private run(glyphs: Glyph[], after: number): void {
    const g: { c: string; gap: number; space: boolean }[] = [];
    let gap = 0;
    for (const x of glyphs) {
      if (typeof x === 'number') { gap -= x; continue; }
      if (!x?.unicode) continue;
      g.push({ c: x.unicode, gap, space: !!x.isSpace || !x.unicode.trim() });
      gap = after;
    }
    // In a heading set wide every letter has such a gap.
    const wide = (i: number): boolean => !!g[i] && !g[i].space && g[i].gap >= 60 && g[i].gap < 160, cut = (i: number): boolean => g[i].gap >= NARROW * 1000 && /^\p{L}/u.test(g[i].c) && !wide(i - 1) && !wide(i + 1);
    if (/^[,;:)]$/.test(g[0]?.c ?? '') && g[1] && /^\p{L}/u.test(g[1].c)) {
      const n = g.findIndex((x, i) => i > 0 && (x.space || x.gap >= SPACE)), key = clean(g.slice(0, n < 0 ? g.length : n).map((x) => x.c).join('')).replace(/[^\p{L}\p{M}\p{N}]+$/u, '');
      this.led.set(key, cut(1) && this.led.get(key) !== false);
    }
    let parts = [''];
    const end = (): void => {
      const p = parts.map(clean), all = p.join('').replace(EDGE, '');
      if (p.length > 1) { p[0] = p[0].replace(/^[^\p{L}\p{M}\p{N}]+/u, ''); p.push(p.pop()!.replace(/[^\p{L}\p{M}\p{N}]+$/u, '')); this.tight.set(all, p); } else if (all) this.whole.add(all);
      parts = [''];
    };
    g.forEach((x, i) => {
      if (x.space || x.gap >= SPACE) end();
      else if (i && cut(i)) parts.push('');
      if (!x.space) parts[parts.length - 1] += x.c;
    });
    end();
  }

  /** The word with its spaces, or null if it is one. */
  within(word: string): string | null {
    const mark = /^(.*?[\p{L}\p{M}\p{N}])([,;:)]\p{L}.*)$/su.exec(word);
    if (mark && this.led.get(mark[2])) return `${this.within(mark[1]) ?? mark[1]}${mark[2][0]} ${this.within(mark[2].slice(1)) ?? mark[2].slice(1)}`;
    const parts = this.tight.get(word);
    if (!parts || this.whole.has(word)) return null;
    const out = parts.reduce((s, p) => s + (this.between(s, p) ? ' ' : '') + p);
    return out === word ? null : out;
  }
  /** Whether two pieces of text with a narrow gap between them are two words. */
  between(a: string, b: string): boolean {
    if (!/^\p{L}/u.test(b)) return false;
    if (STOP.test(a)) return true;
    const x = /[\p{L}\p{M}]+$/u.exec(a)?.[0], y = /^[\p{L}\p{M}]+/u.exec(b)?.[0];
    return !!x && !!y && this.words.apart(x, y);
  }
}
