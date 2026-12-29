/** After `[@` and a letter: your references. Enter puts in the link you use, so the note opens from it. */
import { EditorSuggest, type App, type Editor, type EditorPosition, type EditorSuggestContext, type EditorSuggestTriggerInfo } from 'obsidian';
import { suggested, type Suggested } from '../core/cite.ts';
import type { Csl } from '../core/reference.ts';

export class CiteSuggest extends EditorSuggest<Suggested> {
  private refs: () => Record<string, unknown>[];
  private on: () => boolean;
  /** Read once for each citation you begin. */
  private all: Record<string, unknown>[] = [];
  constructor(app: App, refs: () => Record<string, unknown>[], on: () => boolean) { super(app); this.refs = refs; this.on = on; }

  onTrigger(at: EditorPosition, ed: Editor): EditorSuggestTriggerInfo | null {
    const m = /(?:^|[^[])(\[@([^\s@[\]|;][^@[\]|;]*))$/.exec(ed.getLine(at.line).slice(0, at.ch));
    if (!m || !this.on()) return null;
    if (!this.context) this.all = this.refs();
    return { start: { line: at.line, ch: at.ch - m[1].length }, end: at, query: m[2] };
  }
  getSuggestions(c: EditorSuggestContext): Suggested[] { if (!this.all.length) this.all = this.refs(); return suggested(this.all as unknown as Csl[], c.query); }
  renderSuggestion(s: Suggested, el: HTMLElement): void { el.addClass('pdfr-cite'); el.createEl('b', { text: s.title }); el.createEl('small', { text: s.small || s.key }); }
  selectSuggestion(s: Suggested): void {
    const c = this.context; if (!c) return;
    const path = String(this.all.find((r) => r.id === s.key)?.obsidianPath ?? ''), note = this.app.vault.getFileByPath(path), link = note ? this.app.metadataCache.fileToLinktext(note, c.file.path, true) : `@${s.key}`;
    // A note named by its title: its key is the alias, and so it is read as a citation.
    const text = link.split('/').pop() === `@${s.key}` ? `[[${link}]]` : `[[${link}|@${s.key}]]`, end = { ...c.end };
    // The bracket Obsidian closed by itself.
    if (c.editor.getLine(end.line)[end.ch] === ']') end.ch++;
    c.editor.replaceRange(text, c.start, end);
    c.editor.setCursor({ line: c.start.line, ch: c.start.ch + text.length });
    this.close();
  }
}
