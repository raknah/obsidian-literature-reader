/** The reader: pages below each other, cut and sized for reading. It draws only what you are near. */
import { FileView, Menu, Notice, Platform, Scope, type TFile, type WorkspaceLeaf } from 'obsidian';
import { letterHeight } from '../core/pdf-ink.ts';
import { bodySize, column, facing, pageWidth, spread, textLeft } from '../core/pdf-layout.ts';
import { pageOf, printed, type Printed } from '../core/pdf-pages.ts';
import { entry } from '../core/pdf-select.ts';
import { shape } from '../core/pdf-shape.ts';
import { beside, cited, readReference } from '../core/pdf-source.ts';
import { type Span, type Spot, type TextItem } from '../core/pdf-text.ts';
import type { ScanLine } from '../core/pdf-scan.ts';
import { cropFor, crops, type Box, type Crops, type Ink } from '../core/pdf-trim.ts';
import { parseLink } from '../core/pdf-link.ts';
import { Doc, DocError, down, fingerprint, type Source } from './engine.ts';
import type { Highlight, Wrote } from './marks.ts';
import type { Reading, Saved } from './main.ts';
import { LOOK, PageEl, look, type Dims, type Sheet } from './page.ts';
import { inUse, type HlColor } from '../core/pdf-colors.ts';
import { layered, runs, whichLines, type Part } from '../core/pdf-layers.ts';
import { openPen, type Marking, type Named, type Pen, type PenOptions, type Picked, type Quoting } from './pen.ts';
import { liveField } from './field.ts';
import { corners, Selecting } from './select.ts';
import { Search, type Hit } from './search.ts';
import { Spine, type Mark } from './spine.ts';
import { Panel, type PanelState } from './panel.ts';
import type { Keys, Row } from '../core/keys.ts';
import { Reminder } from '../shared/reminder.ts';
import { fitOf, paperOf, PDF_ALL, PDF_ONE, percent, stepped, within, type Fit, type Paper } from '../core/reading-look.ts';
import { Card } from './look.ts';


export const VIEW = 'literature-reader', BOOK = 'literature-reader-book', TAPE = 'literature-reader-tape';
export const VIEWS = [VIEW, BOOK, TAPE];
/** Where a key is a letter and not a command. */
const TYPING = 'input, textarea, [contenteditable="true"]';
const typing = (e: Event): boolean => !!(e.target as HTMLElement | null)?.closest?.(TYPING);
/** In the panel the pen's keys and Escape are not the page's. */
const inPanel = (e: Event): boolean => !!(e.target as HTMLElement | null)?.closest?.('.pdfr-panel');
export const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
/** Pixels: above the first page, between pages, left of the page, and for the map on the right. */
export const TOP = 10, GAP = 64, LEFT = 22, MAP = 52;
/** Pages that stand in the document at once. */
const MOST = 5;

/** What the reader needs of the plugin. */
export interface Host {
  data: Saved; later(): void; prefs(): { colors: HlColor[]; dropRefs: boolean };
  /** The names of your notes; what comes back finds those that fit what you type, best first. */
  names(view: ReaderView): (query: string) => Named[];
  /** Opens a web or mail address outside Obsidian. */
  browse(url: string): void;
  /** A passage with a colour, tags and your words: from here it goes to the note. */
  capture(view: ReaderView, picked: Picked, m: Marking): void;
  /** The note you are writing beside it, if any but its own. */
  writing(view: ReaderView): TFile | null;
  /** The literature note, if there is one. */
  own(view: ReaderView): TFile | null;
  /** Where your words go if no other note is open: its name, and the chapter. */
  home(view: ReaderView, picked: Picked): string | undefined;
  /** A passage as a reference in your sentence. */
  refer(view: ReaderView, picked: Picked): void;
  /** `S`: a note of its own for a text this passage quotes. */
  source(view: ReaderView, picked: Picked): void;
  /** What the pen may say of a word; nothing for anything else, and without Custom SRS. */
  word(view: ReaderView, picked: Picked): PenOptions['word'];
  /** `N`: a concept note from what you read. */
  concept(view: ReaderView): void;
  /** The note of a chapter of the PDF's own list. */
  chapter(view: ReaderView, title: string): void;
  /** Takes back the last thing you did here; `only`: that one, whatever you have done since. */
  undoMark(view: ReaderView, only?: () => Promise<void>): void;
  /** Whether there is one to take back. */
  canUndo?(view: ReaderView): boolean;
  /** Size, font or paper changed for more than this one: the other open tabs follow. */
  relook?(view: ReaderView): void;
  /** A page as the cover of the book; false while the PDF has no literature note. */
  coverable?(view: ReaderView): boolean;
  cover?(view: ReaderView, page: number): void;
  /** A click on a highlight. */
  edit(view: ReaderView, mark: string): void;
  /** Tesseract's text of a PDF, before anything is shown of it. */
  known(view: ReaderView, file: TFile, key: string, doc: Source): Promise<void>;
  /** All pages have been looked at; some may have no text. */
  looked(view: ReaderView): void;
  /** The PDF stands on screen: its note and its highlights are due. */
  opened(view: ReaderView): void;
}
/** What the pen does on a highlight that is in a note. */
export type Editing = Pick<PenOptions, 'onMark' | 'onTag' | 'onWords' | 'onQuote' | 'onQuoted' | 'onRemove' | 'onShow' | 'onReference'> & { now: NonNullable<PenOptions['now']>; lines?: PenOptions['lines'] };
export interface OnWay { page: number; range?: Span; box?: Box; hex: string }
/** A place in the PDF: `y` in fractions of the sheet; a little outside it is between two pages. */
export interface Place { page: number; y: number }

export class ReaderView extends FileView {
  /** The name of its note, if that is a book's: you know a book by its title. */
  private called = '';
  getDisplayText(): string { return this.called || super.getDisplayText(); }
  get isCalled(): boolean { return !!this.called; }
  setCalled(name: string): void { if (name === this.called) return; this.called = name; (this.leaf as unknown as { updateHeader?(): void }).updateHeader?.(); }

  allowNoFile = false;
  doc: Source | null = null;
  /** What it is called in what you read. */
  readonly noun: string = 'PDF';
  /** Pages that stand in the document at once. */
  protected most = MOST;
  /** What this PDF is known by, whatever it is called. */
  fingerprint = '';
  scroll!: HTMLElement;
  protected host: Host;
  protected inner!: HTMLElement;
  protected drawn = new Map<number, Sheet>();
  protected sizes: { w: number; h: number }[] = [];
  private inks = new Map<number, Ink>();
  private facts: { page: number; ink: Ink; body: number; letters: number | null; left: number | null }[] = [];
  private cut: Crops | null = null;
  protected dims: Dims[] = [];
  state: Reading = { page: 1, y: 0 };
  private turn = 0;
  private pumping = false;
  private painting = false;
  protected moving = 0;
  private behindMe: (Place & { zoom: ReaderView['zoom'] })[] = [];
  protected spine: Spine | null = null;
  protected panel: Panel | null = null;
  protected marks: Mark[] = [];
  highlights: (Highlight & { hex: string })[] = [];
  /** What you wrote about passages of this PDF. */
  wrote: Wrote[] = [];
  /** Set when the highlights have been read from the notes. */
  marked: Promise<void> = Promise.resolve();
  private edges: string[][] = [];
  /** The page numbers of the PDF that stands here. A mark holds on to them: another PDF may stand here when it is written. */
  labels: { of(page: number, at?: Spot): Printed } = { of: (p) => ({ text: String(p), sure: false }) };
  /** Marks on their way into the note. */
  private waiting: OnWay[] = [];
  /** Set when the printed numbers are known; a callout waits for that. */
  numbered: Promise<void> = Promise.resolve();
  protected search: Search | null = null;
  private field: HTMLElement | null = null;
  protected selecting: Selecting | null = null;
  /** Whether a finger selects here now; undefined where nothing is marked by touch. */
  get byTouch(): boolean | undefined { return undefined; }
  protected pen: Pen | null = null;
  private pick: Picked | null = null;
  /** The passage the pen belongs to. */
  private under: Picked | null = null;
  private zoom: { page: number; x0: number; x1: number } | null = null;
  private pointer: { x: number; y: number } | null = null;
  protected readonly card = new Card({ home: () => this.contentEl, options: (c) => this.options(c), closed: () => this.scroll?.focus({ preventScroll: true }) });
  /** Of a PDF: pixels a point takes, and how many it would take with letters as large as those of your notes. */
  private stands = { scale: 1, one: 1 };
  /** A page is wider than the pane, which then moves sideways too. */
  private wide = false;
  private pinching = 0;
  private readonly reminder = new Reminder({ prefix: 'pdfr', home: () => this.containerEl, keys: () => this.keys() });

  constructor(leaf: WorkspaceLeaf, host: Host) {
    super(leaf);
    this.host = host;
    this.navigation = true;
    this.scope = new Scope(this.app.scope);
    this.scope.register(null, null, (e) => (this.reminder.key(e) ? false : undefined)); // first: while the list is open, Escape is its
    for (const k of ['+', '=']) this.key(k, () => this.larger(1));
    this.key('-', () => this.larger(-1));
    this.key('z', () => this.fitColumn());
    this.key('n', () => { if (this.doc) this.host.concept(this); });
    this.key('a', () => this.toggleOptions());
    this.key('0', () => this.usual());
    this.key('t', () => this.togglePanel());
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '[', 'Tab', 'Escape', 'q', 'l', 's', 'w']) this.scope.register([], k, (e) => (typing(e) || inPanel(e) || !this.press(k) ? undefined : false));
    this.scope.register(['Mod'], 'c', (e) => {
      const t = typing(e) ? null : this.copy();
      if (t === null) return;
      void this.toClipboard(t);
      return false;
    });
    // Obsidian has a command of its own on Cmd+Enter, which would take the key even from the fields of the pen. `true` stops it and lets the field have the key.
    this.scope.register(['Mod'], 'Enter', (e) => {
      if (!this.pen && !this.writes()) return;
      if (typing(e)) return true;
      this.pen?.enter();
      return false;
    });
    this.scope.register(['Mod'], 'z', (e) => {
      if (!this.doc || typing(e)) return;
      this.host.undoMark(this);
      return false;
    });
    this.scope.register(['Mod'], 'f', () => { this.find(); return false; });
  }
  getViewType(): string { return VIEW; }
  getIcon(): string { return 'file-text'; }
  canAcceptExtension(ext: string): boolean { return ext === 'pdf'; }

  async onOpen(): Promise<void> {
    await super.onOpen?.();
    // On a phone the note is not beside it.
    if (Platform.isPhone) this.addAction('notebook-pen', 'Its note', () => { const n = this.host.own(this); if (n) void this.leaf.openFile(n, { active: true }); else new Notice(`This ${this.noun} has no note yet.`); });
    this.addAction('panel-left', 'Contents and pages', () => this.togglePanel());
    // Two buttons are as many as the title of a phone's page leaves room for; the others are under "More".
    if (!Platform.isPhone) {
      this.addAction('search', `Search in this ${this.noun}`, () => (this.field ? this.unfind() : this.find()));
      this.addAction('a-large-small', 'Reading options', () => this.toggleOptions());
    }
    this.registerEvent(this.app.workspace.on('css-change', () => this.onResize()));
    // A press on the page puts the card away; scrolling does not, so that you can look at what you chose.
    this.registerDomEvent(this.contentEl, 'pointerdown', (e) => { if (!this.card.has(e.target)) this.card.close(); });
    this.registerDomEvent(this.contentEl, 'contextmenu', (e) => this.pageMenu(e));
    if (!Platform.isMobile) this.reminder.adopt(this.addAction('command', 'Keyboard shortcuts', () => {})); // last: Obsidian puts it before the others
  }

  /** The keyboard reminder: what the keys do at this moment. While the pen is open its keys stand alone, though the page's go on working. */
  protected keys(): Keys {
    if (!this.doc) return [];
    const at = this.contentEl.ownerDocument.activeElement, copy: Row[] = this.pick?.kind === 'text' ? [['Copy the text', 'Mod+c']] : [];
    if (this.field?.contains(at)) return [[['Next', 'Enter'], ['The one before', 'Shift+Enter']], [['Close', 'Escape']]];
    if (this.pen) {
      const [marks, does, close] = this.pen.keys(), writes = !!at?.closest?.(TYPING);
      return writes ? [marks, does, close] : [marks, [...does, ...copy, ...(copy.length && !this.pen.held() ? [['Extend the selection', '~Shift+click']] as Row[] : [])], close];
    }
    return [
      [['Contents and pages', 't'], ['Search', 'Mod+f'], ...(this.doc.deep ? [] : [['Fit the column', 'z']] as Row[]), ['Smaller, larger', '-', '+'], ...(this.resized() ? [['The usual size', '0']] as Row[] : []), ['Reading options', 'a']],
      [['New concept note', 'n'], ...(this.doc.deep ? [] : [['Mark a picture', '~Alt+drag']] as Row[])],
      [...(this.host.canUndo?.(this) ? [['Undo', 'Mod+z']] as Row[] : []), ...(this.card.isOpen ? [['Close the options', 'Escape']] as Row[] : this.field ? [['Close the search', 'Escape']] as Row[] : this.zoom ? [['The whole page', 'Escape']] as Row[] : [])],
    ];
  }

  /** A plain key, except while you type in a field of the reader. */
  protected key(k: string, run: () => void): void {
    const go = (e: KeyboardEvent): false | void => { if (typing(e)) return; run(); return false; };
    this.scope!.register([], k, go);
    if (/[^\w]/.test(k)) this.scope!.register(['Shift'], k, go);
  }

  async onLoadFile(file: TFile): Promise<void> {
    const turn = ++this.turn, gone = (): boolean => turn !== this.turn;
    this.panel?.stop(); this.panel = null;
    this.contentEl.empty();
    this.contentEl.addClass('pdfr');
    const data = await this.app.vault.readBinary(file);
    if (gone()) return;
    let doc: Source, key: string;
    try { key = await fingerprint(data); doc = await this.read(data); } catch (e) { if (!gone()) this.refuse(file, e instanceof DocError ? e.kind : 'damaged'); return; }
    const sizes = await doc.sizes();
    if (gone()) { doc.close(); return; }
    await this.host.known(this, file, key, doc).catch((e: unknown) => { console.error('Literature Reader', e); });
    if (gone()) { doc.close(); return; }
    this.sizes = sizes; this.fingerprint = key;
    this.state = (this.host.data.files ??= {})[key] ??= { page: 1, y: -1 };
    this.contentEl.toggleClass('pdfr-original', !!this.state.original);
    this.dressPaper();
    // The page you open and three from the middle say enough to begin; the rest follows while you read.
    const start = Math.min(this.state.page, doc.pages), mid = Math.ceil(doc.pages / 2);
    await this.study(doc, [start, mid, mid + 1, mid + 2], gone);
    if (gone()) { doc.close(); return; }
    this.scroll = this.contentEl.createDiv({ cls: 'pdfr-scroll', attr: { tabindex: '0' } });
    this.inner = this.scroll.createDiv({ cls: 'pdfr-pages' });
    this.registerDomEvent(this.scroll, 'scroll', () => this.scrolled());
    this.registerDomEvent(this.scroll, 'pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY }; });
    this.registerDomEvent(this.scroll, 'wheel', (e) => this.wheel(e), { passive: false });
    // Only now is there something to scroll: until here every command finds no document and does nothing.
    this.doc = doc;
    this.spine = new Spine(this);
    this.selecting = new Selecting(this);
    this.edges = []; this.labels = { ...this.labels }; this.count();
    // Before the layout: the page has the width the panel leaves.
    this.panel = new Panel(this);
    this.layout();
    this.stand({ page: start, y: this.state.y });
    this.update();
    this.drawMap();
    this.tell();
    this.takeKeys();
    const rest = this.study(doc, some(doc.pages, 24), gone).then(() => { if (!gone()) this.anchored(() => this.layout()); });
    this.numbered = rest.then(() => this.readNumbers(gone));
    void this.numbered.then(() => { if (!gone()) this.host.looked(this); });
    this.host.opened(this);
  }

  protected read(data: ArrayBuffer): Promise<Source> { return Doc.open(data); }
  protected make(page: number): Sheet { return new PageEl(this.doc as Doc, page, this.inner); }

  async onUnloadFile(): Promise<void> {
    this.reminder.close();
    this.turn++;
    this.wanted = false;
    this.moving++;
    if (this.doc) this.host.later();
    this.panel?.stop(); this.panel = null;
    for (const p of this.drawn.values()) p.drop();
    this.drawn.clear(); this.inks.clear(); this.facts = []; this.cut = null; this.dims = [];
    this.search?.stop();
    this.card.close();
    window.clearTimeout(this.pinching); this.pinching = 0; this.wide = false;
    this.rescue();
    this.unpick();
    this.returning = null; this.line = null; this.search = null; this.field = null; this.spine = null; this.selecting = null; this.marks = []; this.highlights = []; this.wrote = []; this.waiting = []; this.behindMe = []; this.zoom = null;
    this.doc?.close();
    this.doc = null;
    this.contentEl.empty();
  }

  onResize(): void { if (this.doc && this.contentEl.clientWidth) { this.reflow(() => this.panel?.fit()); this.drawMap(); } }

  onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    if (this.doc && Platform.isPhone) {
      menu.addItem((i) => i.setSection('view').setTitle(`Search in this ${this.noun}`).setIcon('search').onClick(() => this.find()));
      menu.addItem((i) => i.setSection('view').setTitle('Reading options').setIcon('a-large-small').onClick(() => this.toggleOptions()));
    }
    if (this.doc && !this.doc.deep) menu.addItem((i) => i.setSection('view').setTitle('Original look').setIcon('file').setChecked(!!this.state.original).onClick(() => this.setOriginal(!this.state.original)));
    if (this.coverable()) this.coverItem(menu, this.current());
  }

  /** A right-click on a page. With something chosen, or on a phone, where a long press chooses text, it is left alone. */
  private pageMenu(e: MouseEvent): void {
    const page = Number((e.target as HTMLElement).closest?.<HTMLElement>('.pdfr-page')?.dataset.page);
    if (!page || this.pick || Platform.isMobile || !this.coverable()) return;
    e.preventDefault();
    const menu = new Menu();
    this.coverItem(menu, page);
    menu.showAtMouseEvent(e);
  }
  private coverable(): boolean { return !!this.doc && !this.doc.deep && !!this.host.coverable?.(this); }
  private coverItem(menu: Menu, page: number): void {
    menu.addItem((i) => i.setSection('view').setTitle(`Use page ${page} as the cover`).setIcon('image').onClick(() => this.host.cover!(this, page)));
  }

  /** Something beside the page changes its width; you keep the place you read. */
  reflow(change: () => void): void { this.anchored(() => { change(); this.layout(); }); }
  togglePanel(): void { if (this.doc) this.panel?.toggle(); }
  panelData(): PanelState | undefined { return this.host.data.panel; }
  chapterNote(title: string): void { this.host.chapter(this, title); }
  keepPanel(state: PanelState): void { this.host.data.panel = state; this.host.later(); }
  /** The page you read, or one near it, is being drawn. */
  get drawing(): boolean { return this.painting; }

  /** Untrimmed, on white. */
  setOriginal(on: boolean): void {
    if (!this.doc) return;
    if (on) this.state.original = true; else delete this.state.original;
    this.contentEl.toggleClass('pdfr-original', on);
    this.anchored(() => this.layout());
    this.host.later();
  }

  // ---- how large, and on which paper ----

  /** One step larger or smaller: for every PDF as long as the page is not held back by the pane, else for this one. */
  larger(steps: number): void {
    const now = this.sizeNow(), own = this.ownSize(), to = stepped(now, steps, own ? PDF_ONE : PDF_ALL) ?? (own ? null : stepped(now, steps, PDF_ONE));
    if (to !== null) this.resize(to);
  }
  /** Against the letters of your notes, as it stands here. */
  private sizeNow(): number { return this.doc ? this.stands.scale / this.stands.one : this.host.data.size ?? 1; }
  /** This PDF has a size of its own, or the pane is too narrow for the size that all have. */
  private ownSize(): boolean { return !!this.doc && (this.state.fit !== undefined || !!this.zoom || this.sizeNow() < (this.host.data.size ?? 1) - 0.005); }
  /** `at`: the point that stays where it is, in pixels of the pane. */
  private resize(to: number, at?: { x: number; y: number }): void {
    if (this.doc && (this.ownSize() || within(to, PDF_ALL) !== to || to * this.stands.one > this.widest())) this.setFit(to, at);
    else { this.sizeAll(to); if (this.doc) this.steady(() => this.layout(), at); this.host.later(); this.host.relook?.(this); }
  }
  /** Of every PDF. Up to 0.5.0 books had the same size: they keep what they had. */
  private sizeAll(to: number | undefined): void {
    const d = this.host.data;
    d.book ??= d.size === undefined ? {} : { size: d.size };
    if (to === undefined) delete d.size; else d.size = to;
  }
  /** Pixels a point may take before the usual page is wider than the pane. */
  private widest(): number { return this.stands.scale * this.room() / Math.max(1, this.usualW); }
  private usualW = 1;
  private room(): number { return Math.max(120, this.scroll.clientWidth - MAP - 2 * LEFT); }
  /** For this PDF alone; undefined: as all others. */
  setFit(fit: Fit | undefined, at?: { x: number; y: number }): void {
    if (!this.doc) return;
    if (fit === undefined) delete this.state.fit; else this.state.fit = fit;
    const page = this.current();
    this.steady(() => { this.zoom = null; this.layout(); }, at);
    // Of a whole page all is to be seen.
    if (fit === 'page') { this.scroll.scrollTop = this.top(page) - TOP; this.update(); }
    this.host.later();
  }
  /** Not as large as it would be without any choice of yours. */
  protected resized(): boolean { return this.state.fit !== undefined || (this.host.data.size ?? 1) !== 1; }
  /** First back from the size of this PDF alone, then to letters as large as those of your notes. */
  usual(): void {
    if (!this.doc || !this.resized()) return;
    if (this.state.fit !== undefined) this.setFit(undefined);
    else { this.sizeAll(undefined); this.steady(() => this.layout()); this.host.later(); this.host.relook?.(this); }
    this.card.draw();
  }
  /** Changes the size and keeps a point of the page where it is, from side to side too. */
  private steady(change: () => void, at = { x: this.scroll.clientWidth / 2, y: this.scroll.clientHeight * 0.35 }): void {
    const p = this.place(at.y), d = this.dims[p.page - 1], x = d.crop.x + (this.scroll.scrollLeft + at.x - d.left) / d.w * d.crop.w;
    change();
    this.stand(p, at.y);
    const n = this.dims[p.page - 1];
    this.scroll.scrollLeft = this.wide ? n.left + (x - n.crop.x) / n.crop.w * n.w - at.x : 0;
    this.update();
  }
  /** Two fingers on the trackpad, or the wheel with Cmd or Ctrl. */
  private wheel(e: WheelEvent): void {
    if (!this.doc || (!e.ctrlKey && !e.metaKey)) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.deltaY) return;
    const r = this.scroll.getBoundingClientRect();
    this.pinch(Math.exp(Math.min(10, Math.max(-10, -e.deltaY)) * 0.01), { x: e.clientX - r.left, y: e.clientY - r.top });
    this.card.draw();
  }
  protected pinch(by: number, at: { x: number; y: number }): void {
    // The drawings are only stretched while your fingers move; sharp ones follow.
    window.clearTimeout(this.pinching);
    this.pinching = window.setTimeout(() => { this.pinching = 0; if (this.doc) this.update(); }, 160);
    this.setFit(within(this.sizeNow() * by, PDF_ONE), at);
  }

  /** Something kept for all changed, here or in another tab. */
  relook(): void { if (!this.doc) return; this.dressPaper(); this.anchored(() => this.layout()); this.card.draw(); }
  protected paper(): Paper { return paperOf(this.host.data.paper); }
  protected setPaper(p: Paper): void { if (p === 'theme') delete this.host.data.paper; else this.host.data.paper = p; }
  protected dressPaper(): void {
    const p = this.paper(), el = this.contentEl;
    for (const [c, on] of [['pdfr-paper', p !== 'theme'], ['pdfr-white', p === 'white'], ['pdfr-sepia', p === 'sepia'], ['pdfr-night', p === 'night'], ['pdfr-light', p === 'white' || p === 'sepia']] as const) el.toggleClass(c, on);
  }
  protected takePaper(p: Paper): void { this.setPaper(p); this.dressPaper(); this.host.later(); this.host.relook?.(this); }

  toggleOptions(): void {
    if (!this.doc || this.card.close() || this.held()) return;
    this.unpick(); this.spine?.close();
    this.card.show();
  }
  /** The rows of the card for a PDF. */
  protected options(c: Card): void {
    const now = this.sizeNow(), own = this.state.fit !== undefined || this.ownSize(), fit = this.state.fit;
    c.size(percent(now), stepped(now, -1, PDF_ONE) === null ? null : () => this.larger(-1), stepped(now, 1, PDF_ONE) === null ? null : () => this.larger(1), this.resized() ? () => this.usual() : null, this.state.fit === undefined && own ? 'as wide as the pane' : own ? 'this PDF' : 'every PDF');
    c.pick('Fit', [{ is: 'notes', text: 'Text' }, { is: 'width', text: 'Width' }, { is: 'page', text: 'Page' }], this.zoom || typeof fit === 'number' ? null : fit ?? 'notes', (v) => this.setFit(v === 'notes' ? undefined : v));
    c.paper(this.paper(), (p) => this.takePaper(p));
    c.toggle('Original look', !!this.state.original, (on) => this.setOriginal(on));
    c.reset(this.resized() || this.paper() !== 'theme' || this.state.original ? () => {
      delete this.state.fit; this.sizeAll(undefined); this.setPaper('theme'); this.dressPaper();
      this.setOriginal(false); this.host.relook?.(this);
    } : null);
  }

  /** What stands on the page as its number; not sure means it is the place in the file. */
  label(page: number, at?: Spot): Printed { return this.labels.of(page, at); }
  /** That of the place you read. */
  here(): Printed { return this.label(this.current()); }
  /** A place as one number, for comparing with the contents list: the page, or in a book also how far down in it. */
  spot(_p?: Picked): number { return _p ? (_p.kind === 'text' ? _p.parts[0].page : _p.page) : this.current(); }
  /** Where on the whole a place is, 0 to 1, and back. */
  part(page: number, y: number): number { return (page - 1 + Math.min(1, Math.max(0, y))) / this.doc!.pages; }
  at(part: number): { page: number; y?: number } { return { page: Math.min(this.doc!.pages, Math.floor(part * this.doc!.pages) + 1) }; }
  labelAt(page: number, _y?: number): Printed { return this.label(page); }
  /** Whether it has page numbers to go to. */
  paged(): boolean { return true; }
  /** The place that is printed as this page. */
  printedAt(n: string): { page: number; y?: number } | null { const page = pageOf(n, this.doc!.pages, (i) => this.label(i)); return page ? { page } : null; }
  /** The page you are reading: the one a third down the pane. */
  current(): number { return this.place(this.scroll.clientHeight * 0.35).page; }

  setPrinted(page: number, value: number): void {
    this.state.set = [...(this.state.set ?? []).filter((s) => s.page !== page), { page, value }].sort((a, b) => a.page - b.page);
    this.count();
    this.spine?.move();
    this.panel?.relabel();
    this.host.later();
  }
  protected count(): void { this.labels.of = printed({ pages: this.doc!.pages, labels: this.doc!.labels, edges: this.edges, set: this.state.set ?? [] }); }

  /** Reads the whole text once: the numbers on the pages, the words written with a hyphen; search is instant after it. */
  protected async readNumbers(gone: () => boolean): Promise<void> {
    const doc = this.doc;
    if (gone() || !doc) return;
    const edges = await doc.edges(gone);
    if (!edges) return;
    this.edges = edges;
    this.count();
    this.spine?.move();
    this.panel?.relabel();
    this.tell();
    this.host.later();
  }

  setMarks(marks: Mark[]): void { this.marks = marks; this.drawMap(); this.panel?.marks(marks); }
  /** Shown like the others, but not to be clicked yet. */
  setWaiting(list: OnWay[]): void { this.waiting = list; this.drawHighlights(); }
  /** You type into the text itself, as in a transcript. */
  protected writes(): boolean { return false; }
  /** What the pen does when the words of a passage are wrong; only where they can be corrected. */
  protected corrects(_p: Picked): (() => void) | undefined { return undefined; }
  /** You are choosing a colour or searching. */
  busy(): boolean { return !!this.pen || !!this.field; }
  setHighlights(list: (Highlight & { hex: string })[]): void {
    this.highlights = list;
    this.setMarks(list.filter((h) => !h.lost).map((h) => ({ id: h.id, page: h.page, y: h.y, len: h.len, color: h.hex })));
    this.drawHighlights();
  }
  /** The colours on the pages that stand here now. */
  protected drawHighlights(): void {
    for (const p of this.drawn.values()) {
      for (const e of Array.from(p.sheet.querySelectorAll('.pdfr-m'))) e.remove();
      const draw = (h: OnWay, id?: string): void => { if (h.page === p.page) this.paint(p, h.range ? shape(p.lines(h.range), p.flat) : h.box ? [{ box: h.box, round: [true, true, true, true] }] : [], h.hex, id); };
      for (const h of this.highlights) if (!h.lost) draw(h, h.id);
      for (const h of this.waiting) draw(h);
    }
  }
  private paint(p: Sheet, shapes: ReturnType<typeof shape>, color: string, id?: string): HTMLElement | null {
    if (!shapes.length) return null;
    const m = p.sheet.createDiv({ cls: 'pdfr-m' });
    if (id) m.dataset.mark = id;
    for (const s of shapes) { const e = this.put(m.createDiv(), s.box); e.style.background = color; e.style.borderRadius = corners(s.round); }
    return m;
  }

  setEphemeralState(state: unknown): void {
    super.setEphemeralState?.(state);
    const { subpath: sub, focus } = (state ?? {}) as { subpath?: string; focus?: boolean };
    if (focus) { this.wanted = true; if (this.doc) this.takeKeys(); }
    if (sub && this.doc) void this.passage(sub);
  }
  /** Obsidian has made this tab the active one: Space and the arrows are for the page, unless you are typing in the pane. */
  private wanted = false;
  private takeKeys(): void {
    if (!this.wanted) return;
    this.wanted = false;
    if (!this.contentEl.contains(this.contentEl.ownerDocument.activeElement)) this.scroll.focus({ preventScroll: true });
  }
  /** Goes to what a link means; the passage glows once. */
  async passage(subpath: string): Promise<void> {
    const l = parseLink(`x.${this.file!.extension}${subpath}`), doc = this.doc;
    if (!l || !doc) return;
    await this.marked;
    if (doc !== this.doc) return;
    const key = (x: { page: number; range?: unknown; rect?: unknown }): string => JSON.stringify([x.page, x.range, x.rect]), h = this.highlights.find((x) => key(x.link) === key(l));
    if (h?.lost) { new Notice(this.doc.deep ? 'This passage was not found in the book. Its section is open.' : 'This passage was not found in the PDF. Its page is open.'); await this.jump(l.page); return; }
    const page = h?.page ?? Math.min(l.page, doc.pages), range = h?.range ?? (l.range && doc.fromLink ? doc.fromLink(page, l.range) ?? undefined : l.range), box = h?.box ?? (l.rect ? await doc.box(page, l.rect) : undefined);
    const item = range ? (await doc.items(page).catch(() => []))[range.from.item] : undefined;
    await this.jump(page, h?.y ?? box?.y ?? (item ? down(doc, item, range!.from.offset) / this.size(page).h : undefined));
    this.glow = h ? h.id : range || box ? { page, range, box } : null;
    this.glowing();
  }
  /** What is to glow as soon as its page is drawn. */
  private glow: string | { page: number; range?: Span; box?: Box } | null = null;
  private glowing(): void {
    const g = this.glow;
    if (!g) return;
    let m: HTMLElement | null = null;
    if (typeof g === 'string') m = Array.from(this.scroll.querySelectorAll<HTMLElement>('.pdfr-m')).find((e) => e.dataset.mark === g) ?? null;
    else { const p = this.shown(g.page); m = p && this.paint(p, g.range ? shape(p.lines(g.range), p.flat) : [{ box: g.box!, round: [true, true, true, true] }], 'var(--text-accent)'); if (m) window.setTimeout(() => m!.remove(), 1600); }
    if (!m) return;
    this.glow = null;
    this.aside(m.firstElementChild);
    m.addClass('is-glow');
    window.setTimeout(() => m.removeClass('is-glow'), 1200);
  }

  protected drawMap(): void { this.spine?.draw(this.marks, this.search?.hits ?? []); }

  /** Like `go`, and *Back* returns here. */
  async jump(page: number, y?: number): Promise<void> {
    this.behindMe.push({ ...this.place(TOP * 2), zoom: this.zoom });
    if (this.behindMe.length > 50) this.behindMe.shift();
    await this.go(page, y);
  }
  behind(): Place | null { return this.behindMe.at(-1) ?? null; }
  back(): boolean {
    const p = this.doc && this.behindMe.pop();
    if (!p) return false;
    this.returning?.remove(); this.returning = null;
    this.moving++;
    if (this.zoom !== p.zoom) { this.zoom = p.zoom; this.layout(); }
    this.stand(p, TOP * 2);
    this.update();
    return true;
  }

  size(page: number): { w: number; h: number } { return this.sizes[page - 1]; }
  shown(page: number): Sheet | null { return this.drawn.get(page) ?? null; }

  /** A link printed in the PDF. One inside it can be undone: the way back stands at the foot of the pane. */
  async follow(page: number, link: number): Promise<void> {
    const l = this.shown(page)?.links[link], doc = this.doc;
    if (!l || !doc) return;
    if (l.url) { this.host.browse(l.url); return; }
    const to = await doc.landing(l.dest);
    if (doc !== this.doc) return;
    if (!to) { new Notice(`This link leads nowhere in this ${this.noun}.`); return; }
    const range = to.y === undefined ? null : entry(await doc.items(to.page).catch(() => []), to.x, to.y);
    if (doc !== this.doc) return;
    const size = this.size(to.page), x = to.x === undefined ? null : to.x / size.w;
    const was = this.here().text, going = this.jump(to.page, to.y === undefined ? undefined : to.y / size.h);
    // Zoomed on one column, a place in another would be out of sight.
    if (this.zoom && x !== null && (x < this.zoom.x0 - 0.03 || x > this.zoom.x1)) { this.zoom = null; this.anchored(() => this.layout()); }
    this.offerBack(was);
    await going;
    if (range) { this.glow = { page: to.page, range }; this.glowing(); }
  }
  private returning: HTMLElement | null = null;
  private offerBack(from: string): void {
    this.returning?.remove();
    const b = this.returning = this.contentEl.createEl('button', { cls: 'pdfr-return', text: `Back to ${from}` });
    b.addEventListener('click', () => { this.back(); this.scroll.focus({ preventScroll: true }); });
  }

  /** One quiet line at the foot of the pane, with what can be done about it; null takes it away. */
  private line: HTMLElement | null = null;
  say(text: string | null, ...acts: { name: string; act(): void }[]): void {
    if (text === null) { this.line?.remove(); this.line = null; return; }
    const l = this.line ??= this.contentEl.createDiv({ cls: 'pdfr-say', attr: { role: 'status' } });
    l.empty();
    l.createSpan({ text });
    for (const a of acts) l.createEl('button', { text: a.name }).addEventListener('click', () => { a.act(); this.scroll?.focus({ preventScroll: true }); });
  }
  /** Tesseract has read a page: if it stands here, its words can be marked now. */
  async reread(page: number, lines: ScanLine[]): Promise<void> {
    this.doc?.attach(page, lines);
    await this.shown(page)?.reread();
  }
  /** All are read: size, crop, numbers and highlights once more, now that there is text to go by. */
  async rereadAll(): Promise<void> {
    const doc = this.doc, turn = this.turn, gone = (): boolean => turn !== this.turn;
    if (!doc) return;
    const again = [...new Set(this.facts.map((f) => f.page))];
    this.facts = [];
    await this.study(doc, again, gone);
    if (gone()) return;
    this.anchored(() => this.layout());
    await this.readNumbers(gone);
  }

  /** Something is selected: the pen opens under it. */
  picked(p: Picked): void { this.pick = p; this.openPen(p); }
  openPen(p: Picked, edit?: Editing): void {
    this.pen?.close();
    const at = this.where(p);
    if (!at) return;
    // Kept: you may write about the passage while its page leaves the screen.
    this.kept = p.kind === 'text' ? { p, items: this.itemsOf(p) } : null;
    this.under = p;
    const onCorrect = this.corrects(p), writing = (): string | undefined => this.host.writing(this)?.basename, home = (): string | undefined => this.host.home(this, p);
    this.pen = openPen({
      into: this.contentEl, at, scope: this.scope ?? undefined, field: (into, does) => liveField(this.app, into, () => this.host.writing(this) ?? this.host.own(this) ?? this.file, does), picked: p, colors: inUse(this.host.prefs().colors), names: this.host.names(this), last: this.host.data.color, lines: p.kind === 'text' ? { quoted: whichLines(this.partsOf(p)) } : undefined,
      get note() { return writing(); }, get home() { return home(); }, onReference: () => this.host.refer(this, p), ...(p.kind === 'text' && p.parts[0]?.range ? { onSource: () => this.host.source(this, p), margin: this.margin(p) } : {}),
      word: edit ? undefined : this.host.word(this, p), onMark: (m) => this.host.capture(this, p, m), ...(onCorrect ? { onCorrect } : {}), ...edit, onClose: () => { this.pen = null; this.pick = null; this.kept = null; this.selecting?.clear(); this.penShut(); },
    });
  }
  /** The pen is gone. */
  protected penShut(): void { /* A tape goes on. */ }
  /** The reference that stands beside the passage, or in brackets at its end; '' if there is none that can be read. */
  margin(p: Picked & { kind: 'text' }): string { const said = beside(this.itemsOf(p)[0], p.parts[0].range); return readReference(said) ? said : cited(this.itemsOf(p).at(-1)!, p.parts.at(-1)!.range); }
  /** Another note may stand beside the PDF now. */
  aim(): void { this.pen?.aim(); }
  /** Something you typed in the pen would be lost if it closed. */
  held(): boolean { return !!this.pen?.held(); }
  /** Another PDF comes in here: words you had not added yet are not thrown away. */
  private rescue(): void {
    const words = this.pen?.words();
    if (words) this.toClipboard(words).then(() => new Notice('Your words were not added. They are on the clipboard.', 10000), (e) => { console.error('Literature Reader', e); });
  }
  toClipboard(text: string): Promise<void> { return navigator.clipboard.writeText(text); }
  /** The pen where its passage is now. */
  protected replace(): void { const at = this.under && this.where(this.under); if (at) this.pen?.move(at); }
  unpick(): void { this.pen?.close(); this.pick = null; this.selecting?.clear(); }
  edit(mark: string): void { this.host.edit(this, mark); }

  /** Where a passage stands, in pixels of the pane. */
  protected where(p: Picked): { right: number; top: number; bottom: number } | null {
    const pane = this.contentEl.getBoundingClientRect(), of = p.kind === 'box' ? [{ page: p.page, r: [{ x0: p.box.x, x1: p.box.x + p.box.w, y0: p.box.y, y1: p.box.y + p.box.h }] }] : p.parts.map((q) => ({ page: q.page, r: this.shown(q.page)?.rows(q.range) ?? [] }));
    const there = of.filter((q) => q.r.length && this.shown(q.page));
    if (!there.length) return null;
    const box = (page: number): DOMRect => this.shown(page)!.sheet.getBoundingClientRect(), a = box(there[0].page), last = there.at(-1)!, b = box(last.page), end = last.r.at(-1)!;
    return { right: b.left - pane.left + end.x1 * b.width, top: a.top - pane.top + there[0].r[0].y0 * a.height, bottom: b.top - pane.top + end.y1 * b.height };
  }

  /** The clean quote of what is selected, or null. */
  copy(): string | null {
    const p = this.pick;
    return p?.kind === 'text' ? this.quoteOf(p).quote : null;
  }
  /** `items`: the text of each part, for when its page may have left the screen. `quoted`: the paragraphs that the author quotes. */
  quoteOf(p: Picked & { kind: 'text' }, items = this.itemsOf(p), doc = this.doc!, how: Quoting = 'found'): { quote: string; quoted: number[] } {
    return layered(this.partsOf(p, items, how), { dropRefs: this.host.prefs().dropRefs, hyphenated: doc.hyphenated, divided: doc.divided, spaces: doc.spaces });
  }

  /** `how` is your word against the page's. */
  protected partsOf(p: Picked & { kind: 'text' }, items = this.itemsOf(p), how: Quoting = 'found'): Part[] {
    return p.parts.map((q, i) => ({ items: items[i], runs: how === 'found' ? runs(items[i], q.range) : [{ range: q.range, quoted: how === 'all' }] }));
  }
  private kept: { p: Picked; items: TextItem[][] } | null = null;
  itemsOf(p: Picked & { kind: 'text' }): TextItem[][] { return this.kept?.p === p ? this.kept.items : p.parts.map((q) => this.shown(q.page)?.items ?? []); }

  /** A key of the pen, or Escape for whatever is open. Whether it was used. */
  press(k: string): boolean {
    if (this.pen?.key(k)) return true;
    return k === 'Escape' && this.escape();
  }

  /** Closes whatever is open, one thing at a time. */
  protected escape(): boolean {
    if (this.card.close()) return true;
    if (this.spine?.close()) return true;
    if (this.field) { this.unfind(); return true; }
    if (this.zoom) { this.fitColumn(); return true; }
    return false;
  }

  contents(): void { if (this.doc) { this.card.close(); this.spine?.contents(); } }

  find(): void {
    if (!this.doc) return;
    if (this.field) { const i = this.field.querySelector('input')!; i.focus(); i.select(); return; }
    this.spine?.close(); this.card.close();
    const f = this.field = this.contentEl.createDiv({ cls: 'pdfr-find' }), i = f.createEl('input', { type: 'text', attr: { placeholder: 'Search', 'aria-label': `Search in this ${this.noun}`, spellcheck: 'false' } }), n = f.createSpan({ attr: { 'aria-live': 'polite' } });
    const doc = this.doc, from = this.current(), sizes = this.sizes;
    let gone = false, asked = '';
    const say = (): void => { n.setText(!asked ? '' : s.hits.length ? `${s.at + 1} of ${s.hits.length}` : 'None'); };
    const show = (): void => { const h = s.hits[s.at]; if (!h) return; this.sought = h; if (!gone) { gone = true; void this.jump(h.page, h.y); } else void this.go(h.page, h.y); this.drawHits(); };
    const s = this.search = new Search({ pages: doc.pages, deep: doc.deep, items: (p) => doc.items(p), height: (p) => sizes[p - 1].h }, (hits: Hit[], done) => {
      // Not back to the start of the book: the next one from where you are.
      if (done && hits.length && asked) { const k = hits.findIndex((h) => h.page >= from); s.at = Math.max(0, k); }
      if (done || hits.length) say(); else n.setText('');
      this.drawMap(); this.drawHits();
    });
    i.addEventListener('input', () => { asked = i.value.trim().length > 1 ? i.value : ''; n.setText(''); void s.run(i.value); });
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.unfind(); }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (gone) s.next(e.shiftKey ? -1 : 1); else if (e.shiftKey) s.next(-1);
      say(); show();
    });
    i.focus();
  }
  protected unfind(): void {
    if (!this.field) return;
    this.search?.stop(); this.search = null;
    this.field?.remove(); this.field = null;
    this.drawMap(); this.drawHits();
    this.scroll.focus({ preventScroll: true });
  }

  /** Lines under what was found, on the pages that stand here now. */
  protected drawHits(): void {
    const now = this.search?.hits[this.search.at];
    for (const p of this.drawn.values()) {
      for (const e of Array.from(p.sheet.querySelectorAll('.pdfr-hit'))) e.remove();
      for (const h of this.search?.hits ?? []) {
        if (h.page !== p.page) continue;
        for (const { box } of shape(p.rows(h.range), p.flat)) {
          const e = this.put(p.sheet.createDiv({ cls: `pdfr-hit${h === now ? ' is-now' : ''}` }), box);
          if (h === this.sought) { this.sought = null; this.aside(e); }
        }
      }
    }
  }
  /** What the search has gone to and has not shown yet. */
  private sought: Hit | null = null;
  /** On a page wider than the pane: moves it sideways until this can be seen. */
  private aside(e: Element | null): void {
    if (!this.wide || !e) return;
    const r = e.getBoundingClientRect(), s = this.scroll.getBoundingClientRect();
    if (r.left < s.left + LEFT || r.right > s.right - MAP) this.scroll.scrollLeft += r.left - s.left - s.width * 0.25;
  }
  /** Lays an element over a part of the sheet. */
  put(e: HTMLElement, b: Box): HTMLElement { Object.assign(e.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }); return e; }

  /** The column under the pointer as wide as the pane; again, and the page is back. What you point at stays there. */
  fitColumn(): void {
    if (!this.doc) return;
    const r = this.scroll.getBoundingClientRect(), at = this.pointer ?? { x: r.left + r.width / 3, y: r.top + r.height / 3 }, dy = at.y - r.top, p = this.pageAt(at.y), was = this.zoom;
    if (this.zoom) this.zoom = null;
    else {
      if (!p) return;
      const s = p.sheet.getBoundingClientRect(), size = this.sizes[p.page - 1], c = column(p.items, (at.x - s.left) / s.width * size.w, (at.y - s.top) / s.height * size.h);
      if (!c) return;
      this.zoom = { page: p.page, x0: c.x0 / size.w, x1: c.x1 / size.w };
    }
    const here = this.place(dy);
    this.layout();
    this.stand(here, dy);
    // Back on a page wider than the pane: the same column is in sight.
    if (was && this.wide) { const d = this.dims[here.page - 1]; this.scroll.scrollLeft = d.left + (was.x0 - d.crop.x) / d.crop.w * d.w - LEFT; }
    this.update();
  }

  /** Where a page starts, and its size, in pixels. */
  top(page: number): number { return this.dims[page - 1].top; }
  box(page: number): { left: number; w: number; h: number } { const { left, w, h } = this.dims[page - 1]; return { left, w, h }; }

  /** The place `dy` pixels below the top edge of the pane. */
  place(dy = 0): Place {
    const y = this.scroll.scrollTop + dy;
    let a = 0, b = this.dims.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (this.dims[m].top <= y) a = m; else b = m - 1; }
    const d = this.dims[a];
    return { page: a + 1, y: d.crop.y + (y - d.top) / d.h * d.crop.h };
  }

  pageAt(clientY: number): Sheet | null {
    const r = this.scroll.getBoundingClientRect();
    return this.drawn.get(this.place(clientY - r.top).page) ?? null;
  }

  /** Brings a place to a third from the top. A far one is reached from close by, so the pages between do not fly past. */
  async go(page: number, y?: number): Promise<void> {
    if (!this.doc) return;
    const n = Math.min(Math.max(1, page), this.doc.pages), aim = (): number => (y === undefined ? this.top(n) - TOP : this.offset({ page: n, y }) - this.scroll.clientHeight * 0.33);
    const my = ++this.moving, there = (): number => Math.max(0, Math.min(aim(), this.scroll.scrollHeight - this.scroll.clientHeight || Infinity));
    const far = this.scroll.scrollTop - there(), near = Math.sign(far) * Math.min(Math.abs(far), this.scroll.clientHeight * 0.6);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || Math.abs(near) < 2) { this.scroll.scrollTop = there(); this.update(); return; }
    this.scroll.scrollTop = there() + near;
    this.update();
    const t0 = performance.now();
    await new Promise<void>((done) => {
      const step = (): void => {
        const t = Math.min(1, (performance.now() - t0) / 320);
        if (my !== this.moving || !this.doc) { done(); return; }
        this.scroll.scrollTop = there() + near * (1 - t) ** 3;
        if (t < 1) window.requestAnimationFrame(step); else done();
      };
      window.requestAnimationFrame(step);
    });
  }

  protected refuse(file: TFile, kind: DocError['kind']): void {
    // Obsidian's viewer asks for the password. Not from inside the opening of this tab, which is still going on.
    if (kind === 'password') { window.setTimeout(() => void this.leaf.setViewState({ type: 'pdf', state: { file: file.path }, active: true })); return; }
    const m = this.contentEl.createDiv({ cls: 'pdfr-message' });
    m.createDiv({ text: kind === 'locked' ? 'This book is copy protected and cannot be opened here.' : `This ${this.noun} is damaged and cannot be opened.` });
  }

  /** Looks at some pages, small: where their ink is, how large their type is. */
  protected async study(source: Source, pages: number[], gone: () => boolean): Promise<void> {
    const doc = source as Doc;
    for (const page of pages) {
      if (page > doc.pages || this.facts.some((f) => f.page === page)) continue;
      try {
        // Letters are measured on the first few pages with text, large enough to see where they end.
        const near = this.facts.filter((f) => f.letters).length < 3;
        const p = await doc.pdf.getPage(page), scale = (near ? LOOK * 3 : LOOK) / this.sizes[page - 1].w, viewport = p.getViewport({ scale });
        const canvas = this.contentEl.ownerDocument.win.createEl('canvas');
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        const g = canvas.getContext('2d', { willReadFrequently: true })!;
        const [items] = await Promise.all([doc.items(page), p.render({ canvas, canvasContext: g, viewport }).promise]);
        if (gone()) return;
        const body = bodySize([items]), lines = items.filter((t) => Math.abs(t.h - body) < 0.3 && t.w > t.h * 10).map((t) => ({ x: t.x * scale, y: (t.y + t.h * 0.8) * scale, w: t.w * scale, h: t.h * scale }));
        const ink = look(canvas), letters = near && lines.length > 4 ? letterHeight(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, lines) : null;
        const left = textLeft(items, body);
        this.facts.push({ page, ink, body, letters, left: left === null ? null : left / this.sizes[page - 1].w });
        this.inks.set(page, ink);
      } catch { /* a broken page says nothing about the others */ }
      if (gone()) return;
    }
    this.cut = crops(this.facts);
  }

  /** Sizes and places of all pages, for the pane, the reading size and the crop as they are now. */
  protected layout(): void {
    const width = this.scroll.clientWidth, room = Math.max(120, width - MAP - 2 * LEFT), original = !!this.state.original;
    const font = this.font(), type = this.facts.filter((f) => f.letters), usual = this.sizes[(type[0] ?? this.facts[0] ?? { page: 1 }).page - 1];
    const side = (page: number): Box => (original || !this.cut ? WHOLE : page % 2 ? this.cut.odd.box : this.cut.even.box);
    const begins = (odd: number): number | null => middle(this.facts.filter((f) => f.page % 2 === odd && f.left !== null).map((f) => f.left!)) || null;
    const face = original ? { odd: 0, even: 0, w: 1 } : facing({ box: side(1), left: begins(1) }, { box: side(2), left: begins(0) });
    const cropW = face.w, size = this.host.data.size ?? 1, fit = fitOf(this.state.fit), high = Math.max(120, this.scroll.clientHeight - 2 * TOP);
    const bodyPt = middle(type.map((f) => f.body)), letters = middle(type.map((f) => f.letters!));
    // Without text there is no type to go by: a line of about 40 ems.
    const w = bodyPt ? pageWidth({ pagePt: usual.w, cropW, bodyPt, xHeight: letters, noteXHeightPx: font.ex, panePx: room, size }) : Math.min(room, font.em * 40 * size);
    const best = bodyPt ? font.ex * size / (bodyPt * letters) : w / (usual.w * cropW), one = bodyPt ? font.ex / (bodyPt * letters) : font.em * 40 / (usual.w * cropW), free = typeof fit === 'number';
    const usualScale = fit === undefined ? w / (usual.w * cropW) : free ? one * fit : Math.min(room / (usual.w * cropW), fit === 'page' ? high / (usual.h * side(1).h) : Infinity), shownW = usual.w * cropW * usualScale, left = Math.max(LEFT, (width - shownW) / 2 - 8);
    let zoomed = 0;
    const pages = this.sizes.map((s, i) => {
      const like = Math.abs(s.w / s.h - usual.w / usual.h) < 0.02 * usual.w / usual.h, base = like ? side(i + 1) : WHOLE, ink = this.inks.get(i + 1);
      const crop = original || !this.cut ? WHOLE : ink ? cropFor(i + 1, ink, this.cut) : base;
      if (this.zoom && like) {
        const z = this.zoom, wide = z.x1 - z.x0, scale = Math.min(room / (usual.w * wide), Math.max(best, free ? usualScale : 0) * 1.08), x = Math.max(0, z.x0 - 0.009), l = LEFT + Math.max(0, (room - wide * s.w * scale) / 2);
        const part = { ...crop, x, w: Math.min(Math.max(crop.x + crop.w, z.x1 + 0.009) - x, (width - MAP - l) / (s.w * scale)) };
        zoomed = scale;
        return { left: l, w: s.w * part.w * scale, h: s.h * part.h * scale, scale, crop: part };
      }
      const scale = free ? usualScale : Math.min(usualScale, room / (s.w * crop.w), fit === 'page' ? high / (s.h * crop.h) : Infinity), cw = s.w * crop.w * scale;
      // A page shown wider keeps its text where the other pages have it, if there is room.
      const x = like ? left + ((i % 2 ? face.even : face.odd) - base.x + crop.x) * s.w * scale : (width - cw) / 2 - 8;
      return { left: Math.max(LEFT, Math.min(x, width - MAP - cw)), w: cw, h: s.h * crop.h * scale, scale, crop };
    });
    const { tops, total } = spread(pages, TOP, GAP);
    this.dims = pages.map((p, i) => ({ ...p, top: tops[i] }));
    this.stands = { scale: zoomed || usualScale, one }; this.usualW = shownW * (zoomed || usualScale) / usualScale;
    const most = Math.max(...pages.map((p) => p.left + p.w)) + MAP;
    this.wide = most > width + 1;
    this.scroll.toggleClass('pdfr-wide', this.wide); this.inner.style.width = this.wide ? `${most}px` : '';
    this.inner.style.height = `${total + this.scroll.clientHeight * 0.5}px`;
    for (const p of this.drawn.values()) p.place(this.dims[p.page - 1]);
  }

  /** Changes the layout and keeps the words you are reading where they are. */
  protected anchored(change: () => void): void {
    const dy = this.scroll.clientHeight * 0.35, at = this.place(dy);
    change();
    this.stand(at, dy);
    this.update();
  }

  protected offset(at: Place): number { const d = this.dims[at.page - 1]; return d.top + (Math.max(at.y, d.crop.y - GAP / d.h * d.crop.h) - d.crop.y) / d.crop.h * d.h; }
  protected stand(at: Place, dy = 0): void { this.scroll.scrollTop = at.page === 1 && at.y < 0 ? 0 : this.offset(at) - dy; }

  /** What the note of this PDF says about it when the PDF is closed. */
  protected tell(): void {
    const page = this.current(), l = this.here(), path = this.file!.path;
    for (const r of Object.values(this.host.data.files ?? {})) if (r !== this.state && r.file === path) delete r.file;
    Object.assign(this.state, { file: path, pages: this.doc!.pages, label: l.as ?? (l.sure ? l.text : `pdf p ${page}`) });
  }

  private seen(at: { top: number; bottom: number } | null | undefined): boolean { return !!at && at.bottom >= 0 && at.top <= this.scroll.clientHeight; }
  protected scrolled(): void {
    if (!this.doc) return;
    Object.assign(this.state, this.place());
    this.update();
    this.tell();
    if (this.pen) {
      const at = this.under && this.where(this.under);
      if (this.held()) { if (at) this.pen.move(at); }
      else if (!this.seen(at)) { if (this.selecting?.leave()) return this.host.later(); const ends = this.selecting?.ends ?? null; this.unpick(); if (this.selecting) this.selecting.ends = ends; } else this.pen.move(at!);
    } else if (this.selecting?.gone && this.seen(this.where(this.selecting.gone))) this.selecting.back();
    this.host.later();
  }

  /** Puts the pages near you in place, takes the others away, and draws what is missing, nearest first. */
  update(): void {
    const t = this.scroll.scrollTop, h = this.scroll.clientHeight, mid = t + h / 2;
    const off = (i: number): number => { const d = this.dims[i]; return Math.max(0, d.top - mid, mid - d.top - d.h); };
    const seen = this.dims.map((_, i) => i).filter((i) => off(i) < h * 1.5).sort((a, b) => off(a) - off(b)).slice(0, this.most).map((i) => i + 1), span = this.selecting?.span();
    // What you select stands here whole, however long it is: a page that is gone has no words.
    if (span) for (let n = Math.max(1, span[0]); n <= Math.min(span[1], this.dims.length); n++) if (!seen.includes(n)) seen.push(n);
    for (const [n, p] of this.drawn) if (!seen.includes(n)) { p.drop(); this.drawn.delete(n); }
    for (const n of seen) if (!this.drawn.has(n)) { const p = this.make(n); p.place(this.dims[n - 1]); this.drawn.set(n, p); }
    void this.pump(seen);
    this.spine?.move();
    this.panel?.at(this.current(), this.spot());
  }

  /** What the drawing of a page tells about its crop. */
  protected inked(p: Sheet, ink: Ink): void {
    if (this.inks.has(p.page)) return;
    this.inks.set(p.page, ink);
    const c = this.cut && !this.state.original && !this.zoom ? cropFor(p.page, ink, this.cut) : p.crop;
    if (c.x !== p.crop.x || c.y !== p.crop.y || c.w !== p.crop.w || c.h !== p.crop.h) this.anchored(() => this.layout());
  }
  private next: number[] = [];
  /** The page that is being drawn. */
  private hand: Sheet | null = null;
  /** Whether the words of a page are still to come. */
  coming(page: number): boolean { const p = this.shown(page); return !p?.scale || (p === this.hand && !p.words().length); }
  /** What was selected is let go: only the pages near you stay. */
  settle(): void { if (this.doc && this.dims.length) this.update(); }
  private async pump(order: number[]): Promise<void> {
    this.next = order;
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        const p = this.next.map((n) => this.drawn.get(n)).find((p) => p && p.scale !== this.dims[p.page - 1].scale && !(this.pinching && p.scale));
        if (!p) return;
        this.painting = true;
        this.panel?.hold();
        this.hand = p;
        await p.draw((ink) => this.inked(p, ink));
        this.hand = null;
        this.drawHighlights();
        this.selecting?.drawn();
        this.glowing();
        if (this.search) this.drawHits();
      }
    } finally { this.pumping = this.painting = false; this.hand = null; this.panel?.draw(); }
  }

  /** Height of a small letter and width of an em in the text of your notes, in pixels. */
  protected font(): { ex: number; em: number } {
    const e = this.contentEl.createDiv({ cls: 'pdfr-font' }), r = e.getBoundingClientRect();
    e.remove();
    return { ex: r.height || 7.5, em: r.width || 16 };
  }
}

const middle = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1] ?? 0;
/** `n` pages spread over the whole, left and right ones alike. */
function some(pages: number, n: number): number[] {
  return [...new Set(Array.from({ length: Math.min(n, pages) }, (_, i) => { const p = 1 + Math.floor(i * pages / n); return Math.min(pages, p % 2 === i % 2 ? p : p + 1); }))];
}
