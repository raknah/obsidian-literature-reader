/** The pen: a stroke for each type of highlight, tags, your own words, and what the author quotes. The same one marks and edits (reading workflow, section 4). Above its line stands what goes on the highlight, below it what goes into a note. */
import { Platform, setIcon, type KeymapEventHandler, type Scope } from 'obsidian';
import { sameName } from '../core/note-make.ts';
import type { Keys, Row } from '../core/keys.ts';
import { linkingAt, linkTo, toggle, typeKey, webLink, type Edit } from '../core/md-typing.ts';
import type { Span } from '../core/pdf-text.ts';
import type { Box } from '../core/pdf-trim.ts';
import type { Field, FieldDoes } from './field.ts';
import { openWord, type WordOptions, type WordRow } from './word.ts';

export type Picked = { kind: 'text'; parts: { page: number; range: Span }[] } | { kind: 'box'; page: number; box: Box; why?: string };
export interface Color { id: string; name: string; hex: string }
/** `name` is what stands in the link. With `isNew` no note has it: one is made when the highlight is written. */
export interface Tag { name: string; isNew?: 'tag' | 'concept' }
/** What of a passage the author quotes: as the page shows it, all, or none. */
export type Quoting = 'found' | 'all' | 'none';
/** `above`: Cmd+Enter. */
export interface Marking { color: string; tags: Tag[]; words: string; above: boolean; quoted: Quoting }
/** A note that fits what you type. `small`: the alias it was found by. `exact`: it is called just that. */
export interface Named { link: string; text: string; small?: string; exact?: boolean }
export interface PenOptions {
  /** The pane it opens in; `at` is the passage, in pixels of that pane. */
  into: HTMLElement; at: { right: number; top: number; bottom: number };
  picked: Picked; colors: Color[]; names(query: string): Named[];
  /** The view's. Obsidian's own commands on Cmd+B, I and K take the key before a field has it, also where they do nothing; while you write a comment they are held off here. */
  scope?: Scope;
  /** Makes the field for your words: Obsidian's own editor. Without it, or if it gives none, a plain one. */
  field?(into: HTMLElement, does: FieldDoes): Field | null;
  /** The type used last. */
  last?: string;
  /** Which lines are quoted, in words; null if none. Left out where nothing can be quoted: a picture. */
  lines?: { quoted: string | null };
  /** The reference that is printed with the passage. */
  margin?: string;
  /** The passage is a word: what it means, and keeping it. Left out without Custom SRS. */
  word?: WordOptions;
  /** The note beside the PDF that your words go into, if it is not the literature note. Asked again whenever that may have changed. */
  note?: string;
  /** The name of the literature note, if there is one yet. */
  home?: string;
  /** Set when a highlight is being changed; then what you do is done at once. `words`: what you wrote about it, and where. */
  now?: { color: string; concepts: string[]; words?: { text: string; note: string; go(): void }[] };
  onMark(m: Marking): void; onTag?(t: Tag, on: boolean): void; onWords?(words: string): void; /** The quotation of a highlight that is there, and what you typed: into `note`. */ onQuote?: (words: string) => void; onQuoted?(q: Quoting): void;
  onRemove?: () => void; onShow?: () => void; onReference?: () => void; onSource?: () => void; /** A transcript: what stands there is not what was said. */ onCorrect?: () => void; onClose?(): void;
}
export interface Pen {
  /** For the keyboard reminder: what the keys do now, in its fields or on the page. */ keys(): Keys;
  close(): void; /** The passage has moved. */ move(at: PenOptions['at']): void; /** Whether the key was the pen's. */ key(k: string): boolean;
  /** Closing it now would lose something you typed or chose. */ held(): boolean; words(): string;
  /** Cmd+Enter with the keyboard on the page. */ enter(): void; /** Another note may stand beside the PDF now. */ aim(): void;
}

/** Lines your words grow to before they scroll. */
const LINES = 6;

export function openPen(o: PenOptions): Pen {
  // Obsidian shows every aria-label as a tip under the pointer: only what has no words of its own has one.
  const el = o.into.createDiv({ cls: 'pdfr-pen', attr: { role: 'toolbar' } });
  const row = el.createDiv({ cls: 'pdfr-row' }), about = o.word && el.createDiv({ cls: 'pdfr-word' }), labels = el.createDiv({ cls: 'pdfr-over' }), low = el.createDiv({ cls: 'pdfr-low' }), into = el.createDiv({ cls: 'pdfr-for' }), wrote = into.createDiv({ cls: 'pdfr-wrote' });
  const tags: Tag[] = (o.now?.concepts ?? []).map((c) => ({ name: c })), turns = o.lines?.quoted == null ? ['none', 'all'] as const : o.lines.quoted === ALL ? ['found', 'none'] as const : ['found', 'all', 'none'] as const;
  let word: WordRow | undefined, open = true, color = o.now?.color ?? (o.colors.some((c) => c.id === o.last) ? o.last! : o.colors[0]?.id ?? ''), quoted: Quoting = turns[0];
  let form: { tag: HTMLInputElement; words: Field } | null = null, aim = (): void => {}, typed = (): void => {};
  /** Once you write, the pen keeps to its side of the passage. */
  let side: 'below' | 'above' | null = null;

  const page = (): void => { o.into.querySelector<HTMLElement>('.pdfr-scroll')?.focus({ preventScroll: true }); };
  const close = (): void => {
    if (!open) return;
    open = false;
    word?.close();
    // Without this the keys of the page would be dead after Enter in a field.
    const here = el.contains(el.ownerDocument.activeElement);
    el.remove();
    form?.words.close();
    if (here) page();
    o.onClose?.();
  };
  const mark = (id: string, above = false): void => {
    typed();
    color = id;
    o.onMark({ color, tags: [...tags], words: form?.words.text() ?? '', above, quoted });
    if (o.now && form) strokes(); else close();
  };
  /** Enter, or the button. A tag that is typed but not taken goes along: the one the list marks, as with Tab. */
  const finish = (above: boolean): void => {
    typed();
    if (!o.now) { mark(color, above); return; }
    const said = form?.words.text() ?? '';
    if (above && o.note && o.onQuote) o.onQuote(said); else if (said.trim()) o.onWords?.(said);
    close();
  };

  const all: HTMLElement[] = [];
  const strokes = (): void => all.forEach((b, i) => b.toggleClass('is-on', (!!o.now || !!form) && o.colors[i].id === color));
  o.colors.forEach((c, i) => {
    const b = row.createEl('button', { cls: 'pdfr-stroke' });
    b.createEl('i').style.background = c.hex;
    const s = b.createSpan({ text: c.name }); if (i < 9) s.createEl('b', { text: String(i + 1) });
    b.addEventListener('click', () => { if (form && !o.now) { color = c.id; strokes(); } else mark(c.id); });
    all.push(b);
  });
  const more = row.createEl('button', { cls: `pdfr-concept${tags.length ? ' is-set' : ''}`, text: tags.length ? tags.map((t) => name(t.name)).join(', ') : 'Tag or comment' });
  more.createEl('kbd', { text: 'Tab' });
  more.addEventListener('click', () => write());
  const act = (says: string, icon: string, run: () => void): void => {
    const b = row.createEl('button', { cls: 'pdfr-act', attr: { 'aria-label': says } });
    setIcon(b, icon);
    b.addEventListener('click', () => { run(); close(); });
  };
  if (o.onCorrect) act('Correct the words', 'pencil', () => { if (!held()) o.onCorrect!(); });
  if (o.onShow) act('Show in note', 'file-text', o.onShow);
  if (o.onRemove) act('Remove', 'trash-2', o.onRemove);

  for (const w of o.now?.words ?? []) {
    into.addClass('has-line');
    const b = wrote.createEl('button', { cls: 'pdfr-mine' });
    b.createSpan({ text: plainly(w.text) }); b.createEl('small', { text: w.note });
    b.addEventListener('click', () => { w.go(); close(); });
  }

  const quoting = (): void => {
    low.empty();
    if (o.lines && (o.lines.quoted !== null || quoted === 'all')) {
      const b = low.createEl('button', { cls: 'pdfr-quoted', attr: { 'aria-label': 'What the author quotes' } });
      b.createEl('small', { text: 'Quoted' }); b.createSpan({ text: quoted === 'all' ? ALL : quoted === 'none' ? 'none of it' : o.lines.quoted! }); b.createEl('kbd', { text: 'Q' });
      b.addEventListener('click', turn);
    }
    if (o.margin && o.onSource) {
      const b = low.createEl('button', { cls: 'pdfr-from', attr: { 'aria-label': 'Make a note of this source' } });
      b.createEl('small', { text: 'Source' }); b.createSpan({ text: o.margin }); b.createEl('kbd', { text: 'S' });
      b.addEventListener('click', () => { if (!held()) { o.onSource!(); close(); } });
    }
    if (o.picked.kind === 'box' && o.picked.why) low.createDiv({ cls: 'pdfr-why', text: o.picked.why });
    place();
  };
  function turn(): void {
    quoted = turns[((turns as readonly Quoting[]).indexOf(quoted) + 1) % turns.length];
    // Without anything found, "as it was" is none.
    if (o.now) o.onQuoted?.(quoted);
    quoting();
  }

  /** The two fields; once they are there they stay. */
  const write = (): void => {
    if (form) { form.tag.focus({ preventScroll: true }); return; }
    more.remove(); el.addClass('is-open');
    const top = labels, line = top.createDiv({ cls: 'pdfr-tags' }), chips = line.createDiv({ cls: 'pdfr-chips' }), tag = line.createEl('input', { type: 'text', attr: { placeholder: 'Tags', spellcheck: 'false', autocomplete: 'off' } });
    const lists = [top.createDiv({ cls: 'pdfr-names' })], names = menu(lists[0], () => {}), says = into.createDiv({ cls: 'pdfr-into', attr: { id: 'pdfr-into' } }), under = into.createDiv({ cls: 'pdfr-over' });
    const does: FieldDoes = { finish, tags: () => { tag.focus({ preventScroll: true }); suggest(); }, leave: () => { names.show([]); page(); }, size: () => place() };
    const words = o.field?.(under, does) ?? plain(under, does, o, lists), foot = into.createDiv({ cls: 'pdfr-foot' });
    into.addClass('has-line');
    const quote = foot.createEl('button', { cls: 'pdfr-quote', text: 'Add with quotation' });
    quote.createEl('kbd', { text: `${Platform.isMacOS ? '⌘' : 'Ctrl'} Enter` }); quote.addEventListener('click', () => finish(true));
    // The button of Enter is the last one, at the corner.
    const done = foot.createEl('button', { cls: 'pdfr-done', text: o.now ? 'Done' : 'Add' }); done.createEl('kbd', { text: 'Enter' });
    done.addEventListener('click', () => finish(false));
    says.addEventListener('click', () => words.focus());
    aim = () => {
      const note = o.note;
      says.setText('Add comments to '); says.createEl('b', { text: note ?? o.home ?? 'the note of this file' });
      quote.hidden = !note || (!!o.now && !o.onQuote);
    };
    aim();
    form = { tag, words };

    const show = (): void => {
      chips.empty();
      for (const t of tags) {
        const c = chips.createSpan({ cls: `pdfr-tag${t.isNew ? ' is-new' : ''}`, text: name(t.name) });
        c.createEl('button', { text: '×', attr: { 'aria-label': `Without ${name(t.name)}` } }).addEventListener('click', () => { drop(t); tag.focus({ preventScroll: true }); });
      }
      place();
    };
    const has = (n: string): boolean => tags.some((t) => sameName(t.name, n));
    const drop = (t: Tag): void => { tags.splice(tags.indexOf(t), 1); if (o.now) o.onTag?.(t, false); show(); };
    const take = (t: Tag): void => { if (!has(t.name)) { tags.push(t); if (o.now) o.onTag?.(t, true); } tag.value = ''; show(); suggest(); };
    /** With nothing typed the names used last come only when you ask for them. */
    const suggest = (asked = false): void => {
      const q = tag.value.replace(/\s+/g, ' ').trim();
      if (!q && !asked) { names.show([]); return; }
      const found = o.names(q), items: Item[] = found.filter((n) => !has(n.link)).slice(0, 5).map((n) => ({ text: n.text, small: n.small, run: () => take({ name: n.link }) }));
      if (q && !has(q) && !found.some((n) => n.exact)) for (const isNew of ['tag', 'concept'] as const) items.push({ text: `New ${isNew}`, small: q, isNew: true, run: () => take({ name: q, isNew }) });
      names.show(items, 0);
    };
    tag.addEventListener('input', () => suggest()); tag.addEventListener('focus', () => suggest()); tag.addEventListener('blur', (e) => { if (el.contains(e.relatedTarget as Node | null)) typed(); names.show([]); });
    typed = () => { if (!tag.value.trim()) return; if (!names.open()) suggest(); names.take(); };
    tag.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      const typed = !!tag.value.trim(), used = (): void => e.preventDefault();
      if (names.step(e.key)) used();
      else if (e.key === 'ArrowDown' && !typed) { used(); suggest(true); }
      else if (e.key === 'Enter') { used(); const all = e.metaKey || e.ctrlKey; if (!names.take() || all) finish(all); }
      else if (e.key === 'Tab' && !e.shiftKey) { used(); if (typed) names.take(); names.show([]); words.focus(); }
      else if (e.key === 'Backspace' && !tag.value && tags.length) { used(); drop(tags.at(-1)!); suggest(); }
      else if (e.key === 'Escape') { used(); does.leave(); }
    });
    strokes(); show();
    side = roomy(LINES * 20) ? 'below' : 'above';
    for (const l of lists) l.toggleClass('is-up', side === 'above');
    place();
    tag.focus({ preventScroll: true });
  };
  // A press on a button leaves the keyboard in the field you type in.
  el.addEventListener('mousedown', (e) => { if (!(e.target as HTMLElement).closest('input, textarea, .pdfr-live')) e.preventDefault(); });

  /** What Obsidian's own bar covers at the bottom of a phone. */
  function foot(): number { const s = o.into.querySelector?.('.pdfr-scroll'); return s ? parseFloat(s.win?.getComputedStyle?.(s).scrollPaddingBottom ?? '') || 0 : 0; }
  /** Whether the pen fits below the passage, and as much again as it may still grow; if it fits above no better, below too. */
  function roomy(more: number): boolean {
    const h = (el.offsetHeight || 44) + more, below = o.into.clientHeight - foot() - 10 - o.at.bottom - 9;
    return below >= h || (more > 0 && o.at.top - 15 < h && below >= o.at.top - 15);
  }
  /** Below the passage, so that what was read stays in view; above it when there is no room; always in the pane. */
  function place(): void {
    const W = o.into.clientWidth, H = o.into.clientHeight - foot(), w = el.offsetWidth || 240, h = el.offsetHeight || 44;
    const x = Math.min(Math.max(o.at.right - w / 2, 12), Math.max(12, W - w - 58));
    let y = (side ? side === 'below' : roomy(0)) ? o.at.bottom + 9 : o.at.top - h - 9;
    if (y < 6 && !side) y = Math.min(o.at.bottom, H - 10) - h - 9;
    y = Math.max(6, Math.min(y, H - h - 10));
    el.style.left = `${x}px`; el.style.top = `${y}px`;
  }

  const held = (): boolean => open && (!!word?.held() || (!!form && (!!form.words.text().trim() || !!form.tag.value.trim() || (!o.now && tags.length > 0))));
  strokes(); quoting();
  word = about && openWord(about, { ...o.word!, onOpen: (path) => { o.word!.onOpen(path); close(); }, ...(o.word!.onDetails ? { onDetails: (path?: string) => { close(); o.word!.onDetails!(path); } } : {}) }, { place, page, done: () => { if (held()) page(); else close(); } });
  return {
    close,
    move(at) { o.at = at; place(); },
    held,
    words: () => form?.words.text().trim() ?? '',
    enter() { if (open) finish(true); },
    keys() {
      const at = el.ownerDocument.activeElement, adds = o.note && (!o.now || o.onQuote), quote: Row[] = adds ? [['Add with quotation', 'Mod+Enter']] : [];
      if (form && (at === form.tag || form.words.has(at))) return [[[o.now ? 'Done' : 'Add', 'Enter'], ...quote], at === form.tag ? [['To the comment', 'Tab']] : [['Bold', 'Mod+b'], ['Italic', 'Mod+i'], ['Web link', 'Mod+k'], ['To the tags', 'Shift+Tab']], [['Back to the page', 'Escape']]];
      const n = Math.min(o.colors.length, 9), names = n < 5 ? o.colors.map((c) => c.name).join(', ') : 'Highlight', free = !held();
      return [
        [...(n ? [[names, n > 1 ? `1..${n}` : '1']] as Row[] : []), [form ? 'Tags and comment' : 'Tag or comment', 'Tab'], ...quote],
        [...(o.lines ? [['What the author quotes', 'q']] as Row[] : []), ...(word ? [['Keep the word', 'w']] as Row[] : []), ...(o.onReference && free ? [['Only a link in the note', 'l']] as Row[] : []), ...(o.onSource && free ? [['A note of the source', 's']] as Row[] : []), ...(o.onCorrect && free ? [['Correct the words', 'e']] as Row[] : [])],
        [['Close the pen', 'Escape']],
      ];
    },
    aim: () => aim(),
    key(k) {
      if (!open) return false;
      if (k === 'Escape') { close(); return true; }
      if (k === '[' || k === 'Tab') { write(); return true; }
      if (k === 'q' && o.lines) { turn(); return true; }
      if (k === 'w' && word) { word.press(); return true; }
      const go = k === 'l' ? o.onReference : k === 's' ? o.onSource : k === 'e' ? o.onCorrect : undefined;
      if (go && !held()) { go(); close(); return true; }
      const c = /^[1-9]$/.test(k) ? o.colors[Number(k) - 1] : undefined;
      if (!c) return false;
      mark(c.id);
      return true;
    },
  };
}
/** A plain field for your words, with the keys of the editor: on a phone, and where Obsidian's own cannot be had. The signs stand as they are typed. */
function plain(under: HTMLElement, does: FieldDoes, o: PenOptions, lists: HTMLElement[]): Field {
  const words = under.createEl('textarea', { attr: { 'aria-labelledby': 'pdfr-into', rows: '1' } }), list = under.createDiv({ cls: 'pdfr-names' }), links = menu(list, () => {});
  lists.push(list);
  const grow = (): void => {
    words.style.removeProperty('height'); words.addClass('pdfr-auto');
    const one = parseFloat(words.ownerDocument.defaultView?.getComputedStyle?.(words).lineHeight ?? '') || 20;
    if (words.scrollHeight) { const h = Math.min(words.scrollHeight, one * LINES + 20) + words.offsetHeight - words.clientHeight; words.removeClass('pdfr-auto'); words.style.height = `${h}px`; }
    does.size();
  };
  const linking = (): void => {
    const l = linkingAt(words.value, words.selectionStart, words.selectionEnd);
    links.show(!l ? [] : o.names(l.query).slice(0, 5).map((n) => ({ text: n.text, small: n.small, run: () => put(linkTo(l, n.link)) })), 0);
  };
  let putting = false;
  /** As if you had typed it: the browser's own command, so that Cmd+Z takes it back. */
  const put = (x: Edit): void => {
    words.focus({ preventScroll: true });
    if (x.from !== x.to || x.insert) {
      putting = true;
      words.setSelectionRange(x.from, x.to);
      let done = false;
      try { done = words.ownerDocument.execCommand(x.insert ? 'insertText' : 'delete', false, x.insert); } catch { /* not in this browser */ }
      if (!done) words.setRangeText(x.insert, x.from, x.to, 'end');
      putting = false;
    }
    words.setSelectionRange(...x.select);
    grow(); linking();
  };
  // The command says "input" before the selection is where it belongs.
  words.addEventListener('input', () => { if (!putting) { grow(); linking(); } });
  let kept: KeymapEventHandler[] = [];
  const freed = (): void => { for (const k of kept) o.scope?.unregister(k); kept = []; };
  // `true`: no command of Obsidian's runs, and the field gets the key. In capitals it is known on a Greek keyboard too.
  words.addEventListener('focus', () => { freed(); if (o.scope) kept = ['B', 'I', 'K'].map((k) => o.scope!.register(['Mod'], k, () => true)); });
  words.addEventListener('blur', () => { freed(); links.show([]); });
  const edit = (e: KeyboardEvent): Edit | null => {
    const t = words.value, a = words.selectionStart, b = words.selectionEnd;
    if (!e.altKey && !e.shiftKey && (Platform.isMacOS ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) {
      // With Greek letters on the keyboard the key still is the one that has a B.
      const k = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key([A-Z])$/.exec(e.code ?? '')?.[1].toLowerCase();
      return k === 'b' ? toggle(t, a, b, '**') : k === 'i' ? toggle(t, a, b, '*') : k === 'k' ? webLink(t, a, b) : null;
    }
    // On many keyboards a bracket is typed with Alt, which Windows calls Ctrl and Alt.
    return e.metaKey || (e.ctrlKey && !e.altKey) || (e.key === 'Backspace' && e.altKey) ? null : typeKey(t, a, b, e.key);
  };
  words.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    const used = (): void => e.preventDefault(), plain = !e.shiftKey && !e.metaKey && !e.ctrlKey, x = edit(e);
    if (x) { used(); put(x); return; }
    if (plain && links.step(e.key)) used();
    else if (plain && (e.key === 'Enter' || e.key === 'Tab') && links.take()) used();
    else if (e.key === 'Escape' && links.open()) { used(); links.show([]); }
    else if (e.key === 'Enter' && !e.shiftKey) { used(); does.finish(e.metaKey || e.ctrlKey); }
    else if (e.key === 'Tab' && e.shiftKey) { used(); links.show([]); does.tags(); }
    else if (e.key === 'Escape') { used(); links.show([]); does.leave(); }
  });
  return { text: () => words.value, focus: () => words.focus({ preventScroll: true }), has: (at) => at === words, close: () => freed() };
}
export const ALL = 'all of it';

interface Item { text: string; small?: string; isNew?: boolean; run(): void }
/** Names below a field: the arrows move, `take` does what the marked one says. */
export function menu(el: HTMLElement, drawn: () => void): { show(items: Item[], at?: number): void; step(key: string): boolean; take(): boolean; open(): boolean; marked(): boolean } {
  let items: Item[] = [], at = -1;
  const draw = (): void => {
    el.empty();
    items.forEach((x, i) => {
      const b = el.createEl('button', { cls: i === at ? 'is-at' : '', attr: { tabindex: '-1' } });
      b.createSpan({ text: x.text });
      if (x.small) b.createEl('small', { text: x.small });
      b.addEventListener('click', () => x.run());
    });
    drawn();
  };
  return {
    show(next, first = -1) { if (!next.length && !items.length) return; items = next; at = next.length ? first : -1; draw(); },
    step(key) {
      const by = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
      if (!by || !items.length) return false;
      at = at < 0 ? (by > 0 ? 0 : items.length - 1) : (at + by + items.length) % items.length;
      draw();
      return true;
    },
    take() { const x = items[at]; x?.run(); return !!x; },
    open: () => items.length > 0,
    marked: () => at >= 0,
  };
}

/** Your text as it reads: the words of its links, without the marks of bold, italic and highlighted. */
export const plainly = (t: string): string => t.replace(/\[\[([^\][]+)\]\]/g, (_, l: string) => name(l)).replace(/\[([^\][]+)\]\([^()\s]*\)/g, '$1')
  .replace(/(\*\*|==)(?=\S)(.+?)\1/g, '$2').replace(/(^|[^\p{L}\p{N}*])\*(?=\S)([^*\n]*?[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1$2');
/** What a link shows: its own words if it has any, else the note's name without the folders. */
export const name = (link: string): string => link.split('|')[1] ?? link.split('/').pop()!;
