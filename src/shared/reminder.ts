/**
 * The keyboard reminder: one faint symbol, and under it the shortcuts that work at this moment. The same in
 * Custom SRS, Literature Reader and Canvas Tools; each draws it under its own prefix, with its own copy of the styles
 * (tools/suite.ts), so none needs another. It opens while the pointer rests on the symbol; a click, `?` or Cmd+/ keeps
 * it open; Escape or a press elsewhere closes it and nothing else. It never takes the keyboard from where you write.
 */
import { Platform, setIcon, type App } from 'obsidian';
import { caps, shownKeys, type Keys } from '../core/keys.ts';

export interface ReminderHost {
  /** What the plugin's classes begin with. */
  prefix: string;
  /** Where the list is laid: an element that is not emptied when a card is drawn again, and that has a place of its own. */
  home(): HTMLElement;
  keys(): Keys;
  /** A last quiet line with something to press. */
  more?(): { text: string; label: string; act(): void } | null;
  /** The list lies above the symbol. */
  up?: boolean;
  /** It opens or closes: for keys that must be claimed only meanwhile. */
  turned?(open: boolean): void;
}

/** Milliseconds: the pointer passing by opens nothing, and the way from the symbol to the list closes nothing. */
const IN = 90, OUT = 160;
/** Pixels between the symbol and the list, and between the list and the edge of the pane. */
const GAP = 6, EDGE = 8;
let count = 0;

export class Reminder {
  private readonly h: ReminderHost;
  private spot: HTMLElement | null = null;
  private list: HTMLElement | null = null;
  private pinned = false;
  private timer = 0;
  private readonly id = `shortcuts-${++count}`;
  private page: Document | null = null;
  constructor(h: ReminderHost) { this.h = h; }

  private k(name: string): string { return `${this.h.prefix}-${name}`; }
  get open(): boolean { return !!this.list; }

  // ---- the symbol -----------------------------------------------------------------------------------

  /** Draws the symbol, always as the last of what stands there. Nothing where no key works, nor on a phone or a tablet. */
  draw(into: () => HTMLElement | null, cls = ''): void {
    const el = Platform.isMobile || !shownKeys(this.h.keys()).length ? null : into();
    if (el) this.adopt(el.createEl('button', { cls: `clickable-icon ${cls}`.trim() }));
    this.drawn();
  }
  /** Makes a button that is there already into the symbol: one of a title bar. */
  adopt(b: HTMLElement): void {
    b.addClass(this.k('keyspot'));
    b.empty();
    setIcon(b, 'command');
    // Obsidian shows every aria-label as a tip under the pointer, which would lie over the list: the name is text nobody sees.
    b.removeAttribute('aria-label');
    b.createSpan({ cls: this.k('keyname'), text: 'Keyboard shortcuts' });
    b.setAttrs({ role: 'button', tabindex: '0', 'aria-expanded': 'false' });
    b.addEventListener('mousedown', (e) => e.preventDefault()); // the line you write on keeps the cursor
    b.addEventListener('mouseenter', () => this.after(IN, () => this.show(false)));
    b.addEventListener('mouseleave', () => { if (!this.list) window.clearTimeout(this.timer); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) this.show(false); });
    b.addEventListener('blur', () => { if (!this.pinned) this.close(); });
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.toggle(); });
    b.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.toggle(); });
    this.spot = b;
  }
  /** The card has been drawn again: the list says what works now, or goes with its symbol. */
  drawn(): void {
    if (!this.list) return;
    if (!this.spot?.isConnected) { this.close(); return; }
    this.tell();
    this.fill();
  }
  private tell(): void { this.spot!.setAttrs({ 'aria-expanded': 'true', 'aria-describedby': this.id }); }

  // ---- open and closed ------------------------------------------------------------------------------

  /** Open for good, or closed. */
  toggle(): void { if (this.list && this.pinned) this.close(); else this.show(true); }
  show(pinned: boolean): void {
    window.clearTimeout(this.timer);
    if (!this.spot?.isConnected) return;
    this.pinned ||= pinned;
    if (this.list) return;
    this.list = this.h.home().createDiv({ cls: this.k('keylist'), attr: { id: this.id, role: 'group' } });
    this.list.addEventListener('mousedown', (e) => e.preventDefault());
    this.tell();
    const page = this.page = this.spot.ownerDocument;
    page.addEventListener('pointerover', this.over, true);
    page.addEventListener('pointerout', this.left, true);
    page.addEventListener('pointerdown', this.press, true);
    page.addEventListener('keyup', this.again, true);
    this.fill();
    this.h.turned?.(true);
  }
  close(): void {
    window.clearTimeout(this.timer);
    this.pinned = false;
    if (!this.list) return;
    this.list.remove(); this.list = null;
    this.spot?.setAttr('aria-expanded', 'false');
    this.spot?.removeAttribute('aria-describedby');
    this.page?.removeEventListener('pointerover', this.over, true);
    this.page?.removeEventListener('pointerout', this.left, true);
    this.page?.removeEventListener('pointerdown', this.press, true);
    this.page?.removeEventListener('keyup', this.again, true);
    this.page = null;
    this.h.turned?.(false);
  }

  private after(ms: number, act: () => void): void { window.clearTimeout(this.timer); this.timer = window.setTimeout(act, ms); }
  private mine(at: EventTarget | null): boolean { return !!at && (!!this.spot?.contains(at as Node) || !!this.list?.contains(at as Node)); }
  /** By where the pointer is, not by the symbol's own events: a card drawn again puts another symbol under a pointer that never left. */
  private readonly over = (e: Event): void => {
    if (this.pinned) return;
    if (this.mine(e.target)) window.clearTimeout(this.timer); else this.after(OUT, () => { if (!this.pinned) this.close(); });
  };
  private readonly left = (e: Event): void => { if (!this.pinned && !(e as PointerEvent).relatedTarget) this.after(OUT, () => { if (!this.pinned) this.close(); }); };
  /** What you typed may have changed what works, without the card being drawn again. */
  private readonly again = (): void => { this.drawn(); };
  private readonly press = (e: Event): void => { if (!this.mine(e.target)) this.close(); };

  /** `?`, and Cmd+/ also while you write; Escape while it is open. True if the key was its own. */
  key(e: KeyboardEvent): boolean {
    if (!this.spot?.isConnected || e.altKey || e.isComposing) return false;
    const cmd = e.metaKey || e.ctrlKey, t = e.target as HTMLElement | null, writing = !!t && (/^(?:TEXTAREA|INPUT|SELECT)$/u.test(t.tagName ?? '') || !!t.isContentEditable);
    if (this.list && e.key === 'Escape' && !cmd && !e.shiftKey) this.close();
    else if (cmd ? e.key === '/' : e.key === '?' && !writing) { if (!e.repeat) this.toggle(); }
    else return false;
    e.preventDefault(); e.stopPropagation();
    return true;
  }

  // ---- the list -------------------------------------------------------------------------------------

  private fill(): void {
    const el = this.list!, more = this.h.more?.() ?? null, mac = Platform.isMacOS;
    el.empty();
    for (const g of shownKeys(this.h.keys())) {
      const dl = el.createEl('dl');
      for (const [what, ...keys] of g) {
        const row = dl.createDiv();
        row.createEl('dt', { text: what });
        const dd = row.createEl('dd');
        for (const c of keys.flatMap((k) => caps(k, mac))) dd.createEl(c.word ? 'span' : 'kbd', { text: c.text });
      }
    }
    if (more) {
      const row = el.createDiv({ cls: this.k('keymore') });
      row.createSpan({ text: more.text });
      row.createEl('button', { text: more.label }).addEventListener('click', () => { this.close(); more.act(); });
    }
    this.place();
  }
  /** Its right edge under the symbol's, inside the pane, and no higher than the room there is. Obsidian can hide its title bars: then it stands in the corner. */
  private place(): void {
    const home = this.h.home().getBoundingClientRect(), s = this.list!.style;
    let at: { left: number; right: number; top: number; bottom: number } = this.spot!.getBoundingClientRect();
    if (at.left === at.right) at = { left: home.right - EDGE, right: home.right - EDGE, top: home.bottom, bottom: home.top };
    const right = Math.max(EDGE, Math.min(home.right - at.right, home.width - this.list!.offsetWidth - EDGE));
    s.right = `${right}px`;
    s.transformOrigin = `calc(100% - ${Math.max(0, home.right - right - (at.left + at.right) / 2)}px) ${this.h.up ? '100%' : '0'}`;
    if (this.h.up) { s.bottom = `${home.bottom - at.top + GAP}px`; s.maxHeight = `${at.top - home.top - GAP - EDGE}px`; }
    else { s.top = `${at.bottom - home.top + GAP}px`; s.maxHeight = `${home.bottom - at.bottom - GAP - EDGE}px`; }
  }
}

// ---- hotkeys you have set in Obsidian ------------------------------------------------------------------

interface Hotkey { modifiers: string[]; key: string }
/** Not part of Obsidian's published interface: read as it is, and nothing is shown if it has gone. */
type Inside = App & { hotkeyManager?: { getHotkeys?(id: string): Hotkey[] | undefined; getDefaultHotkeys?(id: string): Hotkey[] | undefined }; setting?: { open?(): void; openTabById?(id: string): unknown } };

/** The hotkeys of a command as they are now, yours or Obsidian's own. */
export function hotkeysOf(app: App, command: string): string[] {
  const m = (app as Inside).hotkeyManager;
  const all = m?.getHotkeys?.(command) ?? m?.getDefaultHotkeys?.(command) ?? [];
  return all.map((h) => [...h.modifiers, h.key].join('+'));
}
/** Obsidian's own page of hotkeys, with one plugin's commands found. */
export function openHotkeys(app: App, plugin: string): void {
  const s = (app as Inside).setting;
  s?.open?.();
  const tab = s?.openTabById?.('hotkeys') as { setQuery?(q: string): void } | undefined;
  tab?.setQuery?.(plugin);
}
