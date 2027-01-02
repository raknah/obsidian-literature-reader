/** Concept notes and the note of their chapter: a concept comes from its chapter, the chapter names it under `related`, and only the chapter leads to the literature note. */
import { getLinkpath, Modal, Notice, type App, type TFile } from 'obsidian';
import { kindOf } from '../core/note-complete.ts';
import { leadsTo } from '../core/note-link.ts';
import { DEFAULT_KINDS, fileName, sameName, type Kind } from '../core/note-make.ts';
import { addLinks, moveLink, saysOf, targetOf, targetsIn } from '../core/note-props.ts';
import { chapterLink, chapterNamed, chapterOfLink, chaptersIn, chapterWith, type Chapter } from '../core/pdf-chapters.ts';
import { SOURCE } from '../core/pdf-link.ts';
import type { Library } from './library.ts';
import type { Maker } from './make.ts';
import type { Pairs } from './pair.ts';
import type { NoteWriter } from './write.ts';

export interface ChapterHost { maker: Maker; writer: NoteWriter; pairs: Pairs; library: Library; /** The literature note of what you read or writes now. */ bookHere(): TFile | null }
type Made = { note: TFile; made: boolean };
/** What one chapter lacks: concepts whose source is still the literature note, and those its `related` does not name. */
export interface Lack { chapter: TFile; name: string; source: TFile[]; related: TFile[] }

const called = (l: TFile[]): string => l.map((f) => f.basename).join(', ');
const notesIn = (n: number): string => `${n} ${n === 1 ? 'note' : 'notes'}`;

export class Chapters {
  private app: App;
  private host: ChapterHost;
  /** A note, its place in the index and its chapter are one job: a chapter made meanwhile waits, and sees it. */
  private last: Promise<unknown> = Promise.resolve();
  constructor(app: App, host: ChapterHost) { this.app = app; this.host = host; }

  one<T>(run: () => Promise<T>): Promise<T> {
    const p = this.last.then(run);
    this.last = p.catch(() => {});
    return p;
  }

  // ---- which note comes from which

  /** Asking which PDF a note has looks at the whole vault: only for notes that name one. */
  isBook(f: TFile): boolean {
    if (f.extension !== 'md') return false;
    return this.host.library.holds(f.path) || ((this.names(f) || Object.keys(this.app.metadataCache.resolvedLinks[f.path] ?? {}).some((p) => SOURCE.test(p))) && !!this.host.pairs.pdfOf(f));
  }
  private names(f: TFile): boolean { const p = this.app.metadataCache.getFileCache(f)?.frontmatter; return !!p?.pdf || !!p?.epub || !!p?.tape; }
  private dest(link: string, from: TFile): TFile | null {
    const path = targetOf(link), f = path ? this.app.metadataCache.getFirstLinkpathDest(getLinkpath(path), from.path) : null;
    return f?.extension === 'md' ? f : null;
  }
  /** Whether a link leads to this note; Obsidian may not know a note yet that was made a moment ago. */
  private goes(link: string, from: TFile, to: TFile): boolean { const f = this.dest(link, from); return f ? f === to : leadsTo(link, to.path); }
  /** The notes a property leads to. */
  private leads(note: TFile, key: 'source' | 'related'): TFile[] {
    const p = this.app.metadataCache.getFileCache(note)?.frontmatter, open = p ? null : this.host.writer.view(note), says: unknown[] = p ? [p[key]].flat() : (open?.getMode() === 'source' && saysOf(open.editor.getValue(), key)) || [];
    return says.filter((s): s is string => typeof s === 'string').flatMap((s) => { const f = this.dest(targetsIn(s)[0] ?? s, note); return f ? [f] : []; });
  }
  /** The notes of a literature note's chapters, as far as Obsidian or the open note says. A literature note is never one, nor is an empty file. */
  of(book: TFile): TFile[] {
    const v = this.host.writer.view(book), heads = this.app.metadataCache.getFileCache(book)?.headings ?? [], kept = heads.findIndex((h) => h.level === 1 && /^highlights$/i.test(h.heading.trim()));
    const links = v?.getMode() === 'source' ? chaptersIn(v.editor.getValue()).map((c) => c.note) : heads.slice(0, kept < 0 ? undefined : kept).filter((h) => h.level === 2).map((h) => chapterLink(h.heading));
    return links.flatMap((l) => { const f = l ? this.dest(l, book) : null; return f && f !== book && f.stat.size > 0 && !this.owns(f) ? [f] : []; });
  }
  /** A work of its own, by its place or its properties. */
  private owns(f: TFile): boolean { return this.host.library.holds(f.path) || this.names(f); }
  /** The literature note a chapter's note belongs to: one it names itself first, then any whose heading leads to it. */
  private bookOf(chapter: TFile): TFile | null {
    const { resolvedLinks } = this.app.metadataCache, is = (b: TFile): boolean => b !== chapter && this.of(b).includes(chapter) && this.isBook(b);
    return [...this.leads(chapter, 'source'), ...this.leads(chapter, 'related')].find(is)
      ?? Object.keys(resolvedLinks).filter((p) => resolvedLinks[p][chapter.path]).map((p) => this.app.vault.getFileByPath(p)).find((b): b is TFile => b?.extension === 'md' && is(b)) ?? null;
  }
  /** The literature note a note comes from: itself, or the one its `source`, else its `related`, leads to, straight or by one step through a chapter. */
  literature(note: TFile): TFile | null {
    if (this.isBook(note)) return note;
    for (const key of ['source', 'related'] as const) {
      const to = this.leads(note, key), book = to.find((f) => this.isBook(f));
      if (book) return book;
      for (const f of to) { const b = f === note ? null : this.bookOf(f); if (b) return b; }
    }
    // The note of a chapter that does not say itself where it comes from.
    return this.bookOf(note);
  }

  // ---- which chapter

  private async noteOf(own: TFile, c: Chapter | null): Promise<TFile | null> {
    const link = c?.note, f = link ? this.dest(link, own) ?? this.app.vault.getMarkdownFiles().find((x) => leadsTo(link, x.path)) ?? null : null;
    return f && f !== own && !this.owns(f) && !await this.host.maker.empty(f) ? f : null;
  }
  private async all(own: TFile, text: string): Promise<{ c: Chapter; note: TFile }[]> {
    const out: { c: Chapter; note: TFile }[] = [];
    for (const c of chaptersIn(text)) { const note = await this.noteOf(own, c); if (note) out.push({ c, note }); }
    return out;
  }
  /** The chapter a note belongs to: its own, or the one it comes from. */
  async chapterOf(note: TFile, own: TFile): Promise<{ c: Chapter; note: TFile } | null> {
    const all = await this.all(own, await this.host.writer.text(own)), from = this.leads(note, 'source');
    return all.find((x) => x.note === note) ?? all.find((x) => from.includes(x.note)) ?? null;
  }

  // ---- making

  private kind(): Kind { return [...this.host.maker.kinds(), ...DEFAULT_KINDS].find((k) => k.id === 'concept')!; }
  private link(to: TFile, from?: TFile): string { return this.app.metadataCache.fileToLinktext(to, from?.path ?? '', true); }
  /** A concept note that joins the index. `chapter`: the name of its chapter in the text of the literature note; `list` writes the line. */
  concept(own: TFile, title: string, o: { file?: string; related?: string[] }, chapter: (text: string) => string | null, list: (note: TFile) => Promise<void>): Promise<Made> {
    return this.one(async () => {
      const text = await this.host.writer.text(own), file = o.file?.trim() ? fileName(o.file, 'as typed') : fileName(title, 'hyphens');
      // Where the index has it already, there it stays.
      const at = await this.noteOf(own, chapterWith(text, file) ?? chapterNamed(text, chapter(text))), m = await this.host.maker.make(this.kind(), title, own, { ...o, ...(at ? { source: this.link(at) } : {}) });
      if (m.note !== own) { await list(m.note); await this.join(own, m, at); }
      return m;
    });
  }
  /** The note a link asks for: `make` makes it, from the chapter the link stands in if there is one, and `point` points the link at it. `at`: the place of the link in the note. */
  linked({ link, note, from, at }: { link: string; note: TFile; from: TFile; at?: number }, kind: Kind, make: (source?: string) => Promise<Made>, point: (note: TFile) => Promise<boolean>): Promise<Made & { pointed: boolean }> {
    return this.one(async () => {
      const text = await this.host.writer.text(from), heads = chaptersIn(text).some((c) => c.note && sameName(targetOf(c.note), targetOf(link)));
      const over = kind.id !== 'concept' ? null : note === from ? await this.noteOf(from, chapterOfLink(text, link, at)) : (await this.chapterOf(note, from))?.note ?? null;
      const m = await make(over ? this.link(over) : undefined);
      let pointed = false;
      try { pointed = await point(m.note); } finally { if (kind.id === 'concept') await this.join(from, m, over); }
      // The heading of a chapter leads somewhere only now.
      if (heads) await this.adopt(from, m.note);
      return { ...m, pointed };
    });
  }
  /** The chapter names a new concept; one that was there before, if the index has it under that chapter. */
  private async join(own: TFile, { note, made }: Made, at: TFile | null): Promise<void> {
    const to = made ? at : await this.noteOf(own, chaptersIn(await this.host.writer.text(own)).find((c) => c.under.some((l) => this.goes(l, own, note))) ?? null);
    if (to && to !== note) await this.relate(to, [note]);
  }
  private async relate(chapter: TFile, notes: TFile[]): Promise<boolean> {
    try {
      return await this.host.writer.edit(chapter, (t) => addLinks(t, 'related', notes.map((n) => ({ link: this.link(n, chapter), is: (l) => this.goes(l, chapter, n) }))));
    } catch (e) {
      console.error('Literature Reader', e);
      new Notice(`${called(notes)} ${notes.length === 1 ? 'is' : 'are'} there, but could not be added to related in ${chapter.basename}: ${(e as Error).message}`, 10000);
      return false;
    }
  }

  // ---- what is there already

  /** Only concepts below the heading of a chapter, and only those that come from the literature note alone, or from the chapter already. */
  async lacks(own: TFile, only?: TFile): Promise<Lack[]> {
    const all = await this.all(own, await this.host.writer.text(own)), out: Lack[] = [], done = new Set<TFile>();
    for (const { c, note: chapter } of all) {
      if (only && chapter !== only) continue;
      const said = targetsIn((saysOf(await this.host.writer.text(chapter), 'related') ?? []).join('\n')), lack: Lack = out.find((l) => l.chapter === chapter) ?? { chapter, name: c.name, source: [], related: [] };
      for (const l of c.under) {
        const f = this.dest(l, own);
        if (!f || f === own || done.has(f) || all.some((x) => x.note === f)) continue;
        const text = await this.host.writer.text(f), type = saysOf(text, 'type');
        if (!type || kindOf(this.host.maker.kinds(), f.path, { type })?.id !== 'concept') continue;
        const comes = (from: TFile): boolean => !!moveLink(text, 'source', (x) => this.goes(x, f, from), ''), old = comes(own);
        if (!old && !comes(chapter)) continue;
        done.add(f);
        if (old) lack.source.push(f);
        if (!said.some((x) => this.goes(x, chapter, f))) lack.related.push(f);
      }
      if ((lack.source.length || lack.related.length) && !out.includes(lack)) out.push(lack);
    }
    return out;
  }
  /** The notes that were changed. Each is looked at again as it is written. */
  private async mend(own: TFile, all: Lack[]): Promise<Set<TFile>> {
    const done = new Set<TFile>(), failed: TFile[] = [];
    for (const { chapter, source, related } of all) {
      if (related.length && await this.relate(chapter, related)) done.add(chapter);
      for (const f of source) {
        try { if (await this.host.writer.edit(f, (t) => moveLink(t, 'source', (l) => this.goes(l, f, own), this.link(chapter, f)))) done.add(f); } catch (e) { console.error('Literature Reader', e); failed.push(f); }
      }
    }
    if (failed.length) new Notice(`The source of ${called(failed)} could not be changed.`, 10000);
    return done;
  }
  /** The heading of a chapter leads to a note now: the concepts below it come from there. */
  async adopt(own: TFile, chapter: TFile): Promise<void> {
    const all = await this.lacks(own, chapter), moved = [...await this.mend(own, all)].filter((f) => f !== chapter).length;
    if (moved) new Notice(`${moved} concept ${moved === 1 ? 'note comes' : 'notes come'} from ${chapter.basename} now.`, 6000);
  }

  /** The command. */
  here(checking: boolean): boolean {
    const own = this.host.bookHere();
    if (own && !checking) void this.open(own);
    return !!own;
  }
  async open(own: TFile): Promise<LinkWindow | null> {
    try {
      const all = await this.one(() => this.lacks(own));
      if (!all.length) { new Notice(`Nothing is left to link in ${own.basename}: every concept note under a chapter that has a note leads there.`, 8000); return null; }
      const w = new LinkWindow(this.app, own, all, () => this.one(async () => {
        const n = (await this.mend(own, all)).size;
        new Notice(n ? `${notesIn(n)} changed.` : 'No note was changed.');
      }));
      w.open();
      return w;
    } catch (e) { console.error('Literature Reader', e); new Notice(`The notes could not be read: ${(e as Error).message}`, 10000); return null; }
  }
}

/** What would change, chapter by chapter; nothing is written before you press the button. */
export class LinkWindow extends Modal {
  private own: TFile;
  private all: Lack[];
  private go: () => Promise<void>;
  private busy = false;
  constructor(app: App, own: TFile, all: Lack[], go: () => Promise<void>) { super(app); this.own = own; this.all = all; this.go = go; }

  onOpen(): void {
    const el = this.contentEl, n = new Set(this.all.flatMap((l) => [...(l.related.length ? [l.chapter] : []), ...l.source])).size;
    this.modalEl.addClass('pdfr-window'); this.modalEl.addClass('pdfr-sitting'); this.modalEl.addClass('pdfr-chapters'); this.setTitle('Link concept notes to their chapters'); el.addClass('pdfr-form');
    el.createEl('p', { cls: 'pdfr-there', text: `The note of the chapter becomes their source instead of ${this.own.basename}, and names them under related.` });
    // The first thing that can have the keyboard gets it: that must not be a button, which Enter would press.
    const list = el.createDiv({ cls: 'pdfr-sit-list', attr: { tabindex: '0', 'aria-label': 'Notes that change' } });
    for (const l of this.all) {
      list.createDiv({ cls: 'pdfr-about', text: l.name });
      for (const [says, notes] of [['new source', l.source], ['related', l.related]] as const) {
        if (!notes.length) continue;
        const row = list.createDiv({ cls: 'pdfr-ask' }), right = (row.createSpan({ text: says }), row.createDiv({ cls: 'pdfr-sit-value' }));
        for (const f of notes) right.createSpan({ cls: 'pdfr-sit-had', text: f.basename });
      }
    }
    const foot = el.createDiv({ cls: 'pdfr-foot' });
    foot.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
    foot.createEl('button', { cls: 'mod-cta', text: `Change ${notesIn(n)}` }).addEventListener('click', () => void this.press());
    list.focus({ preventScroll: true });
  }
  private async press(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try { await this.go(); } catch (e) { console.error('Literature Reader', e); new Notice(`The notes could not be changed: ${(e as Error).message}`, 10000); } finally { this.close(); }
  }
  onClose(): void { this.contentEl.empty(); }
}
