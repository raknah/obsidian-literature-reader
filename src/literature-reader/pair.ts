/** The PDF and its note, side by side: which note, where it opens, and links from the note back into the PDF. */
import { getLinkpath, Platform, type App, type TFile, type WorkspaceLeaf } from 'obsidian';
import { claims, noteOf, type NoteRef } from '../core/pdf-pair.ts';
import { SOURCE } from '../core/pdf-link.ts';
import { VIEWS } from './view.ts';

/** What stands around a tab; not documented. */
interface Around { parent?: { children?: unknown[] }; setDimension?(n: number): void }

/** The PDF is a little wider than the note. */
const WIDE = 58;

export class Pairs {
  private app: App;
  private side: () => 'right' | 'left';
  private folder: () => string;
  /** The tab a note stands in, for each PDF tab, and which note; `from`: you came from there to this PDF. */
  private beside = new WeakMap<WorkspaceLeaf, { leaf: WorkspaceLeaf; note: TFile; from?: TFile }>();

  /** Pairs made just now: Obsidian reads a new note a moment later. */
  told = new Map<TFile, TFile>();
  /** Where several notes name the same PDF: the one you said it is, by paths. */
  chosen: Record<string, string> = {};

  /** `folder`: where literature notes are, named `@key` like their PDF. */
  constructor(app: App, side: () => 'right' | 'left', folder: () => string) { this.app = app; this.side = side; this.folder = folder; }

  /** What the vault knows of every note. */
  refs(): NoteRef[] {
    const cache = this.app.metadataCache, list = (v: unknown): string[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String);
    return this.app.vault.getMarkdownFiles().map((f) => {
      const p: Record<string, unknown> = cache.getFileCache(f)?.frontmatter ?? {}, own = list(p.pdf).find(Boolean) ?? list(p.epub).find(Boolean) ?? list(p.tape)[0];
      return {
        path: f.path, pdf: own ? cache.getFirstLinkpathDest(getLinkpath(own.replace(/^\[\[|\]\]$/g, '').split('|')[0]), f.path)?.path ?? null : null,
        kinds: [...list(p.type), ...list(p.tags)].map((k) => k.replace(/^#/, '')), links: Object.keys(cache.resolvedLinks[f.path] ?? {}),
        ids: [p.DOI, p.doi, p.ISBN, p.isbn, p.URL, p.url].flatMap(list),
      };
    });
  }
  noteOf(pdf: TFile, refs = this.refs()): TFile | null {
    const p = noteOf(pdf.path, refs, this.folder() || null);
    const told = this.told.get(pdf), said = this.chosen[pdf.path];
    return p ? this.file(p) : said && this.claims(pdf, refs).some((f) => f.path === said) ? this.file(said) : told && this.file(told.path) === told ? told : null;
  }
  /** The notes that all say this is their PDF, if there are several. */
  claims(pdf: TFile, refs = this.refs()): TFile[] { return claims(pdf.path, refs).map((p) => this.file(p)!); }
  /** The PDF whose note this is. */
  pdfOf(note: TFile): TFile | null {
    const refs = this.refs(), me = refs.find((r) => r.path === note.path);
    for (const p of [me?.pdf, ...(me?.links ?? [])]) { const f = p && SOURCE.test(p) ? this.file(p) : null; if (f && this.noteOf(f, refs) === note) return f; }
    return null;
  }
  private file(path: string): TFile | null { return this.app.vault.getFileByPath(path); }

  /** Tabs that show a file, loaded or not. */
  showing(type: string | string[], file: TFile): WorkspaceLeaf[] { return [type].flat().flatMap((t) => this.app.workspace.getLeavesOfType(t)).filter((l) => l.getViewState().state?.file === file.path); }

  private readers(): WorkspaceLeaf[] { return VIEWS.flatMap((t) => this.app.workspace.getLeavesOfType(t)); }

  /** The note beside its PDF. You stay in the PDF. */
  async open(pdf: WorkspaceLeaf, note: TFile): Promise<void> {
    const there = this.showing('markdown', note).find((l) => l.parent !== pdf.parent);
    if (there) { this.beside.set(pdf, { leaf: there, note }); await this.app.workspace.revealLeaf(there); return; }
    const leaf = this.place(pdf, (pdf.view as { file?: TFile }).file);
    if (!leaf) return;
    this.beside.set(pdf, { leaf, note });
    await leaf.openFile(note, { active: false });
  }

  /** Any note you ask to see. One that is not the PDF's own gets a tab for itself and leaves the others. */
  async show(pdf: WorkspaceLeaf, note: TFile, state?: { mode: 'source' }): Promise<void> {
    const file = (pdf.view as { file?: TFile }).file;
    if (this.showing('markdown', note).some((l) => l.parent !== pdf.parent) || (file && this.noteOf(file) === note)) { const kept = this.beside.get(pdf); await this.open(pdf, note); if (kept && kept.note !== note) this.beside.set(pdf, kept); return; }
    const leaf = this.place(pdf, file, true)!;
    await leaf.openFile(note, { active: false, ...(state ? { state } : {}) });
    await this.app.workspace.revealLeaf(leaf);
  }

  /** The tab for what belongs beside a PDF; null when you came from a note that is to stay. `own`: a tab of its own. */
  place(pdf: WorkspaceLeaf, file: TFile | undefined, own = false): WorkspaceLeaf | null {
    const ws = this.app.workspace, notes = ws.getLeavesOfType('markdown'), last = this.beside.get(pdf);
    if (last && notes.includes(last.leaf)) {
      const same = last.leaf.getViewState().state?.file === last.note.path;
      // You came from another note: it stays, and nothing else opens.
      if (!own && same && last.from && last.from === file) return null;
      // The tab of the last pair, if it still shows that note; whatever you put there yourself stays, and this gets a tab beside it.
      return !own && same && !last.from ? last.leaf : ws.createLeafInParent(last.leaf.parent, -1);
    }
    // Another PDF in the same pane has its note beside it already: no third pane.
    const near = this.readers().filter((l) => l !== pdf && l.parent === pdf.parent).map((l) => this.beside.get(l)?.leaf).find((l) => l && l.parent !== pdf.parent && notes.includes(l));
    return near ? ws.createLeafInParent(near.parent, -1) : this.split(pdf, this.side() === 'left', false);
  }

  /** A new pane beside another, the PDF the wider of the two. */
  split(from: WorkspaceLeaf, before: boolean, pdf: boolean): WorkspaceLeaf {
    const leaf = this.app.workspace.createLeafBySplit(from, 'vertical', before), a = (pdf ? leaf : from).parent as unknown as Around | undefined, b = (pdf ? from : leaf).parent as unknown as Around | undefined;
    if (a?.parent?.children?.length === 2 && a.setDimension && b?.setDimension) { a.setDimension(WIDE); b.setDimension(100 - WIDE); }
    return leaf;
  }

  /** The PDF beside a note, at a place in it. */
  async read(pdf: TFile, note: WorkspaceLeaf | null, subpath = ''): Promise<void> {
    const ws = this.app.workspace, there = this.showing(VIEWS, pdf)[0], eState = { subpath };
    // On a phone in Obsidian's viewer, in the note's place: back leads to the note again.
    if (Platform.isMobile) { await ws.getLeaf(false).openFile(pdf, { active: true, eState }); return; }
    if (there) {
      await ws.revealLeaf(there);
      ws.setActiveLeaf(there, { focus: true });
      if (subpath) there.view.setEphemeralState(eState);
      return;
    }
    const other = note && this.readers().find((l) => this.beside.get(l)?.leaf === note), leaf = other || (note ? this.split(note, this.side() === 'right', true) : this.tab());
    if (note) { const f = (note.view as { file?: TFile }).file; if (f) this.beside.set(leaf, { leaf: note, note: f, from: pdf }); }
    await leaf.openFile(pdf, { active: true, eState });
  }

  /** Where the PDFs are; else the empty tab you are in, or a new one. */
  private tab(): WorkspaceLeaf {
    const ws = this.app.workspace, now = ws.getMostRecentLeaf(), other = this.readers().find((l) => l.getRoot() === ws.rootSplit);
    if (other) return ws.createLeafInParent(other.parent, -1);
    return now?.getViewState().type === 'empty' ? now : ws.getLeaf('tab');
  }

  /** A click on a link in a note: true if it led to a PDF and was followed here. The note stays where it is. */
  async follow(link: string, source: string, from: WorkspaceLeaf | null): Promise<boolean> {
    const pdf = this.target(link, source);
    if (!pdf) return false;
    const i = link.indexOf('#');
    await this.read(pdf, from, i < 0 ? '' : link.slice(i).split('|')[0]);
    return true;
  }
  target(link: string, source: string): TFile | null {
    const f = this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), source);
    return f && SOURCE.test(f.name) ? f : null;
  }
}
