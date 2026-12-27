/** The panel beside the page: how many pictures stand side by side, which of them are in view, and whose section a mark is in. */

/** Pixels across of one picture, and of the panel: what your slider and your hand may make of them. */
export const SIZE = { least: 80, most: 320, usual: 140 }, WIDTH = { least: 160, most: 640, usual: 200 };

/** As many as fit side by side with `gap` between them; one stands there however narrow it is. */
export function columns(width: number, size: number, gap: number): number {
  return Math.max(1, Math.floor((width + gap) / (size + gap)));
}

/** The pages in rows that show between `top` and `top + height`, and in one row more on each side. */
export function inView(top: number, height: number, row: number, cols: number, pages: number): { from: number; to: number } {
  const first = Math.max(0, Math.floor(top / row) - 1), last = Math.max(0, Math.ceil((top + height) / row) - 1) + 1;
  return { from: Math.min(pages, first * cols + 1), to: Math.min(pages, (last + 1) * cols) };
}

/** The entry whose section a page is in: the last one to begin at or before it; -1 before them all. */
export function sectionAt(outline: { page: number }[], page: number): number {
  let at = -1;
  // A list need not be in the order of the pages: an entry further down may point further back.
  outline.forEach((o, i) => { if (o.page <= page && (at < 0 || o.page >= outline[at].page)) at = i; });
  return at;
}

/** For each entry, how many marks (given by their pages) stand from it to the next. */
export function bySection(outline: { page: number }[], marks: number[]): number[] {
  const out = outline.map(() => 0);
  for (const page of marks) { const i = sectionAt(outline, page); if (i >= 0) out[i]++; }
  return out;
}
