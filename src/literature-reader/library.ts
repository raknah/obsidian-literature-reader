/**
 * The references: looked up at doi.org, Open Library, Wikipedia's citation service, Crossref and PubMed; kept as the
 * properties of notes (design/references.md). Only the number or the typed words leave the Mac.
 */
import { normalizePath, requestUrl, type App, type TFile } from 'obsidian';
import { fits, identifiers, isbn13 } from '../core/pdf-identify.ts';
import { bookProperties, booksFirst, citekey, coverOf, editionOf, fromCitoid, fromOpenLibrary, fromRegister, isCover, oneBook, properties, realAuthors, spoken, typed, yaml, yearOf, type Csl, type Props } from '../core/reference.ts';
import type { Settings } from './settings.ts';

type Any = any;

/** A work as it is shown and chosen. `csl` is null while only a catalogue's hit is known; `work` is its key at Open Library, `picture` the address of its cover. */
export interface Work { key: string; type: string; title: string; authors: string[]; year: string; id?: string; csl: Csl | null; work?: string; picture?: string }

/** A service that does not answer must not keep you waiting. */
const PATIENCE = 12000;
/** More authors than this beside a group: its members are among them. */
const CROWD = 15;

export const join = (...p: string[]): string => p.filter(Boolean).join('/');
/** What may stand in a file name and in a link. */
export const clean = (s: string): string => s.replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|\s+$/g, '').slice(0, 150).trim();
export const soon = <T>(p: Promise<T>, ms = PATIENCE): Promise<T | null> => { let t = 0; return Promise.race([p, new Promise<null>((r) => { t = window.setTimeout(() => r(null), ms); })]).finally(() => window.clearTimeout(t)); };
export const today = (): string => { const d = new Date(), two = (n: number): string => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const workOf = (csl: Csl, id?: string): Work => ({ key: citekey(csl), type: csl.type, title: csl.title, authors: (csl.author ?? []).map(spoken), year: String(yearOf(csl) ?? ''), id: id ?? csl.DOI ?? csl.ISBN, csl });

export class Library {
  private app: App;
  private prefs: () => Settings;
  /** How long papers wait for the books. */
  wait = 3000;
  constructor(app: App, prefs: () => Settings) { this.app = app; this.prefs = prefs; }

  /** Folders of literature notes, PDFs, notes of books without a PDF, and covers. */
  /** Whether an added PDF is looked up without your asking. */
  get alone(): boolean { return this.prefs().findRefs !== false; }
  get folder(): string { return bare(this.prefs().folder); }
  get files(): string { return bare(this.prefs().files); }
  get books(): string { return bare(this.prefs().books); }
  get covers(): string { return bare(this.prefs().covers); }
  /** Whether a note is in one of the two folders of references. */
  holds(path: string): boolean { return [this.folder, this.books].some((f) => f && path.startsWith(`${f}/`)); }

  // ---- looking up

  /** A DOI, ISBN or arXiv number; null when nothing is found or the service is down. */
  async lookUp(id: string): Promise<Work | null> {
    const isbn = isbn13(id), arxiv = /^arxiv:\s*(.+)$/i.exec(id)?.[1];
    const csl = await (isbn ? this.isbn(isbn) : this.doi(arxiv ? `10.48550/arXiv.${arxiv}` : id)).catch(() => null);
    return csl && workOf(csl, isbn ?? id);
  }
  private async doi(doi: string): Promise<Csl | null> {
    const d = await get(`https://doi.org/${encodeURI(doi).replace(/[?#]/g, encodeURIComponent)}`, 'application/vnd.citationstyles.csl+json');
    if (d?.author?.length > CROWD && d.author.some((a: Any) => a.name)) d.author = realAuthors(d.author, await this.pubmed(doi).catch(() => []));
    return fromRegister(d);
  }
  /** Names of the authors of a paper, "Noel JP". */
  private async pubmed(doi: string): Promise<string[]> {
    const at = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils', id = (await get(`${at}/esearch.fcgi?db=pubmed&retmode=json&term=${encodeURIComponent(`${doi}[doi]`)}`))?.esearchresult?.idlist;
    return id?.length === 1 ? ((await get(`${at}/esummary.fcgi?db=pubmed&retmode=json&id=${id[0]}`))?.result?.[id[0]]?.authors ?? []).map((a: Any) => String(a.name)) : [];
  }
  private async isbn(isbn: string): Promise<Csl | null> {
    // Each knows what the other one lacks: names, place, edition. If both are down, that is not "nothing found".
    const [open, other] = await Promise.allSettled([get(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`), get(`https://en.wikipedia.org/api/rest_v1/data/citation/zotero/${isbn}`)]);
    const d = open.status === 'fulfilled' ? open.value?.[`ISBN:${isbn}`] : null;
    return oneBook(fromOpenLibrary(isbn, d), other.status === 'fulfilled' ? fromCitoid(isbn, other.value) : null, String(d?.by_statement ?? ''));
  }

  /** Works for some words: books and papers, `show` each time a catalogue has answered. Throws when none can be reached. */
  async search(q: string, show: (works: Work[]) => void): Promise<void> {
    const number = identifiers([q, q])[0] ?? isbn13(q);
    if (number) { const w = await soon(this.lookUp(number)); if (w) { show([w]); return; } }
    const words = encodeURIComponent(number ?? q), all: Work[] = [], tell = (w: Work[]): void => { all.push(...w); if (w.length) show([...all]); };
    // Papers about a book are in the way of the book: they wait for the books, but not long. What comes later stands below, so nothing moves.
    const books = this.bookHits(words).then(tell), papers = this.paperHits(words, q).then(async (w) => { await soon(books.catch(() => {}), this.wait); tell(w); });
    const asked = await Promise.allSettled([books, papers]);
    if (asked.every((a) => a.status === 'rejected')) throw new Error('No catalogue can be reached');
  }
  private async bookHits(words: string): Promise<Work[]> {
    const r = await get(`https://openlibrary.org/search.json?q=${words}&limit=5&fields=key,title,author_name,first_publish_year,cover_i,editions,editions.title,editions.publish_date,editions.isbn`);
    return booksFirst(((r?.docs ?? []) as Any[]).map((d): Work => {
      const e = d.editions?.docs?.[0] ?? {}, isbn = ((e.isbn ?? []) as string[]).map((i) => isbn13(i)).find((i) => i) ?? undefined;
      return { key: '', type: 'book', title: String(e.title ?? d.title ?? ''), authors: d.author_name ?? [], year: /\d{4}/.exec(String(e.publish_date?.[0] ?? ''))?.[0] ?? String(d.first_publish_year ?? ''), id: isbn, csl: null, work: d.key, picture: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : undefined };
    }).filter((w) => w.title));
  }
  /** Crossref gives something for any words: only what has them in its title counts. */
  private async paperHits(words: string, q: string): Promise<Work[]> {
    const r = await get(`https://api.crossref.org/works?query.bibliographic=${words}&rows=5&select=DOI,title,subtitle,author,issued,type`);
    return ((r?.message?.items ?? []) as Any[]).map((d) => fromRegister(d)).filter((c): c is Csl => !!c && !!c.DOI && fits(q, [`${c.title} ${(c.author ?? []).map(spoken).join(' ')} ${yearOf(c) ?? ''}`])).slice(0, 4).map((c) => ({ ...workOf(c), csl: null }));
  }

  /** The chosen work with all that is known of it, or at least what the catalogue's hit said. */
  async full(w: Work): Promise<Work> {
    if (w.csl) return w;
    const id = w.id ?? (w.work ? editionOf((await soon(this.editions(w.work)))?.entries ?? [], w.title, w.year) ?? undefined : undefined);
    const got = id ? await soon(this.lookUp(id)) : null;
    // One work, many printings: another one's title is another book.
    if (got) return { ...got, work: w.work, picture: w.picture };
    const n = Number(w.year);
    return { ...w, ...workOf({ type: w.type, title: w.title, author: typed(w.authors.join('\n')), ...(n ? { issued: { 'date-parts': [[n]] } } : {}), ...(id && isbn13(id) ? { ISBN: id } : {}) }, id) };
  }

  private editions(work: string): Promise<Any> { return get(`https://openlibrary.org${work}/editions.json?limit=200`).catch(() => null); }

  // ---- covers

  /** The cover of a book, as a path in the vault; null without one. `page` draws the first page of its PDF and says whether that looks like a cover. */
  async cover(w: Work, page?: () => Promise<{ data: ArrayBuffer; cover: boolean }>): Promise<string | null> {
    const name = join(this.covers, clean(w.title)), short = join(this.covers, clean(w.title.split(':')[0])), used = this.usedCovers();
    // A picture that is the cover of another note is another book's, however alike the titles are.
    for (const base of [name, short]) for (const end of ['jpg', 'png', 'webp', 'jpeg']) if (!used.has(same(`${base}.${end}`)) && await this.there(`${base}.${end}`)) return `${base}.${end}`;
    const first = await page?.().catch(() => null) ?? null;
    let data = first?.cover ? first.data : null;
    // This printing's own cover, then one with this title on it, then whatever stands for the work.
    const at = 'https://covers.openlibrary.org/b', own = async (): Promise<string | undefined> => { const n = w.work && coverOf((await soon(this.editions(w.work)))?.entries ?? [], w.title); return n ? `${at}/id/${n}-L.jpg` : undefined; };
    for (const find of data ? [] : [async () => w.csl?.ISBN && `${at}/isbn/${w.csl.ISBN}-L.jpg?default=false`, own, async () => w.picture]) {
      const url = await find(), got = url ? await soon(picture(url).catch(() => null)) : null;
      if (got && isCover(got)) { data = got; break; }
    }
    data ??= first?.data ?? null;
    const kind = data && (isCover(data) ?? (data === first?.data ? 'webp' : null));
    if (!data || !kind) return null;
    await this.folderFor(this.covers);
    const path = used.has(same(`${name}.${kind}`)) ? await this.free(name, `.${kind}`) : `${name}.${kind}`;
    // Asked again: two of the same may be on their way.
    if (!await this.there(path)) await this.app.vault.createBinary(path, data);
    return path;
  }
  /** The pictures that notes have as their cover, whether written as a path or as a link. */
  private usedCovers(): Set<string> {
    const out = new Set<string>(), c = this.app.metadataCache;
    for (const f of this.app.vault.getMarkdownFiles()) {
      const says = String(c.getFileCache(f)?.frontmatter?.cover ?? '').replace(/^!?\[\[|\]\]$/g, '').split('|')[0].trim();
      if (says) out.add(same(c.getFirstLinkpathDest(says, f.path)?.path ?? says));
    }
    return out;
  }

  // ---- notes

  /** The properties the note of a work gets; `pdf` is a file in the vault. */
  properties(w: Work, key: string, pdf: TFile | null, cover: string | null): Props {
    return !pdf && this.inBooks(w) ? bookProperties(w.csl!, key, today(), cover ?? undefined) : properties(w.csl!, key, today(), { pdf: pdf ? this.app.metadataCache.fileToLinktext(pdf, '') : undefined, cover: cover ?? undefined });
  }
  private inBooks(w: Work): boolean { return w.csl!.type === 'book' && !!this.books; }
  /** Makes the note; it never writes over one. */
  async create(w: Work, key: string, pdf: TFile | null, cover: string | null): Promise<TFile> {
    const book = !pdf && this.inBooks(w), folder = book ? this.books : this.folder;
    await this.folderFor(folder);
    const path = book ? await this.free(join(folder, clean(w.title) || key), '.md') : join(folder, `@${key}.md`);
    const heading = pdf ? `# [[${this.app.metadataCache.fileToLinktext(pdf, '')}|PDF]]\n\n` : '', body = this.prefs().body.trim();
    return this.app.vault.create(path, `---\n${yaml(this.properties(w, key, pdf, cover))}---\n\n${heading}${!book && body ? `${body}\n` : ''}`);
  }

  async there(path: string): Promise<boolean> { return this.app.vault.adapter.exists(normalizePath(path)); }
  async folderFor(path: string): Promise<void> { if (path && !await this.there(path)) await this.app.vault.createFolder(path); }
  async free(base: string, end: string): Promise<string> { for (let n = 1; ; n++) { const p = normalizePath(`${base}${n > 1 ? ` ${n}` : ''}${end}`); if (!await this.there(p)) return p; } }
}

/** One spelling for a path: the Mac's disk ignores case, and may write an accent as a character of its own. */
const same = (path: string): string => normalizePath(path).normalize('NFC').toLowerCase();
const bare = (p: string): string => String(p ?? '').replace(/^\/+|\/+$/g, '').trim();
async function get(url: string, accept = 'application/json'): Promise<Any> {
  const r = await requestUrl({ url, headers: { Accept: accept }, throw: false });
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json;
}
async function picture(url: string): Promise<ArrayBuffer | null> { const r = await requestUrl({ url, throw: false }); return r.status === 200 ? r.arrayBuffer : null; }
