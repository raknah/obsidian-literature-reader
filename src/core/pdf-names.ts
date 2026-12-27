/** Which names fit what you type. Accents, capitals and hyphens for spaces do not matter. */
const bare = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[-_]+/g, ' ').toLowerCase();

/** `also`: other names it has. `first`: the notes that come before others. */
export interface Name { name: string; also: string[]; first: boolean }

/** 0: it is called that. 1: it begins so. 2: a word in it does. 3: it is somewhere in it. 9: nowhere. */
export function fit(name: string, query: string): number {
  const q = bare(query.trim()), b = bare(name), i = q ? b.indexOf(q) : -1;
  if (i < 0) return 9;
  if (b === q) return 0;
  return i === 0 ? 1 : /[\p{L}\p{N}]/u.test(b[i - 1]) && !b.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q)) ? 3 : 2;
}
/** The places in the list of those that fit, best first: called just that, then `first`, then how well. */
export function rankNames(names: Name[], query: string): number[] {
  if (!query.trim()) return [];
  return names.map((n, i) => ({ n, i, r: Math.min(...[n.name, ...n.also].map((x) => fit(x, query))) })).filter((x) => x.r < 9)
    .sort((a, b) => Number(b.r === 0) - Number(a.r === 0) || Number(b.n.first) - Number(a.n.first) || a.r - b.r || a.n.name.length - b.n.name.length || a.n.name.localeCompare(b.n.name)).map((x) => x.i);
}
