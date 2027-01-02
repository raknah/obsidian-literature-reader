/**
 * Export article: the note you are in becomes a Word file or a PDF, its citations set in a style you choose by looking.
 * The window is drawn in docs/design/export-article-2026-12-28. Your note is only read.
 */
import { debounce, getLinkpath, Modal, normalizePath, Notice, Platform, sanitizeHTMLToDom, Scope, setIcon, type App, type FileSystemAdapter, type TFile } from 'obsidian';
import { prepare, problems, sample, type Article, type Problem } from '../core/article.ts';
import { matching, type Style } from '../core/csl.ts';
import { SOURCE } from '../core/pdf-link.ts';
import type { Csl } from '../core/reference.ts';
import { files, paths, system } from '../shared/node.ts';
import { onThis, installLine, showThere } from '../shared/programs.ts';
import type { Adding } from './add.ts';
import type { Bibliography } from './bibliography.ts';
import type { Library } from './library.ts';
import type { Pairs } from './pair.ts';
import { CHICAGO, stylePlaces, Typesetter, type Kind } from './pandoc.ts';
import type { NoteWriter } from './write.ts';

interface Electron { shell: { openPath(p: string): Promise<string>; showItemInFolder(p: string): void }; remote: { getCurrentWindow(): object; dialog: { showSaveDialog(w: object, o: object): Promise<{ canceled: boolean; filePath?: string }> } } }
declare const require: (n: 'electron') => Electron;

/** What is remembered from one export to the next. The folder is one of this computer; where it is not, Documents. */
export interface Exported { style?: string; file?: Kind; folder?: string }
export interface Gathered { article: Article; refs: Csl[]; problems: Problem[]; sample: string; noteOf(key: string): TFile | null }

// ---- what is in the vault

export interface From { app: App; holds(path: string): boolean; /** The note of a PDF. */ noteOf(pdf: TFile): TFile | null; entries(): Record<string, unknown>[] }
const PICTURE = /^(?:png|jpe?g|gif|svg|webp|avif|bmp)$/i;

export function gather(from: From, note: TFile, text: string): Gathered {
  const { app } = from, refs = new Map<string, Csl>(), keys = new Map<string, string>(), notes = new Map<string, TFile>();
  for (const { obsidianPath, ...c } of from.entries()) { refs.set(c.id as string, c as unknown as Csl); keys.set(obsidianPath as string, c.id as string); }
  const dest = (link: string): TFile | null => app.metadataCache.getFirstLinkpathDest(getLinkpath(link), note.path);
  const article = prepare(text, {
    cite: (link) => {
      const f = dest(link), n = f && SOURCE.test(f.name) ? from.noteOf(f) : f;
      if (!n || !from.holds(n.path)) return null;
      const id = app.metadataCache.getFileCache(n)?.frontmatter?.id as unknown, key = keys.get(n.path) ?? (typeof id === 'string' && id ? id : n.basename.startsWith('@') ? n.basename.slice(1) : null);
      if (key) notes.set(key, n);
      return key;
    },
    file: (link) => { const f = dest(link); return f && PICTURE.test(f.extension) ? (app.vault.adapter as FileSystemAdapter).getFullPath(f.path) : null; },
  });
  // Written for Pandoc, a key names no note: it is the one the reference came from, or, for a stub without a title, the one named so.
  const paths = new Map([...keys].map(([path, key]) => [key, path])), named = (key: string): TFile | null => { const f = dest(`@${key}`); return f && from.holds(f.path) ? f : null; };
  const noteOf = (key: string): TFile | null => notes.get(key) ?? app.vault.getFileByPath(paths.get(key) ?? '') ?? named(key), piece = sample(article.text);
  return { article, refs: [...refs.values()], problems: problems(article.keys, refs, (k) => !!noteOf(k)), sample: piece && article.keys.length ? `${piece}\n\n#### References\n\n::: {#refs}\n:::\n` : piece, noteOf };
}

// ---- the window

export interface ExportOptions {
  /** The name of the note, and so of the file. */
  name: string;
  set: Pick<Typesetter, 'pandoc' | 'styles' | 'list' | 'take' | 'sheet' | 'says' | 'write'>;
  /** A line end in the note is one in the article, as Obsidian shows it. */
  breaks: boolean;
  saved: Exported; keep(e: Exported): void;
  read(): Promise<Gathered>;
  /** Calls back when a note has changed. Gives back what ends it. */
  watch(changed: () => void): () => void;
  fix(p: Problem, note: TFile | null): void;
  /** The system's own window. Null: you closed it. */
  ask(name: string, kind: Kind, folder?: string): Promise<string | null>;
  done(path: string, left: string[]): void;
}
const FILES: [Kind, string][] = [['docx', 'Word'], ['pdf', 'PDF']];
/** How long an arrow key rests on a style before it is set, and how many of ten thousand are listed. */
const PAUSE = 120, SHOWN = 60;
const reason = (e: unknown): string => (e as Error).message;

export class ExportWindow extends Modal {
  private o: ExportOptions;
  private now!: Gathered;
  private here: Style[] = [];
  private style: Style = CHICAGO;
  private file: Kind;
  private sheet!: HTMLElement;
  private body!: HTMLElement;
  private open_ = true;
  private busy = false;
  /** The references to check are shown. */
  private checks = false;
  private says = new Map<string, string>();
  private made = new Map<string, string>();
  private unwatch: (() => void) | null = null;
  /** While you look for a style, Esc goes back and does not close the window. */
  private keys: Scope | null = null;
  constructor(app: App, o: ExportOptions) { super(app); this.o = o; this.file = o.saved.file ?? 'docx'; }

  onOpen(): void {
    this.modalEl.addClass('pdfr-window', 'pdfr-export'); this.setTitle('Export article');
    this.unwatch = this.o.watch(() => void this.again());
    void this.start();
  }
  onClose(): void { this.open_ = false; this.leave(); window.clearTimeout(this.timer); this.unwatch?.(); this.contentEl.empty(); }

  private async start(): Promise<void> {
    const el = this.contentEl;
    try {
      if (!await this.o.set.pandoc()) { if (this.open_) this.none(); return; }
      [this.now, this.here] = await Promise.all([this.o.read(), this.o.set.styles()]);
    } catch (e) { console.error('Literature Reader', e); if (this.open_) { el.empty(); el.createEl('p', { cls: 'pdfr-wrong', text: `The article could not be read: ${reason(e)}` }); } return; }
    if (!this.open_) return;
    this.style = this.here.find((s) => s.id === this.o.saved.style) ?? this.here.find((s) => s.id === 'apa') ?? CHICAGO;
    el.empty(); this.sheet = el.createDiv({ cls: 'pdfr-sample', attr: { 'aria-label': 'Sample in this style' } }); this.body = el.createDiv();
    this.rows(); void this.set(this.style); void this.printed();
  }
  private none(): void {
    const el = this.contentEl, line = installLine('pandoc'); el.empty();
    el.createEl('p', { cls: 'pdfr-tells', text: `Pandoc makes the file, and it is not ${onThis()} yet. It is free. Install it ${line ? 'with this line in Terminal' : 'with your package manager'}, or from pandoc.org.` });
    if (line) {
      const row = el.createDiv({ cls: 'pdfr-install' }); row.createSpan({ text: line });
      const copy = row.createEl('button', { text: 'Copy' }); copy.addEventListener('click', () => { void navigator.clipboard.writeText(line).then(() => copy.setText('Copied')); });
    }
    el.createDiv({ cls: 'pdfr-foot' }).createEl('button', { cls: 'mod-cta', text: 'Look again' }).addEventListener('click', () => void this.start());
  }
  /** A note has changed: a reference may be complete now. */
  private async again(): Promise<void> {
    if (!this.now) return;
    const now = await this.o.read().catch(() => null);
    if (!now || !this.open_) return;
    this.now = now; this.made.clear();
    if (!this.keys) this.rows();
    void this.set(this.style); void this.printed();
  }

  // ---- the sheet

  private turn = 0;
  private timer = 0;
  /** The sample in this style. One that is not here only dims what is there. */
  private async set(s: Style): Promise<void> {
    const mine = ++this.turn, { sheet } = this;
    if (!this.here.some((h) => h.id === s.id)) { sheet.addClass('is-waiting'); return; }
    if (!this.now.sample) { sheet.empty(); sheet.createEl('p', { cls: 'pdfr-tells', text: 'This note has no text yet.' }); return; }
    let html = this.made.get(s.id);
    if (html === undefined) {
      sheet.addClass('is-waiting');
      try { html = await this.o.set.sheet(this.now.sample, this.now.refs, s.id, this.o.breaks); this.made.set(s.id, html); } catch (e) { if (mine === this.turn && this.open_) { sheet.empty(); sheet.removeClass('is-waiting'); sheet.createEl('p', { cls: 'pdfr-tells', text: `The article cannot be shown in this style: ${reason(e)}` }); } return; }
    }
    if (mine !== this.turn || !this.open_) return;
    const first = !sheet.children.length;
    sheet.empty(); sheet.removeClass('is-waiting'); sheet.removeClass('is-new'); sheet.appendChild(sanitizeHTMLToDom(html));
    if (!first) sheet.win.requestAnimationFrame(() => sheet.addClass('is-new'));
  }
  private soon(s: Style): void { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.set(s), PAUSE); }
  /** What the citations to check look like in this style. */
  private async printed(): Promise<void> {
    const { now, style } = this, keys = now.problems.filter((p) => p.shows).map((p) => p.key);
    const says = keys.length ? await this.o.set.says(keys, now.refs, style.id).catch(() => new Map<string, string>()) : new Map<string, string>();
    if (!this.open_ || now !== this.now || style !== this.style) return;
    this.says = says;
    if (this.checks && !this.keys) this.rows();
  }

  // ---- the rows

  private rows(wrong = ''): void {
    const b = this.body, { problems: bad, article } = this.now, n = article.keys.length; b.empty();
    if (!bad.length) this.checks = false;
    const row = (name: string): HTMLElement => { const r = b.createDiv({ cls: 'pdfr-field' }); r.createSpan({ text: name }); return r; };
    const value = (r: HTMLElement, cls: string, text: string): HTMLElement => { const v = r.createEl('button', { cls: `pdfr-opens ${cls}` }); v.createSpan({ text }); setIcon(v.createSpan({ cls: 'pdfr-chevron' }), 'chevron-down'); return v; };
    const style = value(row('Style'), 'pdfr-style', this.style.title); style.setAttr('aria-label', `Style: ${this.style.title}`); style.addEventListener('click', () => this.pick());
    const files = row('File').createDiv({ cls: 'pdfr-files', attr: { role: 'radiogroup', 'aria-label': 'File' } });
    for (const [kind, text] of FILES) files.createEl('button', { text, attr: { role: 'radio', 'aria-checked': String(kind === this.file) } }).addEventListener('click', () => { this.file = kind; this.rows(); this.body.querySelectorAll<HTMLElement>('.pdfr-files button')[FILES.findIndex((f) => f[0] === kind)]?.focus(); });
    const refs = row('References');
    if (bad.length) {
      const v = value(refs, 'pdfr-refs-row', `${n} cited, ${bad.length} to check`); v.setAttr('aria-expanded', String(this.checks));
      v.addEventListener('click', () => { this.checks = !this.checks; this.rows(); this.body.querySelector<HTMLElement>('.pdfr-refs-row')?.focus(); });
    } else refs.createSpan({ cls: 'pdfr-plain', text: n ? `${n} cited, all complete` : 'None cited' });
    if (this.checks) {
      const list = b.createDiv({ cls: 'pdfr-checks' });
      for (const p of bad) {
        const c = list.createDiv({ cls: 'pdfr-check' }), t = c.createDiv(), seen = p.shows ? this.says.get(p.key) : undefined;
        t.createEl('b', { text: p.title }); t.createEl('small', { text: seen ? `${p.why} Prints as ${seen}.` : p.why });
        c.createEl('button', { text: p.find ? 'Find it' : 'Edit' }).addEventListener('click', () => this.o.fix(p, this.now.noteOf(p.key)));
      }
    }
    this.sheet.toggleClass('is-short', this.checks);
    if (wrong) b.createEl('p', { cls: 'pdfr-wrong', text: wrong, attr: { role: 'alert' } });
    const go = b.createDiv({ cls: 'pdfr-foot' }).createEl('button', { cls: 'mod-cta', text: this.busy ? 'Exporting' : 'Export' });
    go.disabled = this.busy; go.addEventListener('click', () => void this.export());
  }
  private async export(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { now, style, file } = this;
    let wrong = '';
    try {
      const to = await this.o.ask(this.o.name, file, this.o.saved.folder);
      if (to) {
        if (this.open_) this.rows();
        await this.o.set.write(now.article, now.refs, style.id, this.o.breaks, file, to);
        this.o.keep({ style: style.id, file, folder: apart(to)[0] });
        this.close(); this.o.done(to, now.article.left);
        return;
      }
    } catch (e) { console.error('Literature Reader', e); wrong = `The article could not be exported: ${reason(e)}`; } finally { this.busy = false; }
    if (this.open_) this.rows(wrong); else if (wrong) new Notice(wrong, 10000);
  }

  // ---- choosing a style

  private leave(): void { if (this.keys) { this.app.keymap.popScope(this.keys); this.keys = null; } }
  /** The rows give way to a search; the sheet stays and shows the style you are on. */
  private pick(): void {
    const b = this.body; b.empty(); this.checks = false; this.sheet.removeClass('is-short');
    const f = b.createEl('input', { type: 'text', cls: 'pdfr-style-find', attr: { placeholder: 'Journal, publisher or style', 'aria-label': 'Find a style', spellcheck: 'false', autocomplete: 'off' } });
    const list = b.createDiv({ cls: 'pdfr-styles', attr: { role: 'listbox', 'aria-label': 'Styles' } }), here = new Set(this.here.map((s) => s.id));
    let all = this.here, shown: Style[] = [], at = Math.max(0, this.here.findIndex((s) => s.id === this.style.id)), say = '', taking = false;
    const back = (): void => { this.leave(); this.rows(); this.soon(this.style); void this.printed(); this.body.querySelector<HTMLElement>('.pdfr-style')?.focus(); };
    const mark = (): void => { list.querySelectorAll('button').forEach((x, i) => { x.toggleClass('is-at', i === at); x.setAttr('aria-selected', String(i === at)); if (i === at) x.scrollIntoView({ block: 'nearest' }); }); if (shown[at]) this.soon(shown[at]); };
    const draw = (): void => {
      // What is here comes first.
      const hits = matching(all, f.value); shown = [...hits.filter((s) => here.has(s.id)), ...hits.filter((s) => !here.has(s.id))].slice(0, SHOWN); at = Math.max(0, Math.min(at, shown.length - 1)); list.empty();
      shown.forEach((s, i) => {
        const r = list.createEl('button', { attr: { role: 'option', tabindex: '-1' } }); r.createSpan({ text: s.title }); if (!here.has(s.id)) r.createEl('small', { text: 'Downloads' });
        r.addEventListener('click', () => void take(s)); r.addEventListener('mousemove', () => { if (at !== i) { at = i; mark(); } });
      });
      if (!shown.length && all.length > this.here.length) list.createEl('p', { text: 'No style has this name. Try the journal or the publisher.' });
      if (say) list.createEl('p', { text: say, attr: { role: 'status' } });
      mark();
    };
    const take = async (s: Style | undefined): Promise<void> => {
      if (!s || taking) return;
      taking = true;
      try {
        if (!here.has(s.id)) { list.empty(); list.createEl('p', { text: `Downloading ${s.title}`, attr: { role: 'status' } }); await this.o.set.take(s); this.here = [...this.here, s]; }
        if (!this.open_ || !this.keys) return;
        this.style = s; back();
      } catch (e) { say = reason(e); if (this.open_ && this.keys) draw(); } finally { taking = false; }
    };
    this.keys = new Scope(this.scope); this.keys.register([], 'Escape', () => { back(); return false; }); this.app.keymap.pushScope(this.keys);
    f.addEventListener('input', () => { at = 0; say = ''; draw(); });
    f.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step && shown.length) { e.preventDefault(); at = (at + step + shown.length) % shown.length; mark(); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void take(shown[at]); }
    });
    draw(); f.focus();
    const mine = this.keys, came = (): void => { if (this.open_ && this.keys === mine && !taking) draw(); };
    this.o.set.list().then((more) => { all = [...this.here, ...more.filter((s) => !here.has(s.id))]; came(); }, () => { say = `The other styles cannot be reached. These are ${onThis()}.`; came(); });
  }
}

/** The folder and the name of a file you chose. The top of a disk keeps its slash: without it, `C:` is another folder. */
function apart(path: string): [string, string] {
  const at = Math.max(path.lastIndexOf('/'), Platform.isWin ? path.lastIndexOf('\\') : -1), folder = path.slice(0, at);
  return [!folder || /^[a-z]:$/i.test(folder) ? path.slice(0, at + 1) : folder, path.slice(at + 1)];
}
/** The notice afterwards. */
export function said(path: string, left: string[], open: () => void, show: () => void): DocumentFragment {
  const [folder, name] = apart(path);
  return createFragment((f) => {
    const el = f.createDiv({ cls: 'pdfr-exported' });
    el.createEl('b', { text: 'Exported' }); el.createEl('small', { text: `${name}, in ${apart(folder)[1] || folder}` });
    if (left.length) el.createEl('small', { text: `Left out: ${[...new Set(left)].join(', ')}` });
    const b = el.createDiv(); b.createEl('button', { text: 'Open' }).addEventListener('click', open); b.createEl('button', { text: showThere() }).addEventListener('click', show);
  });
}

// ---- all of it together

export interface Parts { library: Library; pairs: Pairs; bibliography: Bibliography; writer: NoteWriter; adding: Adding; saved(): Exported; keep(e: Exported): void }

export class Exporting {
  private app: App;
  private p: Parts;
  private set_: Typesetter | null = null;
  constructor(app: App, p: Parts) { this.app = app; this.p = p; }
  /** Made when it is first needed: nothing of this slows the start. */
  private get set(): Typesetter { return (this.set_ ??= new Typesetter(stylePlaces((this.app.vault.adapter as FileSystemAdapter).getBasePath()))); }

  open(note: TFile): void {
    const { app, p } = this, { shell, remote } = require('electron');
    const read = async (): Promise<Gathered> => { const refs = p.pairs.refs(); return gather({ app, holds: (path) => p.library.holds(path), noteOf: (pdf) => p.pairs.noteOf(pdf, refs), entries: () => p.bibliography.entries() }, note, await p.writer.text(note)); };
    new ExportWindow(app, {
      name: note.basename, set: this.set, read, saved: p.saved(), keep: (e) => p.keep(e),
      breaks: (app.vault as unknown as { getConfig?(k: string): unknown }).getConfig?.('strictLineBreaks') !== true,
      watch: (changed) => { const soon = debounce(changed, 300, true), ref = app.metadataCache.on('changed', soon); return () => { soon.cancel(); app.metadataCache.offref(ref); }; },
      fix: (x, at) => { if (x.find) p.adding.cited(x.key, at); else if (at) p.adding.edit(at); },
      ask: async (name, kind, folder) => {
        const { join } = paths(), dir = folder && files().existsSync(folder) ? folder : join(system().homedir(), 'Documents');
        const r = await remote.dialog.showSaveDialog(remote.getCurrentWindow(), { title: 'Export article', defaultPath: join(dir, `${normalizePath(name)}.${kind}`), filters: [{ name: kind === 'pdf' ? 'PDF' : 'Word', extensions: [kind] }] });
        return r.canceled || !r.filePath ? null : r.filePath;
      },
      done: (path, left) => { new Notice(said(path, left, () => void shell.openPath(path), () => shell.showItemInFolder(path)), 12000); },
    }).open();
  }
}
