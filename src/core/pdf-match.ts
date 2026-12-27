/**
 * A quote found again on its page. A link holds a place in the page's text; another version of the PDF, or a newer
 * Obsidian, may count differently. Only letters and digits are compared, so cleaning the quote does not matter.
 */
import { noted } from './pdf-layers.ts';
import { raised, type Span, type TextItem } from './pdf-text.ts';

interface Letters { s: string; at: { item: number; offset: number }[] }

const bare = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]/gu, '');

function letters(items: TextItem[], refs: boolean, out?: Set<number>): Letters {
  const at: Letters['at'] = [];
  let s = '';
  items.forEach((t, item) => {
    if ((!refs && raised(items, item) === 1) || out?.has(item)) return;
    let offset = 0;
    for (const c of t.str) { for (const b of bare(c)) { s += b; at.push({ item, offset }); } offset += c.length; }
  });
  return { s, at };
}

export function locate(quote: string, page: number, r: Span, items: (page: number) => TextItem[] | null): { page: number; range: Span } | null {
  // What you wrote under a quote inside the callout is not part of it.
  const tries = [...new Set([bare(quote), bare(quote.split('\n')[0])])].filter(Boolean), here = items(page);
  if (!tries.length) return null;
  const order = (a: { item: number; offset: number }, b: { item: number; offset: number }): number => a.item - b.item || a.offset - b.offset;
  /** With reference numbers and without; and, where the page has something in its margin, both without that: a quote leaves it out. */
  const all = (it: TextItem[], within?: Span): Letters[] => {
    const out = noted(it, within ?? { from: { item: 0, offset: 0 }, to: { item: it.length - 1, offset: 0 } });
    return [letters(it, true), letters(it, false), ...(out.size ? [letters(it, true, out), letters(it, false, out)] : [])];
  };
  const forms = here ? all(here) : [];
  for (const f of here ? all(here, r) : []) {
    const stands = [...f.at.keys()].filter((i) => order(f.at[i], r.from) >= 0 && order(f.at[i], r.to) < 0).map((i) => f.s[i]).join('');
    // Shortened by you, or one part of a passage over two pages: still the same words.
    if (stands && tries.some((q) => q.startsWith(stands) || q.endsWith(stands) || (Math.min(stands.length, q.length) >= 8 && (q.includes(stands) || stands.includes(q))))) return { page, range: r };
  }
  for (const p of [page, page + 1, page - 1]) {
    const it = p === page ? here : p > 0 ? items(p) : null;
    if (!it) continue;
    for (const q of tries) {
      if (p !== page && q.length < 12) continue;
      for (const f of p === page ? forms : all(it)) {
        let best = -1;
        for (let i = f.s.indexOf(q); i >= 0; i = f.s.indexOf(q, i + 1)) if (best < 0 || Math.abs(f.at[i].item - r.from.item) < Math.abs(f.at[best].item - r.from.item)) best = i;
        if (best < 0) continue;
        const a = f.at[best], b = f.at[best + q.length - 1];
        return { page: p, range: { from: { ...a }, to: { item: b.item, offset: b.offset + 1 } } };
      }
    }
  }
  return null;
}
