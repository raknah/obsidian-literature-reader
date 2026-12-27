/** The pointer on a page number: only the passage it is about, not the whole PDF. */
import type { EditorView } from '@codemirror/view';
import type { App, MarkdownView, TFile } from 'obsidian';
import { parseLink, type PdfLink } from '../core/pdf-link.ts';
import { refsIn } from '../core/pdf-move.ts';
import type { Comments } from './comments.ts';

const WAIT = 250, STAY = 220, GAP = 6, EDGE = 12;
interface Place { el: HTMLElement; view: MarkdownView; note: TFile; link: PdfLink; target: string; at: number }

export class Peek {
  private app: App;
  private comments: Comments;
  private now: { place: Place; box?: HTMLElement } | null = null;
  private timer = 0;
  constructor(app: App, comments: Comments) { this.app = app; this.comments = comments; }

  /** Every move of the pointer onto something passes here, before Obsidian sees it. With Cmd held it is Obsidian's: the whole page. */
  over(e: MouseEvent): void {
    const t = e.target as HTMLElement | null, el = t?.closest?.<HTMLElement>('.pdfr-ref') ?? null;
    if (el && this.now?.place.el === el) { e.stopPropagation(); this.stay(); return; }
    if (t && this.now?.box?.contains(t)) { this.stay(); return; }
    const place = el && !e.metaKey && !e.ctrlKey ? this.place(el) : null;
    if (!place) { if (this.now) this.leave(); return; }
    e.stopPropagation();
    this.close();
    const mine = this.now = { place };
    this.timer = window.setTimeout(() => void this.show(mine, e).catch((x) => { console.error('Literature Reader', x); }), WAIT);
  }
  private stay(): void { if (this.now?.box) window.clearTimeout(this.timer); }
  private leave(): void { window.clearTimeout(this.timer); if (this.now?.box) this.timer = window.setTimeout(() => this.close(), STAY); else this.now = null; }
  close(): void { window.clearTimeout(this.timer); this.now?.box?.remove(); this.now = null; }
  /** A key, a click or the wheel anywhere else. */
  other(e: Event): void { if (this.now && !this.now.box?.contains(e.target as Node)) this.close(); }

  private place(el: HTMLElement): Place | null {
    const view = this.app.workspace.getLeavesOfType('markdown').map((l) => l.view as MarkdownView).find((v) => v.file && v.contentEl.contains(el));
    if (!view) return null;
    const cm = view.getMode() === 'source' ? (view.editor as unknown as { cm?: EditorView }).cm : undefined, a = el.closest('a[data-href]'), text = view.editor.getValue();
    let target = a?.getAttribute('data-href') ?? '', at = -1;
    try { if (cm) at = cm.posAtDOM(el); } catch { /* not a place in the text */ }
    if (!target) { const r = refsIn(text).find((x) => at >= x.from && at <= x.to); if (!r) return null; target = text.slice(r.from + 2, r.to - 2).split('|')[0]; at = r.from; }
    const link = parseLink(target);
    if (!link || !(link.range || link.rect)) return null;
    // In reading view it is known only what stands around it.
    if (at < 0) { const says = (el.closest('p, li, td')?.textContent ?? '').slice(0, 24), near = says ? text.indexOf(says) : -1; at = near < 0 ? 0 : near; }
    return { el, view, note: view.file!, link, target, at };
  }
  private async show(mine: NonNullable<Peek['now']>, e: MouseEvent): Promise<void> {
    const { el, view, note, link, target, at } = mine.place, k = await this.comments.passage(link, note);
    if (this.now !== mine) return;
    // No highlight there: then what Obsidian would have shown.
    if (!k) { this.now = null; this.app.workspace.trigger('hover-link', { event: e, source: view.getMode() === 'source' ? 'editor' : 'preview', hoverParent: view, targetEl: el, linktext: target, sourcePath: note.path }); return; }
    const can = await this.comments.canQuote(note, k, link, at);
    if (this.now !== mine || !el.isConnected) return;
    const doc = el.ownerDocument, box = mine.box = doc.body.createDiv({ cls: 'pdfr-peek' });
    this.comments.draw(box, k);
    if (can) {
      const b = box.createEl('button', { cls: 'pdfr-peek-do', text: 'Insert above the comment' });
      // The keyboard stays in the note.
      b.addEventListener('mousedown', (x) => x.preventDefault());
      b.addEventListener('click', () => { this.close(); void this.comments.quote(note, k, link, at).catch((x) => { console.error('Literature Reader', x); }); });
    }
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), w = doc.documentElement.clientWidth, h = doc.documentElement.clientHeight, below = r.bottom + GAP;
    box.style.left = `${Math.max(EDGE, Math.min(r.left - 14, w - b.width - EDGE))}px`;
    box.style.top = `${below + b.height + EDGE > h ? Math.max(EDGE, r.top - GAP - b.height) : below}px`;
  }
}
