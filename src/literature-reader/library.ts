/**
 * The references: looked up at doi.org, Open Library, Wikipedia's citation service, Crossref and PubMed; kept as the
 * properties of notes (design/references.md). Only the number or the typed words leave the Mac.
 */
import { normalizePath, requestUrl, type App, type TFile } from 'obsidian';
import { keyFor, kindFor } from '../core/pdf-link.ts';
import { fits, identifiers, isbn13 } from '../core/pdf-identify.ts';
import { fileName } from '../core/note-make.ts';
import { videoIn, type Video } from '../core/youtube.ts';
import { arr, bookProperties, booksFirst, citekey, coverLike, coverOf, editionOf, fromCitoid, fromOpenLibrary, fromRegister, isCover, mainTitle, oneBook, properties, realAuthors, rec, recs, sizeOf, spoken, typed, yaml, yearOf, type Csl, type Filed, type Props, type Rec, isTalk, talkProperties } from '../core/reference.ts';
import { beside } from './corrections.ts';
import type { Settings } from './settings.ts';

/** A work as it is shown and chosen. `csl` is null while only a catalogue's hit is known; `work` is its key at Open Library, `picture` the address of its cover. */
export interface Work { key: string; type: string; title: string; authors: string[]; year: string; id?: string; csl: Csl | null; work?: string; picture?: string }

/** A service that does not answer must not keep you waiting. */
const PATIENCE = 12000;
/** More authors than this beside a group: its members are among them. */
const CROWD = 15;
/** From this height on a cover is sharp in your gallery. */
const TALL = 600;

export const join = (...p: string[]): string => p.filter(Boolean).join('/');
/** What may stand in a file name and in a link. */
export const clean = (s: string): string => s.normalize('NFC').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|\s+$/g, '').slice(0, 150).trim();
export const soon = <T>(p: Promise<T>, ms = PATIENCE): Promise<T | null> => { let t = 0; return Promise.race([p, new Promise<null>((r) => { t = window.setTimeout(() => r(null), ms); })]).finally(() => window.clearTimeout(t)); };
export const today = (): string => { const d = new Date(), two = (n: number): string => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const workOf = (csl: Csl, id?: string): Work => ({ key: citekey(csl), type: csl.type, title: csl.title, authors: (csl.author ?? []).map(spoken), year: String(yearOf(csl) ?? ''), id: id ?? csl.DOI ?? csl.ISBN, csl });

export class Library {
  private app: App;
  private prefs: () => Settings;
  /** How long papers wait for the books. */
  wait = 3000;
  constructor(app: App, prefs: () => Settings) { this.app = app; this.prefs = prefs; }

  /** Whether an added PDF is looked up without your asking. */
  get alone(): boolean { return this.prefs().findRefs !== false; }
  /** Folders of literature notes, PDFs, notes of books, and what belongs to books: covers and files. */
  get folder(): string { return bare(this.prefs().folder); }
  get files(): string { return bare(this.prefs().files); }
  get books(): string { return bare(this.prefs().books); }
  get covers(): string { return bare(this.prefs().covers); }
  get recordings(): string { return bare(this.prefs().recordings) || join(over(this.files), 'recordings'); }
  get lectures(): string { return bare(this.prefs().lectures) || over(this.folder) || this.folder; }
  /** Whether a note is in one of the two folders of references, or is that of a recording: lectures lie among other notes. */
  holds(path: string): boolean {
    if ([this.folder, this.books].some((f) => f && path.startsWith(`${f}/`))) return true;
    const f = this.app.vault.getFileByPath(path), p = f && this.app.metadataCache.getFileCache(f)?.frontmatter;
    // A lecture that is only a link yet, too: it has a key once you have added it.
    return !!p && ((path.startsWith(`${this.lectures}/`) && !!p.tape) || (!!p.id && !!videoIn(p)));
  }

  // ---- looking up

  /** A DOI, ISBN or arXiv number; null when nothing is found or the service is down. */
  async lookUp(id: string): Promise<Work | null> {
    const isbn = isbn13(id), arxiv = /^arxiv:\s*(.+)$/i.exec(id)?.[1];
    const csl = await (isbn ? this.isbn(isbn) : this.doi(arxiv ? `10.48550/arXiv.${arxiv}` : id)).catch(() => null);
    return csl && workOf(csl, isbn ?? id);
  }
  /** What YouTube says of a video to anybody: its title and its channel. `gone`: it knows none that can be seen. Throws when it does not answer. */
  async video(v: Video): Promise<{ title: string; channel: string } | 'gone'> {
    const r = await soon(requestUrl({ url: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(v.url)}`, throw: false }));
    if (r && r.status >= 400 && r.status < 500 && r.status !== 429) return 'gone';
    if (r?.status !== 200) throw new Error(`YouTube does not answer${r ? ` (${r.status})` : ''}`);
    const d = rec(r.json), title = typeof d.title === 'string' ? d.title : '';
    return title ? { title, channel: typeof d.author_name === 'string' ? d.author_name : '' } : 'gone';
  }
  private async doi(doi: string): Promise<Csl | null> {
    const d = rec(await get(`https://doi.org/${encodeURI(doi).replace(/[?#]/g, encodeURIComponent)}`, 'application/vnd.citationstyles.csl+json')), authors = recs(d.author);
    if (authors.length > CROWD && authors.some((a) => a.name)) d.author = realAuthors(authors, await this.pubmed(doi).catch(() => []));
    return fromRegister(d);
  }
  /** Names of the authors of a paper, "Noel JP". */
  private async pubmed(doi: string): Promise<string[]> {
    const at = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils', ids = arr(rec(rec(await get(`${at}/esearch.fcgi?db=pubmed&retmode=json&term=${encodeURIComponent(`${doi}[doi]`)}`)).esearchresult).idlist), id = String(ids[0]);
    return ids.length === 1 ? recs(rec(rec(rec(await get(`${at}/esummary.fcgi?db=pubmed&retmode=json&id=${id}`)).result)[id]).authors).map((a) => String(a.name)) : [];
  }
  private async isbn(isbn: string): Promise<Csl | null> {
    // Each knows what the other one lacks: names, place, edition. If both are down, that is not "nothing found".
    const [open, other] = await Promise.allSettled([get(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`), get(`https://en.wikipedia.org/api/rest_v1/data/citation/zotero/${isbn}`)]);
    const d = open.status === 'fulfilled' ? rec(open.value)[`ISBN:${isbn}`] : null;
    return oneBook(fromOpenLibrary(isbn, d), other.status === 'fulfilled' ? fromCitoid(isbn, other.value) : null, String(rec(d).by_statement ?? ''));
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
    return booksFirst(recs(rec(r).docs).map((d): Work => {
      const e = rec(arr(rec(d.editions).docs)[0]), isbn = arr(e.isbn).map((i) => isbn13(String(i))).find((i) => i) ?? undefined;
      return { key: '', type: 'book', title: String(e.title ?? d.title ?? ''), authors: arr(d.author_name).map(String), year: /\d{4}/.exec(String(arr(e.publish_date)[0] ?? ''))?.[0] ?? String(d.first_publish_year ?? ''), id: isbn, csl: null, work: typeof d.key === 'string' ? d.key : undefined, picture: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}.jpg` : undefined };
    }).filter((w) => w.title));
  }
  /** Crossref gives something for any words: only what has them in its title counts. */
  private async paperHits(words: string, q: string): Promise<Work[]> {
    const r = await get(`https://api.crossref.org/works?query.bibliographic=${words}&rows=5&select=DOI,title,subtitle,author,issued,type`);
    return recs(rec(rec(r).message).items).map(fromRegister).filter((c): c is Csl => !!c && !!c.DOI && fits(q, [`${c.title} ${(c.author ?? []).map(spoken).join(' ')} ${yearOf(c) ?? ''}`])).slice(0, 4).map((c) => ({ ...workOf(c), csl: null }));
  }

  /** The chosen work with all that is known of it, or at least what the catalogue's hit said. */
  async full(w: Work): Promise<Work> {
    if (w.csl) return w;
    const id = w.id ?? (w.work ? editionOf(await soon(this.editions(w.work)) ?? [], w.title, w.year) ?? undefined : undefined);
    const got = id ? await soon(this.lookUp(id)) : null;
    // One work, many printings: another one's title is another book.
    if (got) return { ...got, work: w.work, picture: w.picture };
    const n = Number(w.year);
    return { ...w, ...workOf({ type: w.type, title: w.title, author: typed(w.authors.join('\n')), ...(n ? { issued: { 'date-parts': [[n]] } } : {}), ...(id && isbn13(id) ? { ISBN: id } : {}) }, id) };
  }

  private editions(work: string): Promise<Rec[]> { return get(`https://openlibrary.org${work}/editions.json?limit=200`).then((r) => recs(rec(r).entries), () => []); }

  // ---- covers

  /** The cover of a book, as a path in the vault; null without one. `page` gives the cover of its EPUB, or draws the first page of its PDF and says whether that looks like a cover. `ask`: the catalogues may be asked. */
  async cover(w: Work, page?: () => Promise<{ data: ArrayBuffer; cover: boolean; ext?: string }>, ask = true): Promise<string | null> {
    const name = join(this.covers, clean(w.title)), short = join(this.covers, clean(w.title.split(':')[0])), used = this.usedCovers();
    // A picture that is the cover of another note is another book's, however alike the titles are.
    for (const base of [name, short]) for (const end of ['jpg', 'png', 'webp', 'jpeg']) if (!used.has(same(`${base}.${end}`)) && await this.there(`${base}.${end}`) && !this.isEmpty(`${base}.${end}`)) return `${base}.${end}`;
    // A book may have no picture to give: then nothing is kept, not an empty file.
    const got = await page?.().catch(() => null), first = got?.data.byteLength ? got : null;
    let data = first?.cover && (coverLike(first.data) || !isCover(first.data)) ? first.data : null;
    // This printing's own cover, then one with this title on it, then whatever stands for the work; a small one only if there is no other.
    let small: ArrayBuffer | null = null;
    const at = 'https://covers.openlibrary.org/b', own = async (): Promise<string | undefined> => { const n = w.work && coverOf(await soon(this.editions(w.work)) ?? [], w.title); return n ? `${at}/id/${n}.jpg` : undefined; };
    for (const find of data || !ask ? [] : [async () => w.csl?.ISBN && `${at}/isbn/${w.csl.ISBN}.jpg?default=false`, own, async () => w.picture]) {
      const url = await find(), got = url ? await soon(picture(url).catch(() => null)) : null;
      if (!got || !coverLike(got)) continue;
      if ((sizeOf(got)?.h ?? TALL) >= TALL) { data = got; break; }
      if (!small || sizeOf(got)!.h > sizeOf(small)!.h) small = got;
    }
    data ??= small ?? first?.data ?? null;
    const kind = data && (isCover(data) ?? (data === first?.data ? first?.ext ?? 'webp' : null));
    if (!data || !kind) return null;
    await this.folderFor(this.covers);
    const path = used.has(same(`${name}.${kind}`)) || this.isEmpty(`${name}.${kind}`) ? await this.free(name, `.${kind}`) : `${name}.${kind}`;
    // Asked again: two of the same may be on their way.
    if (!await this.there(path)) await this.app.vault.createBinary(path, data);
    return path;
  }
  /** A picture you chose: a new file, which the note names from now on. The one it had stays. */
  async setCover(note: TFile, data: ArrayBuffer): Promise<void> {
    const kind = isCover(data);
    if (!kind) throw new Error('This is not a picture that can be a cover (JPEG, PNG or WebP).');
    const title = String(this.app.metadataCache.getFileCache(note)?.frontmatter?.title ?? note.basename);
    await this.folderFor(this.covers);
    const path = await this.free(join(this.covers, clean(title)), `.${kind}`);
    await this.app.vault.createBinary(path, data);
    await this.app.fileManager.processFrontMatter(note, (p: Record<string, unknown>) => { p.cover = path; });
  }
  /** Whether a note shows a cover: one that is not in the vault, an empty file, a strip or a stamp is none. An address on the web is left alone. */
  async hasCover(note: TFile): Promise<boolean> {
    const c = this.app.metadataCache, says = String(c.getFileCache(note)?.frontmatter?.cover ?? '').replace(/^!?\[\[|\]\]$/g, '').split('|')[0].trim(), f = says && c.getFirstLinkpathDest(says, note.path);
    if (!f) return /^https?:/i.test(says);
    const data = await this.app.vault.readBinary(f).catch(() => null);
    return !data || (data.byteLength > 0 && (!isCover(data) || coverLike(data)));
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

  /** The properties the note of a work gets; `pdf` is a file in the vault, `name` what the note is called. */
  properties(w: Work, key: string, pdf: TFile | null, cover: string | null, name?: string): Props {
    const file: Filed | undefined = pdf ? { as: keyFor(pdf.path), link: this.app.metadataCache.fileToLinktext(pdf, '') } : undefined, o = { file, cover: cover ?? undefined };
    return this.inBooks(w) ? bookProperties(w.csl!, key, today(), { ...o, name }) : isTalk(w.csl!) ? talkProperties(w.csl!, key, today(), { ...o, name }) : properties(w.csl!, key, today(), o);
  }
  /** A book goes to the books, by its title, if there is a folder for them; else it is kept like a paper, by its key. */
  inBooks(w: Work): boolean { return w.csl!.type === 'book' && !!this.books; }
  /** Where the file of a work belongs, without its ending. */
  fileFor(w: Work | null, key: string): string { return join(w && this.inBooks(w) ? this.covers : w && isTalk(w.csl!) ? this.recordings : this.files, key, key); }
  /** Where the note of a work belongs. A title that another note has already gets its subtitle, then its author. */
  noteFor(w: Work, key: string, mine: TFile | null = null): string {
    if (!this.inBooks(w) && !isTalk(w.csl!)) return join(this.folder, `@${key}.md`);
    const c = this.app.metadataCache, taken = new Set(this.app.vault.getMarkdownFiles().filter((f) => f !== mine).flatMap((f) => { const a = c.getFileCache(f)?.frontmatter?.aliases as unknown; return [f.basename, ...(Array.isArray(a) ? a as unknown[] : [a])].map((x) => same(String(x ?? ''))); }));
    const main = clean(mainTitle(w.title)), by = w.csl!.author?.[0], who = clean(by?.family ?? by?.literal ?? ''), names = [main, clean(w.title), ...(who ? [`${main} (${who})`, `${main} (${who} ${w.year})`] : [])];
    if (isTalk(w.csl!)) { const all = names.map((n) => fileName(n, 'hyphens')); return join(this.lectures, `${all.find((n) => n && !taken.has(same(n))) ?? `@${key}`}.md`); }
    return join(this.books, `${names.find((n) => n && !taken.has(same(n))) ?? `@${key}`}.md`);
  }
  /** Makes the note; it never writes over one. */
  async create(w: Work, key: string, pdf: TFile | null, cover: string | null): Promise<TFile> {
    const path = this.noteFor(w, key), name = path.split('/').pop()!.replace(/\.md$/, '');
    await this.folderFor(path.slice(0, Math.max(0, path.lastIndexOf('/'))));
    const heading = pdf ? `# [[${this.app.metadataCache.fileToLinktext(pdf, '')}|${kindFor(pdf.path)}]]\n\n` : '', body = this.prefs().body.trim();
    return this.app.vault.create(path, `---\n${yaml(this.properties(w, key, pdf, cover, name))}---\n\n${heading}${!this.inBooks(w) && !isTalk(w.csl!) && body ? `${body}\n` : ''}`);
  }

  async there(path: string): Promise<boolean> { return this.app.vault.adapter.exists(normalizePath(path)); }
  private isEmpty(path: string): boolean { return this.app.vault.getFileByPath(normalizePath(path))?.stat.size === 0; }
  async folderFor(path: string): Promise<void> { if (path && !await this.there(path)) await this.app.vault.createFolder(path); }
  /** A name nobody has. Corrections may outlive their recording: a new one does not take its name. */
  async free(base: string, end: string): Promise<string> { for (let n = 1; ; n++) { const p = normalizePath(`${base}${n > 1 ? ` ${n}` : ''}${end}`); if (!await this.there(p) && !(end === '.tape' && (await this.there(p.replace(/\.tape$/, '.m4a')) || (await beside(this.app.vault.adapter, p)).length))) return p; } }
}

/** One spelling for a path: the Mac's disk ignores case, and may write an accent as a character of its own. */
const same = (path: string): string => normalizePath(path).normalize('NFC').toLowerCase();
/** The folder a folder is in. */
const over = (p: string): string => p.split('/').slice(0, -1).join('/');
const bare = (p: string): string => String(p ?? '').replace(/^\/+|\/+$/g, '').trim();
async function get(url: string, accept = 'application/json'): Promise<unknown> {
  const r = await requestUrl({ url, headers: { Accept: accept }, throw: false });
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json;
}
async function picture(url: string): Promise<ArrayBuffer | null> { const r = await requestUrl({ url, throw: false }); return r.status === 200 ? r.arrayBuffer : null; }
