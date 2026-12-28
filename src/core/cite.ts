/** References suggested while you write a citation. */
import { fold } from './csl.ts';
import { words } from './article.ts';
import { yearOf, type Csl } from './reference.ts';

export interface Suggested { key: string; title: string; small: string }
const MOST = 8;
const names = (c: Csl): string[] => (c.author?.length ? c.author : c.editor ?? []).map((a) => a.family ?? a.literal ?? '').filter(Boolean);

/** Every word you typed begins a word of an author, the title, the year or the key. Those whose author it is come first, then those whose title begins so, then the newest. */
export function suggested(refs: Csl[], query: string): Suggested[] {
  const parts = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!parts.length) return [];
  const hits = refs.flatMap((c) => {
    const who = names(c), title = fold(c.title), year = String(yearOf(c) ?? ''), text = ` ${fold([...who, title, year, c.id ?? '', words(c.id ?? '')].join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ')}`;
    if (!c.id || !parts.every((p) => text.includes(` ${p}`))) return [];
    const by = who.length > 2 ? `${who[0]} and others` : who.join(' and ');
    return [{ rank: who.some((n) => fold(n).startsWith(parts[0])) ? 0 : title.startsWith(parts[0]) ? 1 : 2, year: Number(year) || 0, s: { key: c.id, title: c.title, small: [by, year].filter(Boolean).join(', ') } }];
  });
  return hits.sort((a, b) => a.rank - b.rank || b.year - a.year).slice(0, MOST).map((h) => h.s);
}
