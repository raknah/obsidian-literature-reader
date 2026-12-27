/** The stroke you pressed moves to the note and becomes the callout's rule; then the quote opens beside it (design 4.5). */
import type { MarkdownView } from 'obsidian';

/** The parts of CodeMirror's view that are used; Obsidian keeps it at `editor.cm`. */
interface Cm { scrollDOM: HTMLElement; contentDOM: HTMLElement; coordsAtPos(pos: number): { top: number; bottom: number } | null; posAtDOM(el: Node): number }

/** Brings a callout into sight if it is not. */
export function show(view: MarkdownView, from: number, to: number): void {
  const ed = view.editor, cm = (ed as unknown as { cm?: Cm }).cm, at = cm?.coordsAtPos(from), box = cm?.scrollDOM.getBoundingClientRect();
  if (at && box && at.top > box.top + 20 && at.bottom < box.bottom - 90) return;
  // While its text is wholly below the pane, under long properties, the editor does not scroll at all.
  if (cm && box) { const top = cm.contentDOM.getBoundingClientRect().top; if (top > box.bottom - 60) cm.scrollDOM.scrollTop += top - box.top - box.height * 0.35; }
  ed.scrollIntoView({ from: ed.offsetToPos(from), to: ed.offsetToPos(to) }, true);
}

export function fly(stroke: DOMRect | null, color: string, view: MarkdownView, from: number): void {
  const win = view.contentEl.ownerDocument.defaultView, cm = (view.editor as unknown as { cm?: Cm }).cm;
  if (!stroke || !win || !cm || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // The editor scrolls to the callout in the next frames; not before it stands still is it known where to fly.
  let was = NaN, left = 12;
  const look = (): void => {
    const el = Array.from(view.contentEl.querySelectorAll<HTMLElement>('.cm-callout')).find((e) => { try { return cm.posAtDOM(e) === from; } catch { return false; } })?.querySelector<HTMLElement>('.callout');
    const top = el?.getBoundingClientRect().top ?? NaN, pane = cm.scrollDOM.getBoundingClientRect();
    if (el && top === was && top < pane.bottom && top > pane.top - 40) { go(el); return; }
    was = top;
    if (left--) win.requestAnimationFrame(look);
  };
  win.requestAnimationFrame(look);
  const go = (el: HTMLElement): void => {
    const to = el.getBoundingClientRect(), dot = win.document.body.createDiv({ cls: 'pdfr-fly' }), px = (v: number): string => `${v}px`;
    dot.style.background = color;
    el.addClass('pdfr-unflown');
    const done = (): void => { dot.remove(); el.removeClass('pdfr-unflown'); };
    // Even if the window is hidden meanwhile and nothing moves, the callout must not stay invisible.
    win.setTimeout(done, 900);
    dot.animate([{ left: px(stroke.left), top: px(stroke.top), height: px(stroke.height) }, { left: px(to.left), top: px(to.top), height: '22px' }], { duration: 300, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).onfinish = () => {
      done();
      el.animate([{ clipPath: 'inset(0 0 calc(100% - 22px) 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 240, easing: 'cubic-bezier(.22,.8,.24,1)' });
    };
  };
}
