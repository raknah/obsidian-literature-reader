/** Highlights, read from the notes every time. There is no second list that could fall out of step with them. */
import type { App, EventRef, TFile } from 'obsidian';
import { findCallouts, type Found } from '../core/pdf-callout.ts';
import { keptIn } from '../core/pdf-store.ts';
import { findWords, type Words } from '../core/pdf-words.ts';
import type { PdfLink } from '../core/pdf-link.ts';
import { locate } from '../core/pdf-match.ts';
import type { Span, TextItem } from '../core/pdf-text.ts';
import type { Box } from '../core/pdf-trim.ts';
import { firstIn, scanWords } from '../core/pdf-scan.ts';
import { down, type Source as Doc } from './engine.ts';
import type { NoteWriter } from './write.ts';

/** One arrow of one callout. `y` and `len` are for the map; `lost`: the words are not on the page any more. */
export interface Highlight { id: string; note: TFile; found: Found; link: PdfLink; page: number; range?: Span; box?: Box; y: number; len: number; lost: boolean }

const placeOf = (f: Found): string => JSON.stringify(f.links.map((l) => [l.page, l.range, l.rect]));

export type Wrote = Words & { note: TFile };

export class Marks {
  private app: App;
  private notes: NoteWriter;
  constructor(app: App, notes: NoteWriter) { this.app = app; this.notes = notes; }

  /** Notes that link to the PDF; an open one may do so before Obsidian has noticed. */
  private linking(pdf: TFile): TFile[] {
    const links = this.app.metadataCache.resolvedLinks, out = new Set<TFile>();
    for (const p in links) if (links[p][pdf.path]) { const f = this.app.vault.getFileByPath(p); if (f?.extension === 'md') out.add(f); }
    for (const l of this.app.workspace.getLeavesOfType('markdown')) { const f = (l.view as { file?: TFile }).file; if (f) out.add(f); }
    return [...out].sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  /** Every highlight of a PDF. One that stands in two notes counts once: as it is in the literature note, whatever colour the copy has; between other notes, if the colour is the same. One quoted again above your words in the literature note counts as it is kept there. */
  async found(pdf: TFile, literature: TFile | null): Promise<{ note: TFile; found: Found }[]> {
    const out: { note: TFile; found: Found }[] = [], first = new Map<string, TFile>();
    for (const note of this.linking(pdf).sort((a, b) => Number(b === literature) - Number(a === literature))) {
      const text = await this.notes.text(note), all = findCallouts(text, this.notes.leads(note, pdf)), at0 = note === literature ? keptIn(text) : null;
      const inside = (f: Found): boolean => !!at0 && f.from > at0.head && f.from < at0.end, kept = new Set(all.filter(inside).map(placeOf));
      for (const found of all) {
        const place = placeOf(found), key = `${found.color.toLowerCase()} ${place}`, at = first.get(place) ?? first.get(key);
        if ((at && at !== note) || (kept.has(place) && !inside(found))) continue;
        first.set(note === literature ? place : key, note);
        out.push({ note, found });
      }
    }
    return out;
  }
  /** The same passage where it is quoted in other notes than `but`. */
  async copies(pdf: TFile, f: Found, but: TFile): Promise<{ note: TFile; found: Found }[]> {
    const place = placeOf(f), out: { note: TFile; found: Found }[] = [];
    for (const note of this.linking(pdf)) if (note !== but) out.push(...findCallouts(await this.notes.text(note), this.notes.leads(note, pdf)).filter((x) => placeOf(x) === place).map((found) => ({ note, found })));
    return out;
  }
  /** What you wrote about its passages, in whatever note. The same words in two notes, copied from one to the other, count once. */
  async words(pdf: TFile): Promise<Wrote[]> {
    const out: Wrote[] = [], seen = new Set<string>();
    for (const note of this.linking(pdf)) {
      // The sentence in the note of a word is the book's.
      if (this.app.metadataCache.getFileCache(note)?.frontmatter?.cards === 'vocab') continue;
      const here = findWords(await this.notes.text(note), this.notes.leads(note, pdf)), key = (w: Words): string => JSON.stringify([w.text.trim(), w.links.map((l) => [l.page, l.range, l.rect])]);
      out.push(...here.filter((w) => !seen.has(key(w))).map((w) => ({ ...w, note })));
      for (const w of here) seen.add(key(w));
    }
    return out;
  }

  async of(pdf: TFile, doc: Doc, literature: TFile | null): Promise<Highlight[]> {
    const out: Highlight[] = [], ids = new Map<string, number>();
    for (const { note, found } of await this.found(pdf, literature)) for (const link of found.links) {
      const base = `${note.path} ${JSON.stringify([link.page, link.range, link.rect])}`, n = ids.get(base) ?? 0;
      ids.set(base, n + 1);
      out.push({ id: n ? `${base} ${n}` : base, note, found, link, ...await place(doc, found, link) });
    }
    return out;
  }

  /** Calls when a note may have changed. */
  watch(f: () => void): EventRef[] {
    return [this.app.workspace.on('editor-change', f), this.app.metadataCache.on('changed', f), this.app.vault.on('rename', f), this.app.vault.on('delete', f)];
  }
}

async function place(doc: Doc, found: Found, link: PdfLink): Promise<Pick<Highlight, 'page' | 'range' | 'box' | 'y' | 'len' | 'lost'>> {
  const lost = { page: Math.min(link.page, doc.pages), y: 0, len: 0, lost: true };
  if (link.page > doc.pages) return lost;
  if (link.rect) {
    const box = await doc.box(link.page, link.rect).catch(() => null);
    if (!box) return lost;
    const at = { page: link.page, y: box.y, len: box.h, lost: false }, range = found.picture ? null : await inside(doc, found.quote, link.page, box).catch(() => null);
    return range ? { ...at, range } : { ...at, box };
  }
  if (!link.range) return lost;
  const near = new Map<number, TextItem[]>();
  for (const p of [link.page, link.page + 1, link.page - 1]) if (p > 0 && p <= doc.pages) near.set(p, await doc.items(p).catch(() => []));
  const at = doc.locate ? doc.locate(found.quote, link.page, link.range, found.links.length > 1) : locate(found.quote, link.page, link.range, (p) => near.get(p) ?? null);
  if (!at) return lost;
  const items = near.get(at.page)!, a = items[at.range.from.item], b = items[at.range.to.item] ?? a, h = (await doc.size(at.page)).h;
  return { page: at.page, range: at.range, y: down(doc, a, at.range.from.offset) / h, len: Math.max(a.h, down(doc, b, at.range.to.offset) + b.h - down(doc, a, at.range.from.offset)) / h, lost: false };
}

/** A quote from a scan is kept as a box. Where the scan has been read, its own words are marked in it. */
async function inside(doc: Doc, quote: string, page: number, box: Box): Promise<Span | null> {
  const items = await doc.items(page);
  if (!quote || !doc.scanned(page)) return null;
  const item = firstIn(scanWords(items, await doc.size(page)), box), from = { item, offset: 0 };
  return item < 0 ? null : locate(quote, page, { from, to: from }, (p) => (p === page ? items : null))?.range ?? null;
}
