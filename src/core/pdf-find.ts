/** Searching the text of a page as you would type it: no accents, no hyphens, no capitals, no reference numbers. */
import { raised, type Span, type TextItem } from './pdf-text.ts';

/** A loose accent becomes a space on the way, which is not one. */
const plain = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/ı/g, 'i').replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ');

export function find(items: TextItem[], query: string): Span[] {
  const q = plain(query.replace(/[¯´˙¨`ˆ˜˘ˇ˚]/g, '')).trim();
  if (!q) return [];
  let s = '';
  const at: { item: number; offset: number }[] = [], out: Span[] = [];
  const space = (item: number, offset: number): void => { if (s && !s.endsWith(' ')) { s += ' '; at.push({ item, offset }); } };
  items.forEach((t, item) => {
    if (t.unseen || raised(items, item) === 1) return;
    let offset = 0;
    for (const c of t.str) {
      if (/\s/.test(c)) space(item, offset); else for (const b of plain(c).trim()) { s += b; at.push({ item, offset }); }
      offset += c.length;
    }
    if (t.hasEOL && !/\p{L}[-‐‑\u00ad]\s*$/u.test(t.str)) space(item, t.str.length);
  });
  for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) {
    const b = at[i + q.length - 1];
    out.push({ from: { ...at[i] }, to: { item: b.item, offset: b.offset + 1 } });
  }
  return out;
}
