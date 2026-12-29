/** The number printed on a page, which is often not its place in the file (design 4.7). */
import type { TextItem } from './pdf-text.ts';

export interface Printed { text: string; sure: boolean; /** What a callout says instead of a page: a chapter, in a book that does not mark its pages. */ as?: string }

const ROMAN: [string, number][] = [['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]];
const roman = (n: number): string => { let s = ''; for (const [r, v] of ROMAN) while (n >= v) { s += r; n -= v; } return s; };
const unroman = (s: string): number => { let n = 0, t = s; for (const [r, v] of ROMAN) while (t.startsWith(r)) { n += v; t = t.slice(r.length); } return t || roman(n) !== s ? 0 : n; };

/** Offsets are page minus number; a roman one is kept apart by a letter in front. */
type Key = string;
const NEED = 5, WINDOW = 20;

/**
 * First that holds: the number you set, counted on from there; the file's own labels, if they are more than 1, 2, 3;
 * numbers at the top or bottom of the pages, where five pages near each other agree on one offset.
 */
export function printed(o: { pages: number; labels: string[] | null; edges: string[][]; set: { page: number; value: number }[] }): (page: number) => Printed {
  const set = [...o.set].sort((a, b) => a.page - b.page), labels = o.labels?.some((l, i) => l !== String(i + 1)) ? o.labels : null;
  const read = labels ? [] : runs(o.pages, o.edges);
  return (page) => {
    const mine = set.filter((s) => s.page <= page).at(-1);
    if (mine) return { text: String(mine.value + page - mine.page), sure: true };
    if (labels?.[page - 1]) return { text: labels[page - 1], sure: true };
    const k = read[page];
    if (!k) return { text: String(page), sure: false };
    const n = page - Number(k.slice(1));
    return { text: k[0] === 'r' ? roman(n) : String(n), sure: true };
  };
}

/** The first two and the last two lines of the print, wherever on the sheet it stands. */
export function edgeLines(items: TextItem[]): string[] {
  const lines: { y: number; h: number; of: TextItem[] }[] = [];
  for (const t of items) {
    if (!t.str.trim()) continue;
    const y = t.y + t.h * 0.8, l = lines.find((x) => Math.abs(x.y - y) < Math.max(x.h, t.h) * 0.5);
    if (l) l.of.push(t); else lines.push({ y, h: t.h, of: [t] });
  }
  lines.sort((a, b) => a.y - b.y);
  return [...lines.slice(0, 2), ...lines.slice(2).slice(-2)].map((l) => l.of.sort((a, b) => a.x - b.x).map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim());
}

/** Numbers that can be a page's own: first or last in a line, or in "5 of 24". */
function candidates(line: string): string[] {
  const w = line.split(' '), of = /(\d+) (?:of|\/) \d+$/.exec(line);
  return [...new Set([w[0], w.at(-1)!, ...(of ? [of[1]] : [])])].map((x) => x.replace(/^[|–—-]+|[|–—-]+$/g, ''));
}

function runs(pages: number, edges: string[][]): (Key | null)[] {
  const at: Set<Key>[] = [new Set()];
  for (let p = 1; p <= pages; p++) {
    const keys = new Set<Key>();
    for (const line of edges[p - 1] ?? []) {
      for (const w of candidates(line)) {
        if (/^\d{1,4}$/.test(w) && Number(w) > 0) keys.add(`a${p - Number(w)}`);
        const n = /^[ivxlc]+$/.test(w) ? unroman(w) : 0;
        if (n) keys.add(`r${p - n}`);
      }
    }
    at.push(keys);
  }
  const out: (Key | null)[] = [null];
  for (let p = 1; p <= pages; p++) {
    let best: Key | null = null, most = NEED - 1;
    for (const k of at[p]) {
      let n = 0;
      for (let q = Math.max(1, p - WINDOW); q <= Math.min(pages, p + WINDOW); q++) if (at[q].has(k)) n++;
      if (n > most) { most = n; best = k; }
    }
    out.push(best);
  }
  // One or two pages that count differently from the pages before and after them were misread.
  const known = out.flatMap((k, p) => (k ? [p] : []));
  for (let i = 1; i < known.length; i++) {
    const before = out[known[i - 1]];
    if (out[known[i]] === before) continue;
    const back = [i + 1, i + 2].find((j) => j < known.length && out[known[j]] === before);
    if (back) for (let j = i; j < back; j++) out[known[j]] = before;
  }
  // A page without a number of its own, between two pages that agree.
  for (let p = 1; p <= pages; p++) {
    if (out[p]) continue;
    let a = p, b = p;
    while (a > 0 && !out[a]) a--;
    while (b <= pages && !out[b]) b++;
    if (a > 0 && b <= pages && out[a] === out[b]) for (let q = a + 1; q < b; q++) out[q] = out[a];
    p = b;
  }
  // The first pages of a chapter or an article often carry none.
  for (let p = 2; p <= pages; p++) {
    const k = out[p];
    if (!k || out[p - 1] || p - Number(k.slice(1)) > 5) continue;
    for (let q = p - 1; q > Number(k.slice(1)) && !out[q]; q--) out[q] = k;
  }
  return out;
}

/** The page a number is printed on; if it is printed on none, the one that has it as its place in the file. */
export function pageOf(text: string, pages: number, of: (page: number) => Printed): number | null {
  const want = text.trim().toLowerCase(), all = want ? Array.from({ length: pages }, (_, i) => i + 1).filter((p) => of(p).text.toLowerCase() === want) : [];
  return all.find((p) => of(p).sure) ?? all[0] ?? null;
}

/** What a callout says: the printed page, or plainly the place in the file. */
export function locator(p: Printed, page: number): string {
  return p.as ?? (p.sure ? `p ${p.text}` : `pdf p ${page}`);
}
