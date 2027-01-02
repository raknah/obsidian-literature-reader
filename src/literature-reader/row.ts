/** The kinds of note, in a row at a link that leads nowhere: one key makes the note (reading workflow, section 8). */
import type { Kind } from '../core/note-make.ts';

const GAP = 6, EDGE = 8;

/** `at`: the link, in pixels of the window. The keyboard stays in the note: only the row's own keys are taken from it. */
export function openRow(o: { at: Pick<DOMRect, 'left' | 'top' | 'bottom'>; into: HTMLElement; name: string; kinds: Kind[]; onKind(k: Kind): void; onClose?(): void }): { close(): void } {
  const doc = o.into.ownerDocument, el = o.into.createDiv({ cls: 'pdfr-make', attr: { role: 'toolbar', 'aria-label': `Make the note ${o.name}` } });
  let open = true;
  const close = (): void => {
    if (!open) return;
    open = false;
    el.remove();
    doc.removeEventListener('pointerdown', outside, true); doc.removeEventListener('keydown', key, true); doc.removeEventListener('wheel', outside, true);
    o.onClose?.();
  };
  const take = (k: Kind): void => { close(); o.onKind(k); };
  const outside = (e: Event): void => { if (!el.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent): void => {
    if (['Shift', 'Meta', 'Control', 'Alt', 'CapsLock'].includes(e.key)) return;
    const k = /^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey ? o.kinds[Number(e.key) - 1] : undefined;
    if (k || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
    // Any other key is yours: you go on writing.
    if (k) take(k); else close();
  };

  el.createSpan({ cls: 'pdfr-make-name', text: o.name });
  o.kinds.forEach((k, i) => { const b = el.createEl('button', { text: k.name }); b.createEl('kbd', { text: String(i + 1) }); b.addEventListener('click', () => take(k)); });
  el.addEventListener('mousedown', (e) => e.preventDefault());
  doc.addEventListener('pointerdown', outside, true); doc.addEventListener('keydown', key, true); doc.addEventListener('wheel', outside, true);

  const box = el.getBoundingClientRect(), wide = o.into.clientWidth, high = o.into.clientHeight, below = o.at.bottom + GAP;
  el.style.left = `${Math.max(EDGE, Math.min(o.at.left, wide - box.width - EDGE))}px`;
  el.style.top = `${below + box.height + EDGE > high ? Math.max(EDGE, o.at.top - GAP - box.height) : below}px`;
  return { close };
}
