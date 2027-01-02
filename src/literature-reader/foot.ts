/** The foot of a tag, idea or concept note, drawn above Obsidian's backlinks: the highlights tagged with it, from any note, and what you wrote about those of a PDF (reading workflow, section 5). Nothing of it is in the note. */
import { getLinkpath, type App, type MarkdownView, type TFile, type WorkspaceLeaf } from 'obsidian';
import { findPassages, type Found } from '../core/pdf-callout.ts';
import { ruleOf } from '../core/pdf-colors.ts';
import { formatLink, samePlace, SOURCE } from '../core/pdf-link.ts';
import { plainEnd } from '../core/pdf-move.ts';
import { order } from '../core/pdf-store.ts';
import { aliasesOf } from './make.ts';
import type { Marks, Wrote } from './marks.ts';
import type { Pairs } from './pair.ts';
import { plainly } from './pen.ts';
import type { Settings } from './settings.ts';
import type { NoteWriter } from './write.ts';

export interface FootHost { prefs(): Settings; pairs: Pairs; marks: Marks; writer: NoteWriter; openAt(note: TFile, from: number, to: number): Promise<void> }
interface Passage { key: string; found: Found; note: TFile; words: Wrote[] }
/** The passages of a PDF, or those of a note that lead to none: their `links` are empty, and `source` is that note. */
interface Group { source: TFile; title: string; passages: Passage[] }
interface Drawn { el: HTMLElement; says: string; note: TFile; /** Passages you see whole. */ open: Set<string>; sizes?: ResizeObserver }

/** Words of a quote without the marks you put into it. */
const text = (s: string): string => plainly(s).replace(/(\*\*|==)(?=\S)(.+?)\1/g, '$2').replace(/(^|[^\p{L}\p{N}*])\*(?=\S)([^*\n]*?[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1$2');

/** The words of a passage as they are shown: its paragraphs, without the tags at their end; or its picture. */
export function quoteInto(app: App, body: HTMLElement, found: Found, note: TFile): void {
  const picture = found.picture ? app.metadataCache.getFirstLinkpathDest(getLinkpath(found.picture), note.path) : null;
  if (picture) body.createEl('img', { attr: { src: app.vault.getResourcePath(picture), alt: '' } });
  else if (found.picture) body.createDiv({ text: 'A picture that is not there any more' });
  // A box from a PDF is only a picture; elsewhere you may have put one between the words.
  const quote = plainEnd(!found.picture ? found.quote : found.links.length ? '' : found.quote.replace(/!\[\[[^\][]*\]\]/g, ''));
  if (quote.trim()) quote.split(/\n{2,}/).filter((q) => q.trim()).forEach((q, i) => { body.createDiv({ cls: found.quoted?.includes(i) ? 'is-quoted' : '', text: text(q) }); });
  else if (!found.picture) body.createDiv({ cls: 'pdfr-none', text: '(no text)' });
}

export class Foot {
  private app: App;
  private host: FootHost;
  private drawn = new Map<MarkdownView, Drawn>();
  private turn = 0;
  constructor(app: App, host: FootHost) { this.app = app; this.host = host; }

  /** Every open note as it should be now. */
  async update(): Promise<void> {
    const turn = ++this.turn, views = this.app.workspace.getLeavesOfType('markdown').map((l) => l.view as MarkdownView).filter((v) => v.editor && v.file), books = new Map<TFile, Group[]>();
    for (const v of this.drawn.keys()) if (!views.includes(v)) this.away(v);
    for (const v of views) {
      // Obsidian's block of backlinks is in every note tab, also while they are switched off; it is not documented.
      const note = v.file!, box = this.host.prefs().passages ? v.contentEl.querySelector<HTMLElement>('.embedded-backlinks') : null;
      if (!box?.parentElement) { this.away(v); continue; }
      if (!books.has(note)) books.set(note, await this.books(note));
      if (turn !== this.turn) return;
      if (v.file !== note) continue;
      if (books.get(note)!.length) this.draw(v, note, books.get(note)!, box); else this.away(v);
    }
  }
  clear(): void { this.turn++; for (const v of [...this.drawn.keys()]) this.away(v); }
  shows(note: TFile): boolean { return [...this.drawn.values()].some((d) => d.note === note); }
  private away(v: MarkdownView): void { const d = this.drawn.get(v); d?.sizes?.disconnect(); d?.el.remove(); this.drawn.delete(v); v.contentEl.removeClass('pdfr-footed'); }

  /** Notes that link to this one, or name it by an alias, which Obsidian counts as a link that leads nowhere. */
  private linking(note: TFile, also: string[]): TFile[] {
    const { resolvedLinks, unresolvedLinks } = this.app.metadataCache, out = new Set<string>();
    for (const p in resolvedLinks) if (resolvedLinks[p][note.path]) out.add(p);
    if (also.length) for (const p in unresolvedLinks) if (also.some((a) => unresolvedLinks[p][a])) out.add(p);
    return [...out].sort().map((p) => this.app.vault.getFileByPath(p)).filter((f): f is TFile => f?.extension === 'md');
  }
  private title(note: TFile | null | undefined, or: string): string {
    const p = note && this.app.metadataCache.getFileCache(note)?.frontmatter;
    return [p?.['title-short'], p?.title].find((t): t is string => typeof t === 'string' && !!t.trim()) ?? or;
  }
  private async books(note: TFile): Promise<Group[]> {
    const cache = this.app.metadataCache, also = aliasesOf(this.app, note).map((a) => a.normalize('NFC')), by = new Map<TFile, { found: Found; note: TFile }[]>(), notes: Group[] = [], out: Group[] = [];
    for (const from of this.linking(note, also)) {
      const dest = (link: string): TFile | null => cache.getFirstLinkpathDest(getLinkpath(link), from.path), says = await this.host.writer.text(from);
      if (!/\[!hl/i.test(says)) continue;
      const here: Passage[] = [], equal = new Map<string, number>();
      for (const found of findPassages(says)) {
        if (!found.concepts.some((c) => { const f = dest(c); return f ? f === note : also.includes(getLinkpath(c).normalize('NFC')); })) continue;
        const links = found.links.filter((l) => SOURCE.test(dest(l.path)?.name ?? ''));
        if (links.length) { const pdf = dest(links[0].path)!; by.set(pdf, [...(by.get(pdf) ?? []), { found: { ...found, links }, note: from }]); continue; }
        // Without a PDF, also because it is gone. The key has no place in the note: what you opened stays open while you write above it.
        const same = JSON.stringify([from.path, found.quote]), n = equal.get(same) ?? 0;
        equal.set(same, n + 1);
        here.push({ key: JSON.stringify([from.path, found.quote, n]), found: { ...found, links }, note: from, words: [] });
      }
      if (here.length) notes.push({ source: from, title: this.title(from, from.basename), passages: here });
    }
    const refs = by.size ? this.host.pairs.refs() : null;
    for (const [pdf, all] of by) {
      const own = this.host.pairs.noteOf(pdf, refs!), title = this.title(own, pdf.basename);
      const words = await this.host.marks.words(pdf), seen = new Set<string>(), passages: Passage[] = [];
      // One that stands in two notes counts once: as it is in the literature note, whatever colour the copy has; between other notes, if the colour is the same.
      for (const { found, note: at } of all.sort((a, b) => Number(b.note === own) - Number(a.note === own))) {
        const place = JSON.stringify(found.links.map((l) => [l.page, l.range, l.rect])), key = JSON.stringify([pdf.path, found.color.toLowerCase(), place]);
        if (seen.has(key) || seen.has(place)) continue;
        seen.add(key); if (at === own) seen.add(place);
        passages.push({ key, found, note: at, words: words.filter((w) => w.links.some((l) => found.links.some((x) => samePlace(l, x)))) });
      }
      out.push({ source: pdf, title, passages: passages.sort((a, b) => order(a.found.links[0], b.found.links[0])) });
    }
    // A book before what only its note has, which goes by the same title.
    return [...out, ...notes].sort((a, b) => a.title.localeCompare(b.title));
  }

  private draw(v: MarkdownView, note: TFile, books: Group[], box: HTMLElement): void {
    const colors = this.host.prefs().colors, old = this.drawn.get(v), kept = old?.note === note ? old : null, hex = (f: Found): string => ruleOf(colors, f);
    const says = JSON.stringify(books.map((b) => [b.source.path, b.title, b.passages.map((p) => [p.key, p.note.path, p.found.links.length ? 0 : [p.found.from, p.found.to], hex(p.found), p.found.label, p.found.quote, p.found.quoted, p.found.picture, p.words.map((w) => [w.note.path, w.from, w.to, w.text])])]));
    if (kept?.says === says) { if (kept.el.nextElementSibling !== box) box.parentElement!.insertBefore(kept.el, box); this.fit(kept); return; }
    const el = box.ownerDocument.win.createDiv(), now: Drawn = { el, says, note, open: kept?.open ?? new Set() };
    el.addClass('pdfr-passages');
    // A click here is not a click into the text.
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    const top = el.createDiv({ cls: 'pdfr-passages-top' });
    top.createSpan({ text: 'Passages' }); top.createSpan({ cls: 'pdfr-count', text: String(books.reduce((n, b) => n + b.passages.length, 0)) });
    for (const b of books) {
      el.createDiv({ cls: 'pdfr-book', text: b.title });
      for (const p of b.passages) this.passage(el, v.leaf, b.source, p, hex(p.found), now);
    }
    if (old) { old.sizes?.disconnect(); old.el.remove(); }
    box.parentElement!.insertBefore(el, box);
    this.drawn.set(v, now);
    v.contentEl.addClass('pdfr-footed');
    this.fit(now);
    // Whether a passage is cut off depends on the width, and is not known in a tab you do not see.
    if (typeof ResizeObserver !== 'undefined') { now.sizes = new ResizeObserver(() => this.fit(now)); now.sizes.observe(el); }
  }
  private passage(into: HTMLElement, leaf: WorkspaceLeaf, source: TFile, { key, found, note, words }: Passage, hex: string, now: Drawn): void {
    const row = into.createDiv({ cls: `pdfr-passage${now.open.has(key) ? ' is-open' : ''}` });
    row.style.borderColor = hex; row.dataset.key = key;
    row.createSpan({ cls: 'pdfr-where', text: found.label.replace(/^p /, '') });
    const side = row.createDiv({ cls: 'pdfr-side' }), link = found.links[0], says = side.createEl('button', { cls: 'pdfr-says', attr: { 'aria-label': link ? `Open ${source.extension === 'epub' ? 'the book' : source.extension === 'tape' ? 'the recording' : 'the PDF'} at ${found.label}` : `Open ${note.basename} at the passage` } }), body = says.createDiv({ cls: 'pdfr-quote' });
    says.addEventListener('click', () => void (link ? this.host.pairs.read(source, leaf, formatLink({ ...link, path: '' })) : this.host.openAt(note, found.from, found.to)));
    quoteInto(this.app, body, found, note);
    for (const w of words) {
      const b = side.createEl('button', { cls: 'pdfr-his' });
      b.createSpan({ text: text(w.text) }); b.createEl('small', { text: w.note.basename });
      b.addEventListener('click', () => void this.host.openAt(w.note, w.from, w.to));
    }
  }
  /** *more* where a passage is cut off. */
  private fit(d: Drawn): void {
    for (const row of Array.from(d.el.querySelectorAll<HTMLElement>('.pdfr-passage'))) {
      const body = row.querySelector<HTMLElement>('.pdfr-quote')!, says = row.querySelector<HTMLElement>('.pdfr-says')!, key = row.dataset.key!, there = row.querySelector('.pdfr-more');
      if (d.open.has(key) || !body.clientHeight) { if (d.open.has(key) && !there) this.more(d, row, says, key); continue; }
      const cut = body.scrollHeight > body.clientHeight + 1;
      if (cut && !there) this.more(d, row, says, key); else if (!cut) there?.remove();
    }
  }
  private more(d: Drawn, row: HTMLElement, says: HTMLElement, key: string): void {
    const b = row.ownerDocument.win.createEl('button'), name = (): void => { b.setText(d.open.has(key) ? 'less' : 'more'); };
    b.addClass('pdfr-more'); name();
    b.addEventListener('click', () => { if (!d.open.delete(key)) d.open.add(key); row.toggleClass('is-open', d.open.has(key)); name(); });
    says.parentElement!.insertBefore(b, says.nextElementSibling);
  }
}
