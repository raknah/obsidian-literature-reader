/** One open EPUB, with the surface a PDF has here: each of its files is a "page", and each paragraph an item of its text. */
import { packagePath, locked, readNav, readNcx, readPackage, resolve, type Entry, type Lists, type Package } from '../core/epub-package.ts';
import { depth, readSection, type Section } from '../core/epub-text.ts';
import { all, first, oneLine, parseXml } from '../core/epub-xml.ts';
import { Zip } from '../core/epub-zip.ts';
import { isEpub, isTape } from '../core/pdf-link.ts';
import type { Printed } from '../core/pdf-pages.ts';
import { Spaces } from '../core/pdf-spaces.ts';
import { Vocabulary, type Spot, type TextItem } from '../core/pdf-text.ts';
import type { Box } from '../core/pdf-trim.ts';
import { Doc, DocError, type Heading, type Source } from './engine.ts';
import { Recording } from './tape-engine.ts';

const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };
const before = (a: Spot, b: Spot): boolean => a.item < b.item || (a.item === b.item && a.offset <= b.offset);
const ROMAN = /^(?=[ivxlc])(?:x[cl]|l?x{0,3})?(?:i[xv]|v?i{0,3})$/i;

/** What is shown as running text: a book, or what is said on a tape. */
export type Deep = Source & { deep: true; about: { language?: string } } & Pick<Book, 'label' | 'text' | 'section' | 'part' | 'at' | 'paged' | 'printedAt'> & {
  asset(from: string, href: string): ReturnType<Book['asset']>; face(): Promise<string | null> };

export class Book implements Source {
  readonly deep = true;
  readonly pages: number;
  readonly labels = null;
  readonly bare = new Set<number>();
  readonly spaces = new Spaces(new Vocabulary());
  outline: Heading[] = [];
  readonly meta: Doc['meta'];
  /** What it says about itself. */
  readonly about: Package;
  private zip: Zip;
  private files: string[];
  private parts: Omit<Section, 'root'>[];
  /** Where printed pages begin, in order. */
  private printed: { page: number; at: Spot; text: string }[] = [];
  /** Letters before each section, and in all. */
  private from: number[] = [];
  private all = 0;

  private constructor(zip: Zip, about: Package, files: string[], parts: Section[]) {
    this.zip = zip; this.about = about; this.files = files; this.pages = files.length;
    this.parts = parts.map(({ root: _, ...p }) => p);
    this.meta = { title: about.title || undefined, author: about.authors.join('; ') || undefined };
    for (const p of parts) { this.from.push(this.all); this.all += p.tall; }
  }

  static async open(data: ArrayBuffer): Promise<Book> {
    try {
      const zip = Zip.open(data), lock = 'META-INF/encryption.xml';
      if (zip.has('META-INF/sinf.xml') || (zip.has(lock) && locked(await zip.text(lock)))) throw new DocError('locked');
      const path = packagePath(await zip.text('META-INF/container.xml'))!, about = readPackage(await zip.text(path), path), files = [...new Set(about.spine)].filter((f) => zip.has(f)), parts: Section[] = [];
      if (!files.length) throw new DocError('damaged');
      for (const f of files) parts.push(readSection(parseXml(await zip.text(f))));
      const book = new Book(zip, about, files, parts), none: Lists = { contents: [], pages: [] };
      const nav = about.nav && zip.has(about.nav) ? readNav(await zip.text(about.nav), about.nav) : none, ncx = about.ncx && zip.has(about.ncx) && !(nav.contents.length && nav.pages.length) ? readNcx(await zip.text(about.ncx), about.ncx) : none;
      book.lists(nav.contents.length ? nav.contents : ncx.contents, nav.pages.length ? nav.pages : ncx.pages);
      return book;
    } catch (e) { if (!(e instanceof DocError)) console.error('Literature Reader', e); throw e instanceof DocError ? e : new DocError('damaged'); }
  }
  private lists(contents: Entry[], pages: Entry[]): void {
    this.outline = contents.flatMap((c): Heading[] => { const to = this.find(c.file, c.id); return to && c.depth < 3 ? [{ title: c.title, depth: c.depth, page: to.page, at: to.at, y: to.at.item || to.at.offset ? Math.min(0.9999, depth(this.parts[to.page - 1], to.at)) : 0 }] : []; });
    // Marks in the text are exact; the list may name only the file.
    const inText = this.parts.flatMap((p, i) => p.pages.map((m) => ({ page: i + 1, ...m })));
    this.printed = inText.length ? inText : pages.flatMap((p) => { const to = this.find(p.file, p.id); return to && (/^\d+$/.test(p.title) || ROMAN.test(p.title)) ? [{ ...to, text: p.title }] : []; });
  }
  private find(file: string, id: string): { page: number; at: Spot } | null {
    const i = this.files.indexOf(file);
    return i < 0 ? null : { page: i + 1, at: this.parts[i].ids.get(id) ?? { item: 0, offset: 0 } };
  }

  text(page: number): TextItem[] { return this.parts[page - 1]?.items ?? []; }
  async items(page: number): Promise<TextItem[]> { return this.text(page); }
  async size(page: number): Promise<{ w: number; h: number }> { return { w: 100, h: this.parts[page - 1].tall }; }
  async sizes(): Promise<{ w: number; h: number }[]> { return this.parts.map((p) => ({ w: 100, h: p.tall })); }
  /** All that is needed to show a section. */
  async section(page: number): Promise<Section & { file: string }> { const file = this.files[page - 1]; return { ...readSection(parseXml(await this.zip.text(file))), file }; }
  /** A picture or a style file that a file of the book names; null if it is not in the book. */
  async asset(from: string, href: string): Promise<{ path: string; data: Uint8Array<ArrayBuffer>; type: string } | null> {
    const path = resolve(from, href)?.file;
    return path && this.zip.has(path) ? { path, data: await this.zip.bytes(path), type: TYPES[path.split('.').pop()!.toLowerCase()] ?? '' } : null;
  }
  /** Many books do not say which picture is their cover: it is the one that is all of the first page. */
  private async front(): Promise<string | null> {
    const file = this.files[0], doc = parseXml(await this.zip.text(file)), body = first(doc, 'body') ?? doc, pictures = [...all(body)].filter((e) => e.tag === 'img' || e.tag === 'image');
    const to = pictures[0]?.attrs.src ?? pictures[0]?.attrs.href;
    return pictures.length === 1 && to && !oneLine(body) ? resolve(file, to)?.file ?? null : null;
  }
  private facing: Promise<string | null> | null = null;
  /** The file of the picture that is its cover. */
  face(): Promise<string | null> { return this.facing ??= this.about.cover && this.zip.has(this.about.cover) ? Promise.resolve(this.about.cover) : this.front().catch(() => null); }
  async cover(): Promise<{ data: ArrayBuffer; ext: string } | null> {
    const c = await this.face(), ext = c?.split('.').pop()!.toLowerCase() ?? '';
    return c && this.zip.has(c) && TYPES[ext] ? { data: (await this.zip.bytes(c)).slice().buffer, ext: ext === 'jpeg' ? 'jpg' : ext } : null;
  }

  async landing(dest: unknown): Promise<{ page: number; x?: number; y?: number } | null> {
    const d = dest as { file: string; id: string } | null, to = d && this.find(d.file, d.id);
    return to ? { page: to.page, y: d.id ? this.parts[to.page - 1].items[to.at.item]?.y ?? 0 : undefined } : null;
  }
  /** Where on the whole a place is, by letters: a preface is short and a chapter long. */
  part(page: number, y: number): number { return (this.from[page - 1] + Math.min(1, Math.max(0, y)) * this.parts[page - 1].tall) / this.all; }
  at(part: number): { page: number; y: number } { const want = part * this.all, i = Math.max(0, this.from.findLastIndex((f) => f <= want)); return { page: i + 1, y: Math.min(0.9999, (want - this.from[i]) / this.parts[i].tall) }; }

  get paged(): boolean { return this.printed.length > 0; }
  printedAt(text: string): { page: number; y: number } | null {
    const p = this.printed.find((m) => m.text.toLowerCase() === text.trim().toLowerCase());
    return p ? { page: p.page, y: depth(this.parts[p.page - 1], p.at) } : null;
  }
  /** The page of the printed book, if the file marks them; else the chapter. Never a number that is printed nowhere. */
  label(page: number, at: Spot = { item: 0, offset: 0 }): Printed {
    const m = this.printed[this.printed.findLastIndex((x) => x.page < page || (x.page === page && before(x.at, at)))];
    if (m) return { text: m.text, sure: true };
    const part = `${Math.round(this.part(page, depth(this.parts[page - 1], at)) * 100)}%`;
    return { text: part, sure: true, as: this.chapter(page, at) ?? `at ${part}` };
  }
  private chapter(page: number, at: Spot): string | null {
    let i = this.outline.findLastIndex((o) => o.page < page || (o.page === page && before(o.at!, at)));
    if (i < 0) return null;
    const own = this.outline[i].title;
    for (let level = Infinity; i >= 0; i--) {
      const o = this.outline[i];
      if (o.depth >= level) continue;
      level = o.depth;
      const roman = /^([IVXLC]+)\.\s+\S/.exec(o.title)?.[1], n = /^(?:chapter|ch\.?)\s+(\d{1,3}|[ivxlc]+)\b/i.exec(o.title)?.[1] ?? /^(\d{1,3})(?:[.:]\s|\s+(?=\p{Lu}))/u.exec(o.title)?.[1] ?? (roman && ROMAN.test(roman) ? roman : undefined);
      if (n) return `ch ${n}`;
      if (!level) break;
    }
    return own.length > 48 ? `${own.slice(0, 46).trimEnd()}…` : own;
  }

  async words(): Promise<string[]> { return this.parts.map((p) => p.items.map((i) => i.str).join('\n')); }
  async edges(): Promise<string[][]> { return []; }
  hyphenated = (): boolean => false;
  divided = (): boolean => false;
  nonsense(): boolean { return false; }
  scanned(): boolean { return false; }
  known(): boolean { return false; }
  attach(): void { /* Its text is there. */ }
  // Marks on pictures are made in PDFs only.
  async rect(): Promise<[number, number, number, number]> { return [0, 0, 0, 0]; }
  async box(): Promise<Box> { return { x: 0, y: 0, w: 1, h: 0.01 }; }
  async picture(): Promise<ArrayBuffer> { throw new Error('no pictures in a book'); }
  close(): void { this.parts = []; }
}

/** A PDF, an EPUB or a recording, by its name. */
export const openSource = (name: string, data: ArrayBuffer): Promise<Source> => (isEpub(name) ? Book.open(data) : isTape(name) ? Recording.open(data) : Doc.open(data));
