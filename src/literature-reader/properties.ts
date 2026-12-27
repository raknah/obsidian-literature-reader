/** Obsidian's block of properties in a literature note: dates and names of the citation in words, and the citation folded into one row.
    Only what is shown changes, never the note; in any other note the block is left alone. */
import { setIcon } from 'obsidian';
import { isReference, listed, said } from '../core/pdf-props.ts';

interface Told { raw: string; shown: string; icon?: HTMLElement }
interface Kept { path: string; told: Map<HTMLElement, Told>; watch?: MutationObserver; focus: (e: Event) => void }
/** Fewer are not worth a click. */
const FEW = 3;

export class Tidy {
  private kept = new Map<HTMLElement, Kept>();
  /** The notes whose citation you have opened, until Obsidian closes. */
  private open = new Set<string>();

  draw(box: HTMLElement, path: string): void {
    let k = this.kept.get(box);
    if (!k) {
      k = { path, told: new Map(), focus: (e) => { if ((e.target as HTMLElement).closest('.pdfr-cited')) this.turn(box, true); } };
      this.kept.set(box, k);
      // The keyboard goes through all properties, also those that are folded.
      box.addEventListener('focusin', k.focus);
      const list = box.querySelector('.metadata-properties'), Watch = box.ownerDocument.defaultView?.MutationObserver;
      // Obsidian draws a row again when its value changes. What is written below changes nothing the second time.
      if (list && Watch) { k.watch = new Watch(() => { const now = this.kept.get(box); if (now) this.draw(box, now.path); }); k.watch.observe(list, { childList: true, subtree: true, characterData: true }); }
    }
    k.path = path;
    const rows = Array.from(box.querySelectorAll<HTMLElement>('.metadata-property'));
    for (const r of rows) this.tell(r, k);
    const of = rows.filter((r) => isReference(r.getAttribute('data-property-key') ?? '')), folds = of.length >= FEW;
    for (const r of rows) r.toggleClass('pdfr-cited', folds && of.includes(r));
    this.row(box, folds ? of : []);
  }

  /** A value for programs, said in words. What was there is kept, for when this is switched off. */
  private tell(row: HTMLElement, k: Kept): void {
    const el = row.querySelector<HTMLElement>('.mod-unknown'), now = el?.textContent ?? '', old = el && k.told.get(el);
    if (old && now === old.shown) { row.addClass('pdfr-said'); return; }
    if (el) k.told.delete(el);
    const shown = el ? said(read(now)) : null;
    row.toggleClass('pdfr-said', shown !== null);
    if (!el || shown === null) return;
    // Names have no kind of their own in Obsidian: it shows a question mark.
    const icon = now.startsWith('[') ? row.querySelector<HTMLElement>('.metadata-property-icon') : null;
    if (icon) setIcon(icon, 'users');
    k.told.set(el, { raw: now, shown, ...(icon ? { icon } : {}) });
    el.setText(shown);
  }

  private row(box: HTMLElement, of: HTMLElement[]): void {
    let b = box.querySelector<HTMLElement>('.pdfr-refs');
    const content = box.querySelector<HTMLElement>('.metadata-content');
    if (!of.length || !content) { b?.remove(); box.removeClass('pdfr-shut'); return; }
    if (!b) {
      b = content.createEl('button', { cls: 'pdfr-refs' });
      setIcon(b.createEl('i'), 'chevron-right');
      b.createEl('b', { text: 'reference' });
      b.createSpan();
      b.addEventListener('click', () => { this.turn(box, box.hasClass('pdfr-shut')); });
      const add = content.querySelector('.metadata-add-button');
      if (add) content.insertBefore(b, add);
    }
    const names = listed(of.map((r) => r.querySelector('input')?.value || r.getAttribute('data-property-key')!)), span = b.querySelector('span')!;
    if (span.textContent !== names) span.setText(names);
    this.turn(box, this.open.has(this.kept.get(box)!.path));
  }
  private turn(box: HTMLElement, on: boolean): void {
    const path = this.kept.get(box)?.path;
    if (path === undefined) return;
    if (on) this.open.add(path); else this.open.delete(path);
    box.toggleClass('pdfr-shut', !on);
    box.querySelector('.pdfr-refs')?.setAttr('aria-expanded', String(on));
  }

  /** The block as Obsidian draws it. */
  clear(box: HTMLElement): void {
    const k = this.kept.get(box);
    if (!k) return;
    this.kept.delete(box);
    k.watch?.disconnect();
    box.removeEventListener('focusin', k.focus);
    for (const [el, t] of k.told) { if (el.textContent === t.shown) el.setText(t.raw); if (t.icon) setIcon(t.icon, 'lucide-file-question'); }
    for (const r of Array.from(box.querySelectorAll<HTMLElement>('.metadata-property'))) { r.removeClass('pdfr-cited'); r.removeClass('pdfr-said'); }
    box.querySelector('.pdfr-refs')?.remove();
    box.removeClass('pdfr-shut');
  }
}
const read = (t: string): unknown => { try { return JSON.parse(t); } catch { return null; } };
