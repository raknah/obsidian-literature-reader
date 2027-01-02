// A vault in memory with open notes, for tests/pdf-write and pdf-add. It behaves as Obsidian does where the reader leans
// on it: links resolve by name or path, a rename keeps the file object, an open editor is ahead of the file.
import type { Kind } from '../src/core/note-make.ts';
import { doc, obsidian, page, TFile } from './adapter.ts';

/** The tests are written for the layout the reader had before its defaults became neutral: its places and kinds, as saved settings. */
const of = (id: string, name: string, folder: string, file: string, type: string, ask: string[]): Kind => ({ id, name, folder, template: `useful/templates/${file}.md`, type: `[[${type}]]`, ask });
export const HIS_SETTINGS = {
  folder: '01 library/literature', files: 'files/papers', books: '01 library/books', covers: 'files/books', bibliography: 'files/papers/bibliography.json',
  body: '## Notes\n\n### Problem Statement\n\n### Methodology\n\n### Key Ideas\n\n### Reflection',
  quoted: 'useful/templates/note-quoted-source.md',
  kinds: [
    of('tag', 'Tag', '01 library/tags', 'note-tag', 'tags', ['tags']),
    of('idea', 'Idea', '03 ideas', 'note-idea', 'ideas', ['tags']),
    of('concept', 'Concept', '01 library', 'note-concept', 'concepts', ['tags']),
    of('book', 'Book', '01 library/books', 'note-book-to-read', 'books', ['author(s)', 'tags']),
    of('entity', 'Entity', '01 library/entities', 'note-entity', 'entities', ['kind', 'role', 'tradition']),
    of('chapter', 'Chapter', '01 library', 'note-chapter', 'chapters', ['tags']),
  ],
};
export const HIS_KINDS = HIS_SETTINGS.kinds;
export const his = (): { settings: typeof HIS_SETTINGS } => ({ settings: structuredClone(HIS_SETTINGS) });

export class Editor {
  text: string; at = 0; /** Where what you marked begins; -1: nothing is marked. */ from = -1; done: { text: string; at: number }[] = []; view: any; app: any;
  constructor(text: string) { this.text = text; }
  getValue() { return this.text; }
  offsetToPos(o: number) { const l = this.text.slice(0, o).split('\n'); return { line: l.length - 1, ch: l.at(-1)!.length }; }
  posToOffset(p: { line: number; ch: number }) { return this.text.split('\n').slice(0, p.line).reduce((n, l) => n + l.length + 1, 0) + p.ch; }
  getCursor(end?: string) { return this.offsetToPos(end === 'from' && this.from >= 0 ? this.from : this.at); }
  setCursor(p: { line: number; ch: number }) { this.at = this.posToOffset(p); }
  transaction(t: { changes: { from: any; to: any; text: string }[] }) {
    this.done.push({ text: this.text, at: this.at });
    const c = t.changes.map((x) => ({ from: this.posToOffset(x.from), to: this.posToOffset(x.to), text: x.text })).sort((a, b) => b.from - a.from);
    for (const x of c) this.text = this.text.slice(0, x.from) + x.text + this.text.slice(x.to);
    this.app.fire('editor-change');
  }
  undo() { const d = this.done.pop()!; this.text = d.text; this.at = d.at; this.app.fire('editor-change'); }
  scrollIntoView() {} focus() { this.view.focused = true; }
  /** You are typing in it. */
  typing = false; hasFocus() { return this.typing; }
}

export function vault(files: Record<string, string>) {
  const all = new Map<string, { file: TFile; text: string; bytes?: ArrayBuffer }>(), on: Record<string, ((...a: any[]) => void)[]> = {}, leaves: any[] = [], root = {}, made: string[] = [];
  for (const [p, text] of Object.entries(files)) all.set(p, { file: new TFile(p), text });
  const entry = (f: TFile) => [...all.values()].find((e) => e.file === f)!;
  const dest = (link: string, _from = ''): TFile | null => {
    const l = link.split('#')[0].split('|')[0], hit = [...all.values()].filter((e) => e.file.path === l || e.file.path === `${l}.md` || e.file.name === l || e.file.name === `${l}.md`);
    return hit[0]?.file ?? null;
  };
  const front = (text: string): Record<string, any> | undefined => {
    const m = /^---\n([\s\S]*?)\n---/.exec(text); if (!m) return undefined;
    const all = m[1].split('\n'), listed = (n: number): string[] => { const out: string[] = []; for (let k = n + 1; /^\s*- /.test(all[k] ?? ''); k++) out.push(all[k].replace(/^\s*- /, '').trim().replace(/^"|"$/g, '')); return out; };
    return Object.fromEntries(all.flatMap((l, n) => { if (!/^[\w()-]+:/.test(l)) return []; const i = l.indexOf(':'), v = l.slice(i + 1).trim().replace(/^"|"$/g, ''), items = v ? [] : listed(n); return [[l.slice(0, i), items.length ? items : /^\[[^[]/.test(v) ? v.slice(1, -1).split(', ').map((x) => x.replace(/^"|"$/g, '')) : v]]; }));
  };
  const app: any = {
    views: {}, plugins: { plugins: {} }, all, leaves, made,
    fire(e: string, ...a: any[]) { for (const f of on[e] ?? []) f(...a); },
    vault: {
      on: (e: string, f: any) => { (on[e] ??= []).push(f); return {}; },
      getMarkdownFiles: () => [...all.values()].map((e) => e.file).filter((f) => f.extension === 'md'), getFiles: () => [...all.values()].map((e) => e.file),
      getAbstractFileByPath: (p: string) => all.get(p)?.file ?? null, getFileByPath: (p: string) => all.get(p)?.file ?? null,
      cachedRead: async (f: TFile) => entry(f).text, read: async (f: TFile) => entry(f).text,
      process: async (f: TFile, fn: (t: string) => string) => { const e = entry(f); e.text = fn(e.text); app.fire('changed', f); return e.text; },
      create: async (p: string, text: string) => { if (all.has(p)) throw new Error('File already exists.'); const file = new TFile(p); all.set(p, { file, text }); app.fire('changed', file); return file; },
      createFolder: async () => {}, readBinary: async (f: TFile) => entry(f).bytes ?? new ArrayBuffer(1),
      createBinary: async (p: string, d: ArrayBuffer) => { if (all.has(p)) throw new Error('File already exists.'); const file = new TFile(p); file.stat.size = d.byteLength; all.set(p, { file, text: `${d.byteLength} bytes`, bytes: d }); made.push(p); return file; },
      appendBinary: async (f: TFile, d: ArrayBuffer) => { const e = entry(f), a = new Uint8Array(e.bytes!.byteLength + d.byteLength); a.set(new Uint8Array(e.bytes!)); a.set(new Uint8Array(d), e.bytes!.byteLength); e.bytes = a.buffer; f.stat.size = a.length; e.text = `${a.length} bytes`; },
      delete: async (f: TFile) => { all.delete(f.path); },
      adapter: { exists: async (p: string) => all.has(p) },
      rename: (f: TFile, to: string) => { const e = entry(f); all.delete(f.path); const old = f.path; const { stat } = f; Object.assign(f, new TFile(to), { stat }); all.set(to, e); app.fire('rename', f, old); },
    },
    fileManager: {
      renameFile: async (f: TFile, to: string) => { const old = f.name; if (all.has(to)) throw new Error('exists'); app.vault.rename(f, to); for (const e of all.values()) e.text = e.text.replaceAll(`[[${old}`, `[[${f.name}`); for (const l of leaves) if (l.view.editor) l.view.editor.text = l.view.editor.text.replaceAll(`[[${old}`, `[[${f.name}`); },
      processFrontMatter: async (f: TFile, fn: (o: any) => void) => {
        const e = entry(f), m = /^---\n[\s\S]*?\n---\n?/.exec(e.text), o = front(e.text) ?? {}, had = JSON.stringify(o); fn(o); if (JSON.stringify(o) === had) return;
        e.text = `---\n${Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v === '' ? '' : `"${v}"`}`).join('\n')}\n---\n${m ? e.text.slice(m[0].length) : e.text}`;
        for (const l of leaves) if (l.view.file === f && l.view.editor) l.view.editor.text = e.text; app.fire('changed', f);
      },
      getNewFileParent: () => ({ path: '/' }), getAvailablePathForAttachment: async (n: string) => { let p = `files/${n}`; for (let i = 1; all.has(p); i++) p = `files/${n.replace(/(\.\w+)$/, ` ${i}$1`)}`; return p; },
    },
    metadataCache: {
      on: (e: string, f: any) => { (on[e] ??= []).push(f); return {}; }, getFirstLinkpathDest: dest, fileToLinktext: (f: TFile) => (f.extension === 'md' ? f.name.slice(0, -3) : f.name),
      get resolvedLinks() { return Object.fromEntries([...all.values()].map((e) => [e.file.path, Object.fromEntries([...e.text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => dest(m[1])).filter(Boolean).map((f) => [f!.path, 1]))])); },
      getFileCache: (f: TFile) => {
        const text = entry(f).text, end = /^---\n[\s\S]*?\n---/.exec(text)?.[0].length ?? 0, frontmatter = front(text), links = (t: string) => [...t.matchAll(/(?<!!)\[\[([^\]]+)\]\]/g)].map((m) => ({ link: m[1].split('|')[0] }));
        return { frontmatter, headings: [...text.matchAll(/^(#{1,6}) (.*)$/gm)].map((m) => ({ level: m[1].length, heading: m[2] })), links: links(text.slice(end)), frontmatterLinks: Object.entries(frontmatter ?? {}).flatMap(([k, v]) => [v].flat().flatMap((x: any, i: number) => links(String(x)).map((l) => ({ ...l, key: Array.isArray(v) ? `${k}.${i}` : k })))) };
      },
    },
    workspace: {
      rootSplit: root, layoutReady: true, getMostRecentLeaf: () => app.active, getLeaf: () => leaf(), on: (e: string, f: any) => { (on[e] ??= []).push(f); return {}; },
      getLeavesOfType: (t: string) => leaves.filter((l) => l.view.type === t), iterateAllLeaves: (f: any) => leaves.forEach((l) => { f(l); }),
      revealLeaf: async (l: any) => { l.shown = true; app.revealed = l; }, setActiveLeaf: (l: any) => { app.active = l; },
      createLeafInParent: (parent: any) => { const l = leaf(); app.tab = { parent, leaf: l }; return l; },
      createLeafBySplit: (from: any, _d: string, before: boolean) => { const l = leaf(); app.split = { from, before, leaf: l }; return l; },
    },
  };
  function leaf(): any {
    const l: any = { app, view: { type: 'empty' }, shown: true, parent: { dimension: 0, setDimension(n: number) { this.dimension = n; }, parent: { children: [1, 2] } }, getRoot: () => root, detach: () => { leaves.splice(leaves.indexOf(l), 1); void l.view.onClose?.(); }, setViewState: async (st: any) => { l.view = app.views[st.type](l); l.view.type = st.type; await l.view.onOpen(); await l.view.setState(st.state, {}); }, getViewState: () => ({ type: l.view.type, state: { file: l.view.file?.path, pdf: l.view.getState?.()?.pdf } }),
      openFile: async (f: TFile, o: any) => { l.opened = o; if (f.extension === 'md') fill(l, f, 'source'); else { l.view = { type: obsidian.Platform.isMobile ? 'pdf' : 'literature-reader', file: f, leaf: l, doc: {}, aim() {}, setHighlights() {}, setCalled(n: string) { this.called = n; } }; await app.onPdf?.(l.view); } app.fire('open', l); } };
    leaves.push(l); return l;
  }
  function fill(l: any, f: TFile, mode: string): any {
    const kept = leaves.find((x) => x.view.file === f && x.view.editor)?.view.editor; const editor = new Editor(kept?.text ?? entry(f).text); editor.app = app;
    const v: any = l.view = { type: 'markdown', file: f, leaf: l, editor, contentEl: page(), containerEl: { ownerDocument: doc, isShown: () => l.shown, getBoundingClientRect: () => ({ left: 0, right: 0, width: 0 }) }, getMode: () => mode, saves: 0, async save() { v.saves++; entry(f).text = editor.text; }, focused: false, previewMode: { applyScroll() {} } };
    editor.view = v; v.content = v.contentEl.createDiv({ cls: 'cm-content' });
    return v;
  }
  /** Opens a note in a tab of its own. */
  app.show = (path: string, mode = 'source'): any => fill(leaf(), all.get(path)!.file, mode);
  app.file = (p: string): TFile => all.get(p)!.file; app.text = (p: string): string => all.get(p)!.text;
  return app;
}
