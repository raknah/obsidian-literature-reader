/** Sizes on the screen: reading size, the column under the pointer, and the map beside the page (design 4.4). */
import type { TextItem } from './pdf-text.ts';
import type { Box } from './pdf-trim.ts';

/** The size most of the text is set in, in points. */
export function bodySize(pages: TextItem[][]): number {
  const n = new Map<number, number>();
  for (const t of pages.flat()) { const k = Math.round(t.h * 4) / 4; if (k > 0) n.set(k, (n.get(k) ?? 0) + t.str.trim().length); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Width of the cut page on the screen at which its text looks as large as the note's, as far as the pane allows. */
export function pageWidth(o: { pagePt: number; cropW: number; bodyPt: number; xHeight: number; noteXHeightPx: number; panePx: number; size: number }): number {
  const scale = o.noteXHeightPx * o.size / (o.bodyPt * o.xHeight);
  return Math.min(o.panePx, Math.round(o.pagePt * o.cropW * scale * 100) / 100);
}

/** Left and right edge of the column at a point, all in points. */
export function column(items: TextItem[], x: number, y: number): { x0: number; x1: number } | null {
  const lines: { x0: number; x1: number; y: number; h: number }[] = [];
  for (const t of items) {
    if (!t.str.trim()) continue;
    const l = lines.at(-1), b = t.y + t.h;
    if (l && Math.abs(b - l.y) < Math.max(t.h, l.h) * 0.7 && t.x > l.x0 && t.x - l.x1 < Math.max(t.h, l.h) * 1.2) { l.x1 = Math.max(l.x1, t.x + t.w); if (t.h > l.h) { l.h = t.h; l.y = b; } }
    else lines.push({ x0: t.x, x1: t.x + t.w, y: b, h: t.h });
  }
  if (!lines.length) return null;
  const widest = Math.max(...lines.map((l) => l.x1 - l.x0));
  const near = lines.filter((l) => l.x0 - 5 < x && l.x1 + 5 > x && Math.abs(l.y - y) < 110 && l.x1 - l.x0 > widest * 0.2);
  if (!near.length) return null;
  const by = near.map((l) => l.x1 - l.x0).sort((a, b) => a - b), usual = by[Math.floor(by.length * 0.7)];
  const of = near.filter((l) => l.x1 - l.x0 < usual * 1.15);
  return { x0: Math.min(...of.map((l) => l.x0)), x1: Math.max(...of.map((l) => l.x1)) };
}

/** Stretches of the map, one a chapter, as fractions of the whole. A chapter too short to see joins the one before. */
export function segments(outline: { title?: string; depth: number; page: number }[], pages: number): { from: number; to: number }[] {
  const real = outline.filter((o) => !/^\s*(Fig|Extended Data|Table)/i.test(o.title ?? ''));
  const two = real.filter((o) => o.depth < 2), one = two.filter((o) => o.depth === 0);
  const cuts = [0];
  // Books put their chapters inside parts; a list of very many second-level entries is more than a map can show.
  for (const o of (two.length > 60 && one.length > 2 ? one : two).sort((a, b) => a.page - b.page)) {
    const at = (o.page - 1) / pages;
    if (at - cuts.at(-1)! >= 0.012 && 1 - at >= 0.012) cuts.push(at);
  }
  return cuts.map((from, i) => ({ from, to: cuts[i + 1] ?? 1 }));
}

/** Places marks (in order, fractions) on a map of this height: 9 px at least, 2 px between, none past the end. */
export function stack(marks: { at: number; len: number }[], height: number): { top: number; height: number }[] {
  const out: { top: number; height: number }[] = [];
  for (const m of marks) { const p = out.at(-1); out.push({ top: Math.max(m.at * height, p ? p.top + p.height + 2 : 0), height: Math.max(9, m.len * height) }); }
  for (let i = out.length - 1, end = height; i >= 0; i--) { const m = out[i]; if (m.top + m.height > end) m.top = Math.max(0, end - m.height); end = m.top - 2; }
  return out;
}

/** Pages below each other: where each starts, and how tall they are together. */
export function spread(pages: { h: number }[], top: number, gap: number): { tops: number[]; total: number } {
  let y = top;
  const tops = pages.map((p) => { const t = y; y += p.h + gap; return t; });
  return { tops, total: pages.length ? y - gap : top };
}

/** Where the text of a page begins, in points: the left edge of its long lines, whatever stands in the margin. */
export function textLeft(items: TextItem[], body: number): number | null {
  const x = items.filter((t) => Math.abs(t.h - body) < 0.3 && t.w > t.h * 10).map((t) => t.x).sort((a, b) => a - b);
  return x.length > 2 ? x[Math.floor(x.length * 0.2)] : null;
}

/** How far right pages and left pages are moved, so that the text of both begins at one line. All in parts of the page. */
export function facing(odd: { box: Box; left: number | null }, even: { box: Box; left: number | null }): { odd: number; even: number; w: number } {
  const r = (v: number): number => Math.round(v * 1e4) / 1e4, same = { odd: 0, even: 0, w: Math.max(odd.box.w, even.box.w) };
  if (odd.left === null || even.left === null) return same;
  const a = odd.left - odd.box.x, b = even.left - even.box.x;
  if (Math.abs(a - b) > 0.2) return same;
  const at = Math.max(a, b);
  return { odd: r(at - a), even: r(at - b), w: r(Math.max(at - a + odd.box.w, at - b + even.box.w)) };
}
