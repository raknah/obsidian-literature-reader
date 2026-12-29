/** Selecting on a page: the word you mean, what goes on over a page break, a box that cuts no letter (design 4.5). */
import { flow } from './pdf-layers.ts';
import type { Word } from './pdf-shape.ts';
import { base, breaks, raised, snap, type Span, type Spot, type TextItem } from './pdf-text.ts';
import type { Box } from './pdf-trim.ts';

/** Index of the word nearest to a point, in fractions; `tall` is the page's height by its width. */
export function nearest(words: Word[], x: number, y: number, tall: number): number {
  let best = -1, least = Infinity;
  words.forEach(({ box: b }, i) => {
    const dx = Math.max(b.x - x, 0, x - b.x - b.w), dy = Math.max(b.y - y, 0, y - b.y - b.h) * tall * 2.4, d = dx * dx + dy * dy;
    if (d < least) { least = d; best = i; }
  });
  return best;
}

/** First and last item of a page that text of these sizes goes on in, or, if the page tells it, its `text`: no footnotes, no running head or foot. */
export function between(items: TextItem[], h: number | number[], number: string, text?: boolean[]): { first: number; last: number } {
  const all = [...items.keys()].filter((i) => items[i].str.trim());
  const line = (at: number): string => all.filter((i) => Math.abs(base(items[i]) - at) < items[i].h * 0.5).map((i) => items[i].str).join(' ');
  const ys = all.map((i) => base(items[i])), edges = [Math.min(...ys), Math.max(...ys)].filter((y) => ` ${line(y)} `.replace(/\s+/g, ' ').includes(` ${number} `));
  const of = all.filter((i) => (text ? text[i] : [h].flat().some((s) => Math.abs(items[i].h - s) < 0.4)) && !edges.some((y) => Math.abs(base(items[i]) - y) < items[i].h * 0.5));
  return { first: of[0] ?? 0, last: of.at(-1) ?? items.length - 1 };
}

/** How far the text of two pages may differ in size and still be the text of one book: in a scan each page has its own measure. */
const ALIKE = 0.18;
/** A passage from a spot on the first page to one on the last, for each page. The text of a book goes on in its quotations, and they in it. */
export function passage(pages: { items: TextItem[]; /** The printed page number. */ number: string }[], from: Spot, to: Spot): Span[] {
  const end = pages.length - 1, h = pages[0].items[from.item].h, looked = pages.map((p) => (end ? flow(p.items) : null)), first = looked[0];
  // In a footnote you goe on in footnotes.
  const same = first && (first.text[from.item] || h > first.body) ? looked.map((f) => (f && Math.abs(f.body - first.body) < first.body * ALIKE ? f : null)) : null;
  const sizes = same ? [...new Set(same.flatMap((f) => f?.sizes ?? []))] : h;
  return pages.map(({ items, number }, n) => {
    if (!end) return snap(items, { from, to });
    const t = between(items, sizes, number, same?.[n]?.text), start = n === 0 ? from : { item: n === end ? Math.min(t.first, to.item) : t.first, offset: 0 };
    const last = Math.max(t.last, start.item);
    return snap(items, { from: start, to: n === end ? to : { item: last, offset: items[last].str.length } });
  });
}

/** Moves the edges, within reason, until they run through white. In pixels of a page of W by H. */
export function grow(ink: (x: number, y: number) => boolean, W: number, H: number, b: Box): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Math.max(1, Math.floor(b.x * W)), y0 = Math.max(1, Math.floor(b.y * H)), x1 = Math.min(W - 2, Math.ceil((b.x + b.w) * W)), y1 = Math.min(H - 2, Math.ceil((b.y + b.h) * H));
  const col = (x: number): boolean => { for (let y = y0; y <= y1; y++) if (ink(x, y)) return true; return false; };
  const row = (y: number): boolean => { for (let x = x0; x <= x1; x++) if (ink(x, y)) return true; return false; };
  for (let n = 0, gap = 0; gap < 9 && x1 < W - 2 && n < 90; n++) { x1++; gap = col(x1) ? 0 : gap + 1; }
  for (let n = 0, gap = 0; gap < 6 && x0 > 1 && n < 60; n++) { x0--; gap = col(x0) ? 0 : gap + 1; }
  // Up and down lies the next line, a few pixels away: the nearest white row, inwards too.
  const white = (from: number, out: 1 | -1): number => {
    if (!row(from)) return from;
    for (let n = 1; n <= 12; n++) for (const y of n <= 6 ? [from - n * out, from + n * out] : [from + n * out]) if (y > 1 && y < H - 2 && !row(y)) return y;
    return from;
  };
  y0 = white(y0, -1); y1 = white(y1, 1);
  return { x0, y0, x1, y1 };
}

/** One printed line: its items, its base line, and the size and font most of it is set in. */
interface Line { from: number; to: number; base: number; h: number; f?: string; x: number; text: string }
function lines(items: TextItem[]): Line[] {
  const out: Line[] = [];
  let from = 0;
  for (let i = 0; i < items.length; i++) {
    if (i < items.length - 1 && !breaks(items, i)) continue;
    const of = items.slice(from, i + 1), most = of.reduce((a, b) => (b.str.trim().length > a.str.trim().length ? b : a)), first = of.find((t) => t.str.trim());
    if (first) out.push({ from, to: i, base: base(most), h: most.h, f: most.f, x: first.x, text: of.map((t) => t.str).join('').trim() });
    from = i + 1;
  }
  return out;
}
/** Do two lines belong to one paragraph, as far as a page shows it? A new column goes on; a heading does not. */
const goesOn = (a: Line, b: Line): boolean => Math.abs(a.h - b.h) < 0.6 && b.base - a.base < a.h * 2.2 && (a.f === b.f || /^\p{Ll}/u.test(b.text));

/** What a full stop does not end a sentence after; one capital is an initial. */
const SHORT = /(?:^|[\s([])(?:e\.g|i\.e|al|figs?|eqs?|refs?|cf|vs|dr|mrs?|ms|prof|st|nos?|pp?|vols?|chs?|secs?|approx|ca|eds?|suppl|tab|viz|\p{Lu})$/iu;
const END = /([.?!…])["'”’)\]]*\s+(?=["'“‘([]*[\p{Lu}\p{N}])/gu;
/** The whole sentence at a place, within its paragraph on this page. */
export function sentence(items: TextItem[], at: Spot): Span {
  const all = lines(items), here = all.findIndex((l) => at.item >= l.from && at.item <= l.to), to = { item: at.item, offset: items[at.item]?.str.length ?? 0 };
  if (here < 0) return { from: at, to };
  let a = here, b = here;
  while (a > 0 && goesOn(all[a - 1], all[a])) a--;
  while (b < all.length - 1 && goesOn(all[b], all[b + 1])) b++;
  let text = '', p = -1;
  const spots: Spot[] = [];
  for (let i = all[a].from; i <= all[b].to; i++) {
    if (raised(items, i) !== 1) [...items[i].str].reduce((offset, c) => { if (p < 0 && (i > at.item || (i === at.item && offset + c.length > at.offset))) p = text.length; text += c; for (let k = 0; k < c.length; k++) spots.push({ item: i, offset: offset + k }); return offset + c.length; }, 0);
    if (breaks(items, i)) { text += ' '; spots.push({ item: i, offset: items[i].str.length }); }
  }
  if (p < 0) return { from: at, to };
  let from = 0, end = text.length;
  for (const m of text.matchAll(END)) {
    // An initial only if a word follows it: "vitamin C. In" cannot be told from "K. Smith", so it reads on.
    if (m[1] === '.' && SHORT.test(text.slice(Math.max(0, m.index - 12), m.index))) continue;
    const next = m.index + m[0].length;
    if (next <= p) from = next; else { end = m.index + m[0].trimEnd().length; break; }
  }
  while (from < p && /\s/.test(text[from])) from++;
  while (end > p + 1 && /\s/.test(text[end - 1])) end--;
  return { from: spots[from], to: { item: spots[end - 1].item, offset: spots[end - 1].offset + 1 } };
}

const NUMBERED = /^\[?\d{1,4}[.\])]?(?:\s|\p{Lu}|$)/u;
/** What stands where a link lands, in points; it aims at the top of its line or above, up to the foot of the one before. A numbered reference with all its lines, else the one line. */
export function entry(items: TextItem[], x: number | undefined, y: number): Span | null {
  const all = lines(items), of = all.filter((l) => l.base > y + l.h * 0.6 && (x === undefined || l.x > x - 12 && l.x < x + 200)), first = of.length ? of.reduce((a, b) => (b.base < a.base - 1 ? b : a)) : null;
  if (!first) return null;
  let last = all.indexOf(first);
  if (NUMBERED.test(first.text)) while (last - all.indexOf(first) < 7 && all[last + 1] && !NUMBERED.test(all[last + 1].text) && all[last + 1].base > all[last].base && goesOn(all[last], all[last + 1])) last++;
  let end = all[last].to;
  while (end > first.from && !items[end].str.trim()) end--;
  return { from: { item: first.from, offset: 0 }, to: { item: end, offset: items[end].str.length } };
}
