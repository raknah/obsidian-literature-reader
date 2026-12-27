/** A reference: from what a catalogue answers, to the properties of its note, and back for the bibliography. */
import { isbn13 } from './pdf-identify.ts';

export interface Name { family?: string; given?: string; literal?: string }
export interface Dated { 'date-parts': number[][] }
/** The parts of a CSL record that are kept. */
export interface Csl {
  id?: string; type: string; title: string; author?: Name[]; translator?: Name[]; editor?: Name[]; issued?: Dated;
  'title-short'?: string; page?: string; URL?: string; DOI?: string; 'container-title'?: string; volume?: string | number; issue?: string | number; number?: string | number;
  publisher?: string; 'publisher-place'?: string; edition?: string; language?: string; abstract?: string; ISBN?: string;
}
export type Props = Record<string, unknown>;
type Any = any;

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
/** One line of plain text; the first of a list; empty for what is no text. */
function text(v: unknown): string {
  const s = Array.isArray(v) ? v[0] : v;
  if (typeof s !== 'string' && typeof s !== 'number') return '';
  const flat = String(s).replace(/<\/(?:jats:)?(?:p|title|sec)>/g, ' ').replace(/<\/?[a-z][^<>]*>/gi, '').replace(/&(?:#(\d+)|(\w+));/g, (all: string, n?: string, w?: string) => (n ? String.fromCodePoint(Number(n)) : ENTITY[w!] ?? all));
  return flat.replace(/\s+/g, ' ').trim();
}
const fold = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/đ/gi, 'd').replace(/ß/g, 'ss').replace(/æ/gi, 'ae').toLowerCase();
const letters = (s: string): string => fold(s).replace(/[^\p{L}\p{N}]+/gu, '');
/** Without what is empty. */
const some = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length))) as T;
const count = (v: unknown): string | number | undefined => { const s = text(v); return s ? (/^\d{1,9}$/.test(s) ? Number(s) : s) : undefined; };
const dated = (parts: unknown): Dated | undefined => { const p = (Array.isArray(parts) ? parts : []).map(Number).filter((n) => n > 0); return p.length ? { 'date-parts': [p] } : undefined; };
const year = (s: string): number => Number(/\d{4}/.exec(s)?.[0] ?? 0);
export const yearOf = (c: { issued?: Dated }): number | null => Number(c.issued?.['date-parts']?.[0]?.[0]) || null;

// ---- names

const PARTICLE = /^(?:van|von|der|den|de|del|della|di|da|du|la|le|ten|ter|af|bin|ibn|al|el)$/;
function named(line: string): Name | null {
  const s = line.replace(/\s+/g, ' ').trim(), whole = /^\{(.+)\}$/.exec(s);
  if (whole) return { literal: whole[1].trim() };
  if (s.includes(',')) { const [family, ...given] = s.split(','); return some({ given: given.join(',').trim(), family: family.trim() }); }
  const w = s.split(' ').filter(Boolean);
  if (!w.length) return null;
  const at = w.findIndex((x, i) => i > 0 && i < w.length - 1 && PARTICLE.test(x)), cut = at < 0 ? w.length - 1 : at;
  return some({ given: w.slice(0, cut).join(' '), family: w.slice(cut).join(' ') });
}
/** Names one to a line: `Given Family`, `Family, Given`, and `{A group}`. */
export const typed = (lines: string): Name[] => lines.split('\n').map(named).filter((n): n is Name => !!n);
export const spoken = (n: Name): string => n.literal ?? [n.given, n.family].filter(Boolean).join(' ');
/** The same names, as they are typed into the form. */
export const lines = (names: Name[] = []): string => names.map((n) => (n.literal ? `{${n.literal}}` : n.given && /\s/.test(n.family ?? '') && !PARTICLE.test(n.family!.split(' ')[0]) ? `${n.family}, ${n.given}` : !n.given && /\s/.test(n.family ?? '') ? `${n.family},` : spoken(n))).join('\n');
export const authorsOf = (all: Any[]): Name[] => (all ?? []).map((a) => some<Name>(a.name || a.literal ? { literal: text(a.name ?? a.literal) } : { given: text(a.given) || undefined, family: text(a.family) || undefined })).filter((a) => a.family || a.literal || a.given);

/** In a paper of a consortium the register lists its members as authors. `pubmed` ("Noel JP") says who they are; whatever does not match leaves the list as it is. */
export function realAuthors(all: Any[], pubmed: string[]): Any[] {
  const found = pubmed.map((p) => {
    const group = all.find((a) => a.name && letters(String(a.name)).includes(letters(p)));
    if (group) return group;
    const m = /^(.+?)(?:\s+(\p{Lu}+))?$/u.exec(p.trim());
    return all.filter((a) => a.family && letters(a.family) === letters(m?.[1] ?? '') && (!m?.[2] || fold(a.given ?? '')[0] === fold(m[2])[0])).at(-1);
  });
  return found.length && found.every((f) => f) ? found : all;
}

// ---- what the catalogues answer

const TYPES: Record<string, string> = {
  'journal-article': 'article-journal', 'proceedings-article': 'paper-conference', 'book-chapter': 'chapter', 'book-section': 'chapter', 'posted-content': 'article', dissertation: 'thesis', monograph: 'book', 'edited-book': 'book', 'reference-book': 'book',
  journalArticle: 'article-journal', bookSection: 'chapter', conferencePaper: 'paper-conference', preprint: 'article', webpage: 'webpage', blogPost: 'webpage',
};
const typeOf = (t: unknown): string => TYPES[text(t)] ?? (text(t) || 'document');

/** What doi.org answers (Crossref and DataCite), or one hit of a Crossref search; null when it is no reference. */
export function fromRegister(d: Any): Csl | null {
  const main = text(d?.title), sub = text(d?.subtitle);
  if (!main) return null;
  const doi = text(d.DOI).replace(/^10\.48550\/arxiv\./i, '10.48550/arXiv.'), inIssue = d['journal-issue'] ?? {};
  const when = inIssue['published-print'] ?? inIssue['published-online'] ?? d['published-print'] ?? d.issued;
  return {
    ...some({
      type: typeOf(d.type), title: sub && !fold(main).includes(fold(sub)) ? `${main}: ${sub}` : main, issued: dated(when?.['date-parts']?.[0]), page: text(d.page).replace(/[–—]/g, '-'),
      URL: text(d.resource?.primary?.URL) || (/\/\/(?:dx\.)?doi\.org/.test(text(d.URL)) || !text(d.URL) ? doi && `https://doi.org/${doi}` : text(d.URL)), DOI: doi, 'container-title': text(d['container-title']), volume: count(d.volume), issue: count(d.issue),
      publisher: (d.type === 'posted-content' && text(d.institution?.[0]?.name)) || text(d.publisher), language: text(d.language), abstract: text(d.abstract).replace(/^(?:abstract|summary)[\s:.]+(?=[\p{Lu}\d])/iu, ''), ISBN: isbn13(text(d.ISBN)) ?? '',
    }), author: authorsOf(d.author),
  } as Csl;
}

export function fromOpenLibrary(isbn: string, d: Any): Csl | null {
  const title = text(d?.title), sub = text(d?.subtitle);
  if (!title) return null;
  return {
    ...some({ type: 'book', title: sub ? `${title}: ${sub}` : title, issued: dated([year(text(d.publish_date))]), publisher: text(d.publishers?.[0]?.name ?? d.publishers?.[0]), 'publisher-place': text(d.publish_places?.[0]?.name ?? d.publish_places?.[0]), edition: text(d.edition_name), ISBN: isbn }),
    author: typed((d.authors ?? []).map((a: Any) => text(a.name)).join('\n')),
  } as Csl;
}

/** Wikipedia's citation service, in Zotero's form. It must be about this ISBN. */
export function fromCitoid(isbn: string, d: Any): Csl | null {
  const x = Array.isArray(d) ? d[0] : null, title = text(x?.title);
  if (!title || !text(x.ISBN).split(/[\s,;]+/).some((i) => isbn13(i) === isbn13(isbn))) return null;
  const who = (role: string): Name[] => authorsOf((x.creators ?? []).filter((c: Any) => c.creatorType === role).map((c: Any) => ({ given: c.firstName, family: c.lastName, name: c.name })));
  return {
    ...some({ type: typeOf(x.itemType), title, issued: dated(/^(\d{4})(?:-(\d\d))?/.exec(text(x.date))?.slice(1) ?? [year(text(x.date))]), 'container-title': text(x.bookTitle), publisher: text(x.publisher), 'publisher-place': text(x.place), edition: text(x.edition), language: text(x.language), ISBN: isbn, translator: who('translator'), editor: who('editor') }),
    author: who('author'),
  } as Csl;
}

/** One book out of what two catalogues say; the first is the better one. `by`: who made it, as printed ("A and B ; translated by C"). */
export function oneBook(a: Csl | null, b: Csl | null, by: string): Csl | null {
  if (!a || !b) return a ?? b;
  const printed = letters(by.split(/;|\b(?:translated|edited|introduction|foreword|illustrated)\b/i)[0]), has = (l: Name[], n: Name): boolean => l.some((x) => letters(x.family ?? x.literal ?? '') === letters(n.family ?? n.literal ?? ''));
  const mine = a.author ?? [], more = (b.author ?? []).filter((n) => !has(mine, n) && (!mine.length || (!!printed && printed.includes(letters(n.family ?? n.literal ?? '')))));
  return { ...b, ...some(a), author: [...mine, ...more] };
}
/** Booklets about a book stand below the book. */
export const booksFirst = <T extends { title: string }>(all: T[]): T[] => { const about = (w: T): boolean => /^(?:(?:extended )?summary\b|workbook\b|study guide|analysis of|companion to|conversations on)/i.test(w.title); return [...all.filter((w) => !about(w)), ...all.filter(about)]; };

/** The ISBN of one edition of a work: the same title, best of the year the catalogue names, best in English, else the newest. */
export function editionOf(editions: Any[], title: string, when: string): string | null {
  const worth = (e: Any): number => (year(when) && year(text(e.publish_date)) === year(when) ? 1e5 : 0) + ((e.languages ?? []).some((l: Any) => /\/eng$/.test(l.key)) ? 5e4 : 0) + year(text(e.publish_date));
  const isbn = (e: Any): string | null => [...(e.isbn_13 ?? []), ...(e.isbn_10 ?? [])].map((i) => isbn13(String(i))).find((i) => i) ?? null;
  return editions.filter((e) => isbn(e) && letters(text(e.title)).startsWith(letters(title.split(':')[0]))).sort((a, b) => worth(b) - worth(a)).map(isbn)[0] ?? null;
}

/** The number of a cover at Open Library with this title on it: a work's own picture may be that of a translation. */
export function coverOf(editions: Any[], title: string): number | null {
  const worth = (e: Any): number => ((e.languages ?? []).some((l: Any) => /\/eng$/.test(l.key)) ? 5e4 : 0) + year(text(e.publish_date)), of = (e: Any): number | undefined => (e.covers ?? []).find((c: unknown) => Number(c) > 0);
  return editions.filter((e) => of(e) && letters(text(e.title)).startsWith(letters(title.split(':')[0]))).sort((a, b) => worth(b) - worth(a)).map(of)[0] ?? null;
}

/** The same book, whatever printing: the main title and one author. A subtitle counts only where both have one. */
export function sameBook(a: Csl, b: Csl): boolean {
  const parts = (c: Csl): string[] => c.title.split(/:\s/).map(letters), [m, ...s] = parts(a), [n, ...t] = parts(b), names = (c: Csl): string[] => (c.author ?? []).map((x) => letters(x.family ?? x.literal ?? x.given ?? '')).filter(Boolean);
  return isBook(a) && isBook(b) && !!m && m === n && (!s.length || !t.length || s.join('') === t.join('')) && names(a).some((x) => names(b).includes(x));
}

/** The kind of picture, by its first bytes; a service without a cover may send a page or a single pixel instead. */
export function isCover(data: ArrayBuffer): 'jpg' | 'png' | 'webp' | null {
  const b = new Uint8Array(data);
  if (b.length < 1000) return null;
  return b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 ? 'webp' : null;
}

// ---- the note

const SMALL = new Set('a an the and or but on in at to for with of from by as into like near over past since upon about above across after against along among around before behind below beneath beside between beyond concerning considering despite down during except following inside minus onto opposite out outside per plus regarding round save through toward towards under underneath unlike until up versus via within without'.split(' '));
/** Family name, year and the first word of the title that says something, as BibLib made them. */
export function citekey(c: Csl): string {
  const words = c.title.split(/[\s:–—/]+/).map(letters).filter(Boolean), first = c.author?.[0];
  return `${letters(first?.family ?? first?.literal ?? first?.given ?? '') || 'anon'}${yearOf(c) ?? ''}${words.find((w) => !SMALL.has(w)) ?? words[0] ?? ''}`;
}

/** Under this a cover, or the note of a book, is filed. */
const shortTitle = (t: string): string | undefined => { const s = t.split(/:\s/)[0].trim(); return s !== t ? s : undefined; };

export function citation(c: Csl): string {
  const who = (c.author ?? []).map((a) => a.family ?? a.literal ?? a.given ?? ''), by = who.length > 2 ? `${who[0]} et al.` : who.join(' and '), when = yearOf(c);
  const end = (s: string): string => (/[.?!]$/.test(s) ? s : `${s}.`), place = c['container-title'] ?? c.publisher;
  return [by && when ? `${by} (${when}).` : by ? end(by) : when ? `(${when}).` : '', end(c.title), place ? end(place) : '', c.DOI ? `https://doi.org/${c.DOI}` : ''].filter(Boolean).join(' ');
}

/** A name as a link to its note. */
export const link = (n: Name): string => `[[${spoken(n).replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim()}]]`;
const isBook = (c: Csl): boolean => c.type === 'book';

/** The properties of a literature note, in the order of your. Known and empty ones you fill in yourself are there; what is not known is left out. */
export function properties(c: Csl, key: string, today: string, o: { pdf?: string; cover?: string }): Props {
  const book = isBook(c), when = yearOf(c), known = some<Props>({
    id: key, type: book ? ['[[books]]'] : c.type, title: c.title, issued: c.issued, 'title-short': shortTitle(c.title), page: c.page, URL: c.URL, DOI: c.DOI, 'container-title': c['container-title'], volume: c.volume, number: c.issue ?? c.number,
    publisher: c['container-title'] && !book ? undefined : c.publisher, 'publisher-place': c['publisher-place'], edition: c.edition, language: c.language, abstract: c.abstract, tags: ['literature'], author: c.author?.map((a) => some({ literal: a.literal, family: a.family, given: a.given })), translator: c.translator, editor: c.editor, ISBN: c.ISBN,
  });
  return {
    ...known, ...(book ? { published: when } : {}), year: when, 'author(s)': c.author?.length ? c.author.map(link) : null, created: today, citation: citation(c), ...(book ? { related: null } : {}), links: null, 'reading-status': null, rating: null,
    ...(o.cover ? { cover: o.cover } : {}), ...(o.pdf ? { pdf: `[[${o.pdf}]]` } : {}),
  };
}

/** A book without a PDF: your book template, with what makes it citable. */
export function bookProperties(c: Csl, key: string, today: string, cover?: string): Props {
  return {
    title: c.title, 'author(s)': c.author?.length ? c.author.map(link) : null, published: yearOf(c), type: ['[[books]]'], publisher: c.publisher ?? null, id: key, ...(c.ISBN ? { ISBN: c.ISBN } : {}),
    tags: ['literature'], related: null, links: null, rating: null, 'reading-status': null, created: today, cover: cover ?? null,
  };
}

function scalar(v: unknown): string {
  if (typeof v !== 'string') return String(v);
  const plain = (/^\p{L}/u.test(v) && !/: |\s#|[\n"\\]|[:\s]$/.test(v) && !/^(?:true|false|null|yes|no|on|off|y|n)$/i.test(v)) || /^\d{4}-\d\d-\d\d$/.test(v);
  return plain ? v : JSON.stringify(v);
}
/** Properties as text, between the two lines of dashes. */
export function yaml(p: Props): string {
  const block = (v: unknown, pad: string): string => {
    if (v === null || v === undefined) return '\n';
    if (typeof v !== 'object') return ` ${scalar(v)}\n`;
    const list = Array.isArray(v);
    if (!Object.keys(v).length) return list ? ' []\n' : ' {}\n';
    return `\n${list ? items(v, `${pad}  `) : keys(v as Props, `${pad}  `)}`;
  };
  const keys = (o: Props, pad: string): string => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${pad}${k}:${block(v, pad)}`).join('');
  const items = (l: unknown[], pad: string): string => l.map((v) => (v && typeof v === 'object' ? `${pad}- ${(Array.isArray(v) ? items(v, `${pad}  `) : keys(v as Props, `${pad}  `)).slice(pad.length + 2)}` : `${pad}- ${scalar(v)}\n`)).join('');
  return keys(p, '');
}

// ---- back out of a note

const KEPT = ['title-short', 'page', 'URL', 'DOI', 'container-title', 'volume', 'publisher', 'publisher-place', 'edition', 'language', 'abstract', 'translator', 'editor', 'ISBN'] as const;
/** What the properties say of the work, or null: a note without a title or a key cannot be cited. */
export function cslOf(p: Props): Csl | null {
  const id = text(p.id), title = text(p.title);
  if (!id || !title) return null;
  const kind = text(p.type).replace(/^\[\[|\]\]$/g, ''), type = kind === 'books' ? 'book' : typeOf(kind);
  const linked = (Array.isArray(p['author(s)']) ? p['author(s)'] : [p['author(s)']]).map((a) => text(a).replace(/^\[\[|\]\]$/g, '')).filter(Boolean).map((a) => a.split('|').at(-1)!.split('/').at(-1)!);
  const author = Array.isArray(p.author) && p.author.some((a) => a && typeof a === 'object') ? authorsOf(p.author) : typed(linked.join('\n'));
  const parts = (p.issued as Dated | undefined)?.['date-parts']?.[0], when = parts ? dated(parts) : dated([year(text(p.issued) || text(p.published) || text(p.year))]);
  const rest = Object.fromEntries(KEPT.map((k) => [k, p[k]]));
  return { ...some({ id, type, title, issued: when, ...rest, ...(type.startsWith('article') ? { issue: p.issue ?? p.number } : { number: p.number }), author }) } as Csl;
}

/** The same for the notes of books from before, which have no key: they get the one they would have now. */
export function keyed(p: Props): Csl | null {
  const c = cslOf(p) ?? cslOf({ ...p, id: 'x' });
  return !c || text(p.id) ? c : isBook(c) ? { ...c, id: citekey(c) } : null;
}

/** The properties to write when you have changed a reference from `was` to `now`; null takes one out. Your key, links and rating stay. */
export function change(p: Props, was: Csl, now: Csl): Props {
  const out: Props = {}, same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  for (const k of ['title', 'container-title', 'volume', 'page', 'publisher', 'publisher-place', 'edition', 'language', 'DOI', 'ISBN', 'URL', 'abstract'] as const) if (!same(was[k], now[k])) out[k] = now[k] ?? null;
  if (!same(was.issue, now.issue)) out['issue' in p ? 'issue' : 'number'] = now.issue ?? null;
  if (was.type !== now.type) out.type = isBook(now) ? ['[[books]]'] : now.type;
  if (!same(was.issued, now.issued)) {
    out.issued = now.issued ?? null;
    // `year` may be the year the work first appeared: then it is not the year of this printing, and stays.
    for (const k of ['year', 'published']) if (k in p && (!text(p[k]) || Number(text(p[k])) === yearOf(was))) out[k] = yearOf(now);
  }
  if (!same(was.author, now.author)) {
    const old = (Array.isArray(p['author(s)']) ? p['author(s)'] : []) as unknown[], mine = (n: Name): unknown => old.find((l) => letters(text(l).replace(/^\[\[|\]\]$/g, '').split('|').at(-1)!) === letters(spoken(n)));
    if ('author' in p || !('author(s)' in p)) out.author = now.author ?? null;
    out['author(s)'] = now.author?.map((n) => mine(n) ?? link(n)) ?? null;
  }
  if (out.title && !same(text(p['title-short']) || undefined, shortTitle(now.title))) out['title-short'] = shortTitle(now.title) ?? null;
  if (Object.keys(out).length && text(p.citation).includes(was.title)) out.citation = citation(now);
  return out;
}
