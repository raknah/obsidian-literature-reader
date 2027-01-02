/** The top of a literature note, drawn above its properties: what the work is, how far you have read it, and the way back in. Nothing of it is in the note. */
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';
import { getLinkpath, Menu, Notice, Platform, type App, type MarkdownPostProcessorContext, type MarkdownView, type TFile } from 'obsidian';
import { FILE, headingLists, LOOK } from '../core/heading-lists.ts';
import type { Found } from '../core/pdf-callout.ts';
import { colourOf } from '../core/pdf-colors.ts';
import { along, firstNames, isPdfHeading, passages, workOf, type Work } from '../core/pdf-head.ts';
import { formatLink, isTape, SOURCE } from '../core/pdf-link.ts';
import { videoIn, videoShared, type Video } from '../core/youtube.ts';
import type { Adding } from './add.ts';
import type { Library } from './library.ts';
import type { Reading, Saved } from './main.ts';
import type { Marks } from './marks.ts';
import type { Pairs } from './pair.ts';
import { Tidy } from './properties.ts';
import type { Settings } from './settings.ts';
import type { Sitting } from './sitting.ts';

export interface HeadHost { data: Saved; prefs(): Settings; library: Library; pairs: Pairs; marks: Marks; sitting: Pick<Sitting, 'lack' | 'open'>; adding: Pick<Adding, 'pickFor' | 'video'>; remember(): void }
/** Obsidian's block of properties; it is not documented. */
interface Properties { containerEl: HTMLElement; collapsed: boolean; setCollapse(on: boolean, animate?: boolean): void }
type NoteView = MarkdownView & { metadataEditor?: Properties; onMarkdownFold?(): void };
interface Drawn { box: HTMLElement; el: HTMLElement; says: string; note: TFile; names: boolean; abstract: boolean }

/** Pixels beside a mark that still count as on it. */
const NEAR = 6;

export class Heads {
  private app: App;
  private host: HeadHost;
  private drawn = new Map<NoteView, Drawn>();
  private turn = 0;
  private tidy = new Tidy();
  constructor(app: App, host: HeadHost) { this.app = app; this.host = host; }

  private views(): NoteView[] { return this.app.workspace.getLeavesOfType('markdown').map((l) => l.view as NoteView).filter((v) => v.editor && v.file); }

  /** Every open note as it should be now. */
  async update(): Promise<void> {
    const turn = ++this.turn, views = this.views();
    for (const v of this.drawn.keys()) if (!views.includes(v)) this.away(v);
    for (const v of views) {
      const note = v.file!, work = this.host.prefs().head ? this.work(note) : null, box = v.metadataEditor?.containerEl;
      if (!work && box?.parentElement) { const video = this.host.prefs().head ? this.shared(v, note) : null; if (video) { this.offer(v, note, video, box); continue; } }
      if (!work || !box?.parentElement) { this.away(v); continue; }
      const pdf = this.pdfOf(note), marks = pdf ? (await this.host.marks.found(pdf, note)).map((m) => m.found) : [];
      if (turn !== this.turn) return;
      if (v.file === note) { this.draw(v, note, work, pdf, marks, box); again(v.contentEl); }
    }
  }
  clear(): void { this.turn++; for (const v of [...this.drawn.keys()]) this.away(v); }
  private away(v: NoteView): void { const d = this.drawn.get(v); if (d) { d.el.remove(); this.tidy.clear(d.box); } this.drawn.delete(v); v.contentEl.removeClass('pdfr-note'); v.contentEl.removeClass('pdfr-named'); v.contentEl.removeClass('pdfr-covered'); }

  /** Notes in the folders of references, and any note that has a PDF of its own. */
  private work(note: TFile): Work | null {
    const p = this.app.metadataCache.getFileCache(note)?.frontmatter, w = p ? workOf(p) : null;
    return w && (this.host.library.holds(note.path) || this.pdfOf(note)) ? w : null;
  }
  /** A video you have shared into the vault, or a note of yours that is about one and is not in the library yet. */
  private shared(v: NoteView, note: TFile): Video | null {
    const p = this.app.metadataCache.getFileCache(note)?.frontmatter ?? {};
    return p.id ? null : videoIn(p) ?? videoShared(p, v.editor.getValue().slice(0, 4000));
  }
  /** One line above such a note; nothing is written before you say so. */
  private offer(v: NoteView, note: TFile, video: Video, box: HTMLElement): void {
    const old = this.drawn.get(v), says = `video ${video.id}`;
    if (old?.note === note && old.box === box && old.says === says && old.el.nextElementSibling === box) return;
    this.away(v);
    const el = box.ownerDocument.win.createDiv({ cls: 'pdfr-head is-offer' }), row = el.createDiv({ cls: 'pdfr-go' });
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    row.createEl('button', { cls: 'pdfr-read', text: 'Make this a lecture note' }).addEventListener('click', () => { this.host.adding.video(video, note); });
    this.watch(row, video);
    box.parentElement!.insertBefore(el, box);
    this.drawn.set(v, { box, el, says, note, names: false, abstract: false });
    (v.editor as unknown as { cm?: EditorView }).cm?.requestMeasure?.();
  }
  private watch(row: HTMLElement, v: Video): void { row.createEl('button', { text: 'Open on YouTube' }).addEventListener('click', () => { window.open(v.url); }); }
  /** Asking which note belongs to a PDF looks at the whole vault: only for notes that name one. */
  private pdfOf(note: TFile): TFile | null {
    return Object.keys(this.app.metadataCache.resolvedLinks[note.path] ?? {}).some((p) => SOURCE.test(p)) ? this.host.pairs.pdfOf(note) : null;
  }
  private reading(pdf: TFile): Reading | null { return Object.values(this.host.data.files ?? {}).find((r) => r.file === pdf.path) ?? null; }

  private draw(v: NoteView, note: TFile, work: Work, pdf: TFile | null, marks: Found[], box: HTMLElement): void {
    const at = pdf ? this.reading(pdf) : null, colors = this.host.prefs().colors, old = this.drawn.get(v), kept = old?.note === note ? old : null;
    const now = { names: kept?.names ?? false, abstract: kept?.abstract ?? false }, authors = work.authors.map((a) => ({ ...a, there: !!a.link && !!this.app.metadataCache.getFirstLinkpathDest(getLinkpath(a.link), note.path) }));
    const ticks = marks.map((m) => ({ link: formatLink({ ...m.links[0], path: '' }), page: m.links[0].page, hex: colourOf(colors, m.color)?.hex ?? 'var(--text-faint)' }));
    const lack = this.host.sitting.lack(note), video = pdf ? null : videoIn(this.app.metadataCache.getFileCache(note)?.frontmatter ?? {}), says = JSON.stringify([video?.id, lack, work, note.basename, authors, now, pdf?.path, at && [at.page, at.y, at.pages, at.label], ticks]);
    // A note named as its work has its title above already, and there it can be edited.
    const named = note.basename === work.title;
    v.contentEl.addClass('pdfr-note'); v.contentEl.toggleClass('pdfr-named', named);
    if (old && old.box !== box) { this.tidy.clear(old.box); old.box = box; }
    this.tidy.draw(box, note.path);
    if (kept?.says === says) { if (kept.el.nextElementSibling !== box) box.parentElement!.insertBefore(kept.el, box); return; }
    const el = box.ownerDocument.win.createDiv({ cls: 'pdfr-head' });
    // A click here is not a click into the text.
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    const change = (c: Partial<typeof now>): void => { Object.assign(this.drawn.get(v)!, c); void this.update(); };

    const top = el.createDiv({ cls: 'pdfr-top' }), words = top.createDiv();
    if (!named) words.createDiv({ cls: 'pdfr-title', text: work.title });
    if (authors.length) {
      const by = words.createDiv({ cls: 'pdfr-by' }), { shown, more } = now.names ? { shown: authors, more: 0 } : firstNames(authors);
      shown.forEach((a, i) => {
        if (i) by.createSpan({ text: !more && i === shown.length - 1 ? ' and ' : ', ' });
        const there = authors[i].there;
        if (!there) { by.createSpan({ text: a.name }); return; }
        by.createEl('button', { cls: 'pdfr-name', text: a.name }).addEventListener('click', (e) => void this.app.workspace.openLinkText(a.link!, note.path, e.metaKey || e.ctrlKey));
      });
      if (more) by.createSpan({ text: ' ' });
      if (more) by.createEl('button', { cls: 'pdfr-more', text: `and ${more} more` }).addEventListener('click', () => change({ names: true }));
    }
    if (work.where) words.createDiv({ cls: 'pdfr-in', text: work.where });
    const cover = work.cover ? this.app.metadataCache.getFirstLinkpathDest(work.cover, note.path) : null;
    v.contentEl.toggleClass('pdfr-covered', !!cover);
    if (cover) top.createEl('img', { attr: { src: this.app.vault.getResourcePath(cover), alt: '' } }).addEventListener('contextmenu', (e) => this.coverMenu(e, note));

    const quiet = (row: HTMLElement): void => {
      if (!work.abstract) return;
      row.createEl('button', { cls: 'pdfr-quiet', text: 'Abstract', attr: { 'aria-expanded': String(now.abstract) } }).addEventListener('click', () => change({ abstract: !this.drawn.get(v)!.abstract }));
      if (now.abstract) el.createDiv({ cls: 'pdfr-abstract', text: work.abstract });
    };
    if (pdf) {
      const go = (place?: string): void => { void this.host.pairs.read(pdf, v.leaf, place); }, pages = at?.pages;
      const tape = isTape(pdf.path);
      const line = el.createDiv({ cls: 'pdfr-line' }), where = pages ? along(ticks.map((t) => t.page), pages) : [];
      where.forEach((x, i) => { const e = line.createDiv({ cls: 'pdfr-tk' }); e.style.left = `${x * 100}%`; e.style.background = ticks[i].hex; });
      if (pages) {
        const here = Math.min(1, Math.max(0, (at.page - 1 + Math.min(1, Math.max(0, at.y))) / pages)) * 100;
        // The stroke has a width: at the end of the line it ends there.
        line.createDiv({ cls: 'pdfr-at' }).style.left = here > 90 ? `min(${here}%, 100% - 24px)` : `${here}%`;
        line.addClass('is-known');
        line.addEventListener('click', (e) => {
          const r = line.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, off = (i: number): number => Math.abs(where[i] - x) * r.width;
          const i = where.map((_, n) => n).sort((a, b) => off(a) - off(b))[0];
          go(i !== undefined && off(i) <= NEAR ? ticks[i].link : `#page=${Math.min(pages, Math.max(1, Math.floor(x * pages) + 1))}`);
        });
      }
      const row = el.createDiv({ cls: 'pdfr-go' }), begun = !!at && (at.page > 1 || at.y > 0.02 || (tape && at.label !== '0:00' && !!at.label));
      row.createEl('button', { cls: 'pdfr-read', text: begun ? `${tape ? 'Listen' : 'Read'} on from ${at.label ?? `pdf p ${at.page}`}` : tape ? 'Listen' : 'Start reading' }).addEventListener('click', () => go(Platform.isMobile && at && !tape ? `#page=${at.page}` : undefined));
      row.createSpan({ text: passages(marks.length) });
      quiet(row);
    } else {
      const row = el.createDiv({ cls: 'pdfr-go' });
      row.createEl('button', { cls: 'pdfr-read', text: video ? 'Add its recording' : 'Add PDF or EPUB' }).addEventListener('click', () => { this.host.adding.pickFor(note); });
      if (video) this.watch(row, video);
      quiet(row);
    }
    if (lack) el.createEl('button', { cls: 'pdfr-quiet pdfr-lack', text: lack }).addEventListener('click', () => { this.host.sitting.open(note); });
    old?.el.remove();
    box.parentElement!.insertBefore(el, box);
    this.drawn.set(v, { box, el, says, note, ...now });
    this.fold(v, note);
    // What stands above the text has another height now.
    (v.editor as unknown as { cm?: EditorView }).cm?.requestMeasure?.();
  }

  private coverMenu(e: MouseEvent, note: TFile): void {
    e.preventDefault();
    new Menu().addItem((i) => i.setTitle('Paste picture as cover').setIcon('clipboard-paste').onClick(() => void this.paste(note))).showAtMouseEvent(e);
  }
  /** The picture you have copied, from a web page or anywhere, becomes the cover. */
  private async paste(note: TFile): Promise<void> {
    try {
      for (const item of await activeWindow.navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) { await this.host.library.setCover(note, await (await item.getType(type)).arrayBuffer()); return; }
      }
      new Notice('There is no picture on the clipboard. Copy one first.');
    } catch (e) { console.error('Literature Reader', e); new Notice(`The cover could not be pasted: ${(e as Error).message}`, 10000); }
  }

  /** The properties say the same again, at length. They are folded once, as a click on their heading does; after that it is yours. */
  private fold(v: NoteView, note: TFile): void {
    const done = this.host.data.folded ??= [];
    if (done.includes(note.path)) return;
    done.push(note.path);
    this.host.remember();
    const shut = (): void => {
      const p = v.metadataEditor;
      if (p && !p.collapsed && v.file === note && this.drawn.has(v)) { p.setCollapse(true, false); v.onMarkdownFold?.(); }
    };
    shut();
    // Just after a note has opened Obsidian puts back what it remembers of its folds, which is nothing yet.
    window.setTimeout(shut, 300);
  }
}

/** Marks the heading that is only the link to the PDF, which the style makes small where the head says the title already, and the lists of linked headings. */
export const quietHeading = (): unknown => ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = headings(view); }
  update(u: ViewUpdate): void { if (u.docChanged) this.decorations = headings(u.view); }
}, { decorations: (p) => p.decorations });
function headings(view: EditorView): DecorationSet {
  const { doc } = view.state;
  return Decoration.set([...headingLists(doc.iterLines())].map(([n, cls]) => Decoration.line({ class: cls.join(' ') }).range(doc.line(n + 1).from)));
}

type Section = Pick<MarkdownPostProcessorContext, 'getSectionInfo'>;
/** The headings of reading view and who knows where they stand: a line written below one changes what it is, and Obsidian does not draw it again. */
const sections = new WeakMap<HTMLElement, Section>();
let last: { text: string; lists: Map<number, string[]> } | null = null;
/** The same in reading view. */
export function quietRendered(el: HTMLElement, ctx: Section): void {
  const h = el.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6'), info = h && ctx.getSectionInfo(el);
  if (h && !info) h.toggleClass(FILE, h.tagName === 'H1' && isPdfHeading(`# ${h.getAttribute('data-heading') ?? ''}`)); // not drawn from a note's own lines
  if (!info) return;
  sections.set(el, ctx);
  if (last?.text !== info.text) last = { text: info.text, lists: headingLists(info.text.split('\n'), true) };
  const now = last.lists.get(info.lineStart) ?? [];
  for (const c of [...Object.values(LOOK), FILE]) h.toggleClass(c, now.includes(c));
}
/** All of them that are on the page now. */
function again(root: HTMLElement): void {
  for (const h of Array.from(root.querySelectorAll<HTMLElement>('.markdown-preview-view :is(h1, h2, h3, h4, h5, h6)'))) { const el = h.parentElement, ctx = el && sections.get(el); if (ctx) quietRendered(el, ctx); }
}
