/** One sitting (reading workflow, section 8): what a book's notes still lack, and what you have answered before. */
import { NOT_A_NOTE } from './note-link.ts';
import { sameName, type Kind, type Props } from './note-make.ts';

/** `kind` is set only where something says so: a name in author(s) or in the abbreviations. */
export interface Missing { name: string; kind: string | null }
export interface Gap { path: string; property: string }

/** The names among links that lead nowhere, once each, in the order they come. */
export function unmade(links: { link: string; property?: string }[], abbreviated: Set<string>): Missing[] {
  const found: { name: string; author: boolean }[] = [];
  for (const l of links) {
    const path = l.link.replace(/^!?\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim();
    if (NOT_A_NOTE.test(path)) continue;
    const name = path.replace(/\.md$/i, '').split('/').pop()!.trim();
    if (!name) continue;
    // Obsidian names a link in a list property `author(s).0`.
    const author = l.property?.replace(/\.\d+$/, '').toLowerCase() === 'author(s)', old = found.find((f) => sameName(f.name, name));
    if (old) old.author ||= author; else found.push({ name, author });
  }
  const books = [...abbreviated];
  return found.map(({ name, author }) => ({ name, kind: author ? 'entity' : books.some((b) => sameName(b, name)) ? 'book' : null }));
}

const empty = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.every(empty));

/** The empty properties that count for each note's kind; `left` holds those you left empty, by path. */
export function gaps(notes: { path: string; kind: Kind; props: Props }[], left: Record<string, string[]>): Gap[] {
  return notes.flatMap(({ path, kind, props }) => kind.ask
    .filter((property) => !left[path]?.includes(property) && Object.entries(props).every(([k, v]) => k.toLowerCase() !== property.toLowerCase() || empty(v)))
    .map((property) => ({ path, property })));
}

/** What a link in a property is called: `[[figures/Moore|M]]` is Moore. */
export const called = (s: string): string => { const l = /^\[\[([^\]]+)\]\]$/.exec(s.trim())?.[1]; return (l ? l.split('|')[0].split('#')[0].split('/').pop()! : s).trim(); };
const loose = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** A passage quoted in a book has a note of its own (section 7); it is not among the kinds you make by a key. */
const SOURCE: Kind = { id: 'source', name: 'Source', folder: '', template: '', type: '[[scriptures]]', ask: ['tradition', 'tags'] };
const prop = (p: Props | undefined, name: string): unknown => Object.entries(p ?? {}).find(([k]) => k.toLowerCase() === name)?.[1];
/** By its type; one you added has none, so by its folder. */
export function kindOf(kinds: Kind[], path: string, props: Props | undefined): Kind | null {
  const types = [prop(props, 'type')].flat().filter((t): t is string => typeof t === 'string').map(called);
  return [...kinds, SOURCE].find((k) => k.type && types.some((t) => sameName(t, called(k.type)))) ?? kinds.find((k) => !k.type && k.folder && path.startsWith(`${k.folder}/`)) ?? null;
}

const isTags = (property: string): boolean => property.toLowerCase() === 'tags', isAuthors = (property: string): boolean => property.toLowerCase() === 'author(s)';
/** The values of a property as they stand in one note. */
export function valuesOf(property: string, value: unknown): string[] {
  const all = typeof value === 'string' && isTags(property) ? value.split(/[,\s]+/) : [value].flat();
  return all.filter((v) => typeof v === 'string' || typeof v === 'number').map((v) => String(v).trim().replace(isTags(property) ? /^#/ : /^$/, '')).filter(Boolean);
}
/** Whether it takes several values: `all` is what the notes have there. */
export function isList(property: string, all: unknown[]): boolean {
  const full = all.filter((v) => !empty(v));
  return isTags(property) || isAuthors(property) || full.filter(Array.isArray).length * 2 > full.length;
}
/** What you type, in the form the values there have: a tag without spaces, a link where most are links. */
export function asWritten(property: string, typed: string, used: string[]): string {
  const text = typed.replace(/\s+/g, ' ').trim();
  if (isTags(property)) return text.replace(/^#+/, '').replace(/ /g, '-');
  const links = used.length ? used.filter((v) => v.startsWith('[[')).length * 2 > used.length : isAuthors(property);
  return links && !/^\[\[|:\/\//.test(text) ? `[[${text}]]` : text;
}

/** The values of one property in the vault: those of this book's notes first, then the most used. */
export function usedBefore(all: { path: string; value: string }[], here: Set<string>, query: string): string[] {
  const values = new Map<string, { paths: Set<string>; spelt: Map<string, number>; here: boolean }>();
  for (const { path, value } of all) {
    const spelling = value.trim().normalize('NFC');
    if (!spelling) continue;
    const key = called(spelling).toLowerCase(), v = values.get(key) ?? { paths: new Set<string>(), spelt: new Map<string, number>(), here: false };
    values.set(key, v);
    v.paths.add(path);
    v.spelt.set(spelling, (v.spelt.get(spelling) ?? 0) + 1);
    v.here ||= here.has(path);
  }
  const want = loose(query.trim());
  return [...values.values()].map((v) => ({ text: [...v.spelt].sort((a, b) => b[1] - a[1])[0][0], count: v.paths.size, here: v.here }))
    .filter((v) => loose(called(v.text)).includes(want))
    .sort((a, b) => Number(b.here) - Number(a.here) || b.count - a.count || called(a.text).localeCompare(called(b.text)))
    .map((v) => v.text);
}
