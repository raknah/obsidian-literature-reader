/** The shape of a marked passage: one row a line, joined into one figure with only its outer corners round. */
import type { Span } from './pdf-text.ts';
import type { Box } from './pdf-trim.ts';

export interface Word { item: number; from: number; to: number; box: Box }
/** One line of a passage, in fractions of the sheet. */
export interface Row { x0: number; x1: number; y0: number; y1: number }

export function rows(words: Word[], s: Span): Row[] {
  const out: (Row & { last: Box })[] = [];
  for (const w of words) {
    const a = w.item === s.from.item ? Math.max(w.from, s.from.offset) : w.from, b = w.item === s.to.item ? Math.min(w.to, s.to.offset) : w.to;
    if (w.item < s.from.item || w.item > s.to.item || b <= a) continue;
    const x0 = w.box.x + w.box.w * (a - w.from) / (w.to - w.from), x1 = w.box.x + w.box.w * (b - w.from) / (w.to - w.from), { y, h } = w.box, l = out.at(-1);
    const mid = l ? Math.abs(y + h / 2 - l.last.y - l.last.h / 2) : 0, tall = l ? Math.max(h, l.y1 - l.y0) : 0;
    if (l && mid < tall * 0.6 && x0 > l.last.x - 0.01 && x0 - l.x1 < tall * 4) {
      l.x1 = Math.max(l.x1, x1);
      if (h > (l.y1 - l.y0) * 1.02) { l.y0 = y; l.y1 = y + h; }
      l.last = w.box;
    } else out.push({ x0, x1, y0: y, y1: y + h, last: w.box });
  }
  return out.map(({ x0, x1, y0, y1 }) => ({ x0, x1, y0, y1 }));
}

/** Boxes to draw; `round` goes clockwise from the top left. `flat`: how much less of its height a pixel is than on a page, for a whole chapter of a book. */
export function shape(r: Row[], flat = 1): { box: Box; round: [boolean, boolean, boolean, boolean] }[] {
  const meet = (a: Row | undefined, b: Row | undefined): boolean => !!a && !!b && b.y0 > a.y0 && b.y0 - a.y1 < (a.y1 - a.y0) * 0.95 && a.x0 < b.x1 && a.x1 > b.x0;
  const PAD = 0.004, E = 0.005;
  return r.map((l, i) => {
    const u = meet(r[i - 1], l) ? r[i - 1] : null, d = meet(l, r[i + 1]) ? r[i + 1] : null;
    const top = u ? (u.y1 + l.y0) / 2 : l.y0 - 0.0015 * flat, end = d ? (l.y1 + d.y0) / 2 : l.y1 + 0.0015 * flat;
    return {
      box: { x: l.x0 - PAD, y: top, w: l.x1 - l.x0 + 2 * PAD, h: end - top },
      round: [!u || l.x0 < u.x0 - E, !u || l.x1 > u.x1 + E, !d || l.x1 > d.x1 + E, !d || l.x0 < d.x0 - E],
    };
  });
}

/**
 * Words of one line, fitted to its print. PDF.js sets a line in a stand-in font and stretches it, so that only its two
 * ends are exact. The widest gaps in the ink are the spaces; each must lie near where a space was expected.
 * `ink`: which pixel columns of the line have any; `words`: from and to, estimated, in the same pixels; `em` in pixels.
 */
export function fitWords(ink: boolean[], words: [number, number][], em: number): [number, number][] {
  const gaps: [number, number][] = [];
  for (let x = 0, from = -1; x < ink.length; x++) {
    if (!ink[x]) { if (from < 0) from = x; continue; }
    if (from > 0) gaps.push([from, x]);
    from = -1;
  }
  const spaces = [...gaps].sort((a, b) => b[1] - b[0] - a[1] + a[0]).slice(0, words.length - 1).sort((a, b) => a[0] - b[0]);
  if (!words.length || spaces.length < words.length - 1) return words;
  if (spaces.some(([a, b], i) => Math.abs((a + b) / 2 - (words[i][1] + words[i + 1][0]) / 2) > em * 0.9)) return words;
  const first = ink.indexOf(true), last = ink.lastIndexOf(true);
  return words.map((w, i) => [i ? spaces[i - 1][1] : Math.max(w[0] - em * 0.3, first < 0 ? w[0] : first), i < spaces.length ? spaces[i][0] : last < 0 ? w[1] : last + 1]);
}
