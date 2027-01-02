/** The highlights kept at the end of a literature note look like the passages under a tag. Only the look: the note is not changed, and each stays a callout you can edit. */
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';
import type { MarkdownPostProcessorContext } from 'obsidian';
import { keptIn } from '../core/pdf-store.ts';

type Kept = ReturnType<typeof keptIn>;

/** Live preview. The callouts are Obsidian's own blocks, which no decoration reaches: they get their class once they are on the page. */
export const keptLook = (): unknown => ViewPlugin.fromClass(class {
  decorations: DecorationSet = Decoration.none;
  private kept: Kept = null;
  constructor(view: EditorView) { this.read(view); }
  update(u: ViewUpdate): void { if (u.docChanged) this.read(u.view); else if (u.viewportChanged || u.selectionSet || u.geometryChanged) this.mark(u.view); }
  private read(view: EditorView): void {
    const k = this.kept = keptIn(view.state.doc.toString()), line = (cls: string, at: number, more = {}) => Decoration.line({ class: cls, ...more }).range(at);
    this.decorations = k ? Decoration.set([...(k.rule === null ? [] : [line('pdfr-kept-rule', k.rule)]), line('pdfr-kept-top', k.head, { attributes: { 'data-count': String(k.count) } })]) : Decoration.none;
    this.mark(view);
  }
  private mark(view: EditorView): void {
    view.requestMeasure({
      key: this,
      read: () => (Array.from(view.contentDOM.children) as HTMLElement[]).filter((e) => e.hasClass('cm-callout')).map((e) => { const at = view.posAtDOM(e); return { e, on: !!this.kept && at > this.kept.head && at < this.kept.end }; }).filter(({ e, on }) => e.hasClass('pdfr-kept') !== on),
      // Their height is another now.
      write: (all) => { for (const { e, on } of all) e.toggleClass('pdfr-kept', on); if (all.length) window.setTimeout(() => view.requestMeasure()); },
    });
  }
}, { decorations: (p) => p.decorations });

/** The same in reading view, one block at a time. */
export function keptRendered(el: HTMLElement, ctx: Pick<MarkdownPostProcessorContext, 'getSectionInfo'>): void {
  for (const c of Array.from(el.querySelectorAll<HTMLElement>('.callout'))) if (c.getAttribute('data-callout') === 'hl') { kind(c); endTags(c); }
  const some = el.querySelector<HTMLElement>('h1, hr, .callout'), info = some && ctx.getSectionInfo(el), k = info ? keptIn(info.text) : null;
  if (!some || !k) return;
  const at = info!.text.split('\n').slice(0, info!.lineStart).reduce((n, l) => n + l.length + 1, 0);
  if (at === k.head) { some.addClass('pdfr-kept-top'); some.dataset.count = String(k.count); } else if (at === k.rule) some.addClass('pdfr-kept-rule'); else if (at > k.head && at < k.end) el.addClass('pdfr-kept');
}
/** What gives it another colour: a link to a note in its line, or the tag of what is asked on cards. */
function kind(callout: HTMLElement): void {
  callout.toggleClass('pdfr-hl-tagged', Array.from(callout.querySelectorAll('.callout-title a.internal-link')).some((a) => !/\.(?:pdf|epub|tape)/.test(a.getAttribute('data-href') ?? '')));
  callout.toggleClass('pdfr-hl-spaced', Array.from(callout.querySelectorAll('a.tag')).some((a) => a.getAttribute('href') === '#spaced'));
}
/** Tags at the very end of a quotation: what they say is said by its line. */
function endTags(callout: HTMLElement): void {
  const all = Array.from(callout.querySelectorAll<HTMLElement>('.callout-content > p'));
  for (let p = all.pop(); p; p = all.pop()) {
    let rest = false;
    for (const n of Array.from(p.childNodes ?? []).reverse()) {
      if (n.nodeName === 'BR' || (n.nodeType === 3 && !n.textContent?.trim())) continue;
      if (!(n.nodeName === 'A' && (n as HTMLElement).hasClass('tag'))) { rest = true; break; }
      (n as HTMLElement).addClass('pdfr-end-tag');
    }
    if (rest) return;
    p.addClass('pdfr-end-tag');
  }
}
