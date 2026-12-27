/** `bibliography.json`, made from the notes: your Reference List plugin and pandoc read it. */
import { Notice, type App } from 'obsidian';
import { keyed } from '../core/reference.ts';
import type { Library } from './library.ts';

export class Bibliography {
  private app: App;
  private library: Library;
  private path: () => string;
  private run: Promise<void> = Promise.resolve();
  constructor(app: App, library: Library, path: () => string) { this.app = app; this.library = library; this.path = path; }

  /** Every note with a title and a key in the two folders, and your books from before keys. */
  entries(): Record<string, unknown>[] {
    const by = new Map<string, Record<string, unknown>>(), later: Record<string, unknown>[] = [];
    for (const f of [...this.app.vault.getMarkdownFiles()].sort((a, b) => (a.path < b.path ? -1 : 1))) {
      const p = this.library.holds(f.path) ? this.app.metadataCache.getFileCache(f)?.frontmatter : null, c = p && keyed(p);
      if (!c) continue;
      if (!p!.id) later.push({ ...c, obsidianPath: f.path }); else if (!by.has(c.id!)) by.set(c.id!, { ...c, obsidianPath: f.path });
    }
    // A key you have written comes before one that is only worked out.
    for (const c of later) { let id = c.id as string; for (let i = 1; by.has(id); i++) id = `${c.id as string}${String.fromCharCode(97 + i)}`; by.set(id, { ...c, id }); }
    return [...by.values()].sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
  }
  /** Writes the file if something in it has changed. One after the other. */
  update(): Promise<void> { return (this.run = this.run.then(() => this.write()).catch((e) => { console.error('Literature Reader', e); })); }
  private async write(): Promise<void> {
    const path = this.path().trim(), all = this.entries(), disk = this.app.vault.adapter;
    // With no notes read yet there is nothing to say, and nothing is taken away.
    if (!path || !all.length) return;
    const text = `${JSON.stringify(all, null, 2)}\n`;
    if (await this.library.there(path)) { if (await disk.read(path) === text) return; } else await this.library.folderFor(path.split('/').slice(0, -1).join('/'));
    await disk.write(path, text);
  }
  async now(): Promise<void> { if (!this.path().trim()) { new Notice('No file is set for the bibliography.'); return; } await this.update(); const n = this.entries().length; new Notice(n ? `${n} ${n === 1 ? 'reference' : 'references'} in ${this.path()}.` : 'No note has a key and a title yet.'); }
}
