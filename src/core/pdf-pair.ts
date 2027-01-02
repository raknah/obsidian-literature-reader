/** Which note belongs to a PDF (design 4.2). */
import { isbn13 } from './pdf-identify.ts';
import { keyFor } from './pdf-link.ts';
import { eolOf, linesOf, propertiesEnd } from './pdf-lines.ts';
import type { Change } from './pdf-callout.ts';

/** What the vault knows of a note: `pdf` and `links` are paths, `kinds` its type and tags, `ids` its DOI and ISBN as written. */
export interface NoteRef { path: string; pdf: string | null; kinds: string[]; links: string[]; ids: string[] }

/** The first rule that gives exactly one note. */
export function noteOf(pdf: string, notes: NoteRef[], folder: string | null): string | null {
  const own = `${folder}/@${pdf.split('/').pop()!.replace(/\.(?:pdf|epub|tape)$/i, '')}.md`;
  for (const rule of [
    (n: NoteRef) => n.pdf === pdf,
    (n: NoteRef) => folder !== null && n.path === own,
    (n: NoteRef) => n.links.includes(pdf) && n.kinds.some((k) => k === 'books' || k === 'literature'),
  ]) { const found = notes.filter(rule); if (found.length === 1) return found[0].path; }
  return null;
}

/** More than one note says that this is its PDF: then nothing is made or guessed, you say which. */
export function claims(pdf: string, notes: NoteRef[]): string[] {
  const all = notes.filter((n) => n.pdf === pdf).map((n) => n.path);
  return all.length > 1 ? all.sort() : [];
}

/** Whether a canvas uses a file, as a card or in a link: Obsidian rewrites that canvas when the file gets another name. */
export function mentions(canvas: string, path: string): boolean {
  const inJson = (s: string): string => JSON.stringify(s).slice(1, -1), name = path.split('/').pop()!, names = [name, name.replace(/\.md$/, '')].map(inJson);
  return canvas.includes(inJson(path)) || canvas.includes(encodeURI(name)) || [...canvas.matchAll(/\[\[([^\]|#]+)/g)].some((m) => names.includes(m[1].split('/').pop()!.trim()));
}

const keys = (id: string): string[] => {
  const doi = /10\.\d{4,9}\/\S+/.exec(id), arxiv = /arxiv[:/.\s]*(?:abs\/)?(\d{4}\.\d{4,5})/i.exec(id);
  if (doi) return [doi[0].toLowerCase().replace(/[.,;]+$/, '')];
  if (arxiv) return [`arxiv:${arxiv[1]}`];
  return id.split(/[,;\s]+(?=\d)|[,;]/).concat(id).map((s) => isbn13(s)).filter((s): s is string => !!s);
};
export function noteWith(ids: string[], notes: NoteRef[]): string | null {
  const want = new Set(ids.flatMap(keys));
  return notes.find((n) => n.ids.some((i) => keys(i).some((k) => want.has(k))))?.path ?? null;
}

/** Puts `pdf: "[[link]]"` into the properties and touches nothing else; null if something else of your stands there. */
export function withPdf(note: string, link: string): Change | null {
  const name = keyFor(link), line = `${name}: ${JSON.stringify(`[[${link}]]`)}`, eol = eolOf(note), lines = linesOf(note), end = propertiesEnd(lines);
  if (end < 0) return { from: 0, to: 0, insert: `---${eol}${line}${eol}---${eol}` };
  for (let i = 1; i < end; i++) {
    const l = lines[i], m = /^(["']?)(pdf|epub|tape)\1:\s*(.*?)\s*$/.exec(l.text);
    if (!m) continue;
    const empty = /^(?:""|''|null|~|\[\s*\])?$/.test(m[3]);
    // An empty line for the other kind says nothing.
    if (m[2] !== name && empty) continue;
    // A list or a text may begin on the next line.
    const next = lines.slice(i + 1, end).find((x) => x.text.trim()), more = !!next && /^(?:\s|- |-$)/.test(next.text);
    return !more && empty ? { from: l.from, to: l.from + l.text.length, insert: line } : null;
  }
  const at = lines[end].from;
  return { from: at, to: at, insert: line + eol };
}

/** Notes that may be the one for these words: all words stand in name, title or authors, at most one in three missing; small words do not count. */
export function notesFor<T extends { path: string; text: string; kinds: string[] }>(words: string, notes: T[]): T[] {
  const flat = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(), want = flat(words).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(?:the|and|for|with|from|der|die|das|und)$/.test(w));
  if (!want.length) return [];
  const own = (n: T): number => (n.kinds.some((k) => k === 'books' || k === 'literature') ? 1 : 0);
  return notes.map((n) => { const t = flat(`${n.path.split('/').pop()} ${n.text}`); return { n, hit: want.filter((w) => t.includes(w)).length }; })
    .filter((x) => x.hit >= want.length * 2 / 3).sort((a, b) => b.hit - a.hit || own(b.n) - own(a.n)).slice(0, 3).map((x) => x.n);
}
