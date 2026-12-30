/** Citation styles (CSL): what a style file says of itself, the public list of them, and a search in it. */
export interface Style { id: string; title: string }

const plain = (s: string): string => s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' })[m] ?? '\'').replace(/\s+/g, ' ').trim();
export const titleOf = (xml: string): string | null => { const m = /<title(?:\s[^>]*)?>([^<]+)<\/title>/.exec(xml); return m && plain(m[1]); };
/** A journal's style is often only a name for another one: the id of that. */
export function parentOf(xml: string): string | null {
  const link = (xml.match(/<link\s[^>]*>/g) ?? []).find((l) => /rel="independent-parent"/.test(l));
  return (link && /href="[^"]*\/styles\/([\w.-]+)"/.exec(link)?.[1]) ?? null;
}
/** The list of the collection, as it comes. An id becomes part of an address and of a file name: nothing else may stand in it. */
export const listed = (all: unknown): Style[] => (Array.isArray(all) ? all as unknown[] : []).filter((x): x is { name: string; title: string } => { const s = x as { name?: unknown; title?: unknown } | null; return typeof s?.name === 'string' && /^[a-z\d][\w.-]*$/i.test(s.name) && typeof s.title === 'string' && !!s.title.trim(); }).map((x) => ({ id: x.name, title: x.title.trim() }));

export const fold = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
/** Every word you typed begins a word of the title or of the id. The whole title first, then what begins with it, then the shorter. */
export function matching<T extends Style>(all: T[], query: string): T[] {
  const q = fold(query).trim(), parts = q.split(/\s+/).filter(Boolean);
  if (!parts.length) return all;
  const hits = all.flatMap((s) => {
    const t = fold(s.title), text = ` ${t} ${s.id.replace(/-/g, ' ')}`.replace(/[^\p{L}\p{N}]+/gu, ' '), bare = t.replace(/^the /, '');
    return parts.every((p) => text.includes(` ${p}`)) ? [{ s, rank: t === q || bare === q ? 0 : t.startsWith(q) || bare.startsWith(q) ? 1 : 2, size: t.length }] : [];
  });
  return hits.sort((a, b) => a.rank - b.rank || a.size - b.size).map((h) => h.s);
}
