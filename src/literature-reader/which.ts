/** "Which work is this?": your own notes first, then what the catalogue knows. Enter takes the first. */
import type { Work } from './library.ts';

export interface OwnNote { path: string; name: string }
export interface WhichOptions {
  words: string;
  /** Search at once: you have just asked for it. Otherwise the words wait for your press, and leave the device only when you press or type. */
  now: boolean;
  notes(q: string): OwnNote[];
  /** `show` gets all that is found so far, each time a catalogue has answered. Throws when none can be reached. */
  search(q: string, show: (works: Work[]) => void): Promise<void>;
  /** What stands first while the field is empty. */
  first?: { name: string; small: string; take: () => void };
  /** Without its own heading, in a window that has one. */
  head?: boolean;
  /** What the field takes, if it is more than a work. */
  asks?: string;
  onWork(w: Work): void; onNote(path: string): void;
  /** Left out when there is a note already. */
  onHand?(): void; onLater?(): void;
}
/** How long you have stopped typing before a search goes out. */
const PAUSE = 450;

export function looking(el: HTMLElement): void {
  el.empty(); el.addClass('pdfr-which');
  el.createDiv({ cls: 'pdfr-which-in' }).createDiv({ cls: 'pdfr-looking', text: 'Finding the reference', attr: { role: 'status' } });
}

/** A question with a few answers and nothing to search for. */
export function choose(el: HTMLElement, title: string, text: string, answers: { name: string; small: string; take(): void }[]): void {
  el.empty(); el.addClass('pdfr-which');
  const box = el.createDiv({ cls: 'pdfr-which-in' });
  box.createEl('h2', { text: title }); box.createEl('p', { text });
  const list = box.createDiv({ cls: 'pdfr-found' });
  for (const a of answers) { const b = list.createEl('button'); b.createEl('b', { text: a.name }); b.createEl('small', { text: a.small }); b.addEventListener('click', () => a.take()); }
}

/** Gives back a function that stops it. */
export function openWhich(el: HTMLElement, o: WhichOptions): () => void {
  el.empty(); el.addClass('pdfr-which');
  const box = el.createDiv({ cls: 'pdfr-which-in' });
  if (o.head !== false) { box.createEl('h2', { text: 'Which work is this?' }); box.createEl('p', { text: 'Your choice fills in its note.' }); }
  const f = box.createEl('input', { type: 'text', value: o.words, attr: { placeholder: o.asks ?? 'Title, author, DOI or ISBN', 'aria-label': o.asks ?? 'Title, author, DOI or ISBN', spellcheck: 'false', autocomplete: 'off', enterkeyhint: 'search' } });
  const list = box.createDiv({ cls: 'pdfr-found' });
  let turn = 0, timer = 0, at = 0, open = true, rows: { b: HTMLElement; take(): void }[] = [], asked: Promise<void> | null = null;

  const stop = (): void => { open = false; turn++; window.clearTimeout(timer); };
  const mark = (): void => rows.forEach((r, i) => r.b.toggleClass('is-at', i === at));
  const row = (title: string, small: string, take: () => void): void => {
    const b = list.createEl('button');
    b.createEl('b', { text: title }); b.createEl('small', { text: small });
    const go = (): void => { if (!open) return; stop(); take(); };
    b.addEventListener('click', go); rows.push({ b, take: go });
  };
  const show = (works: Work[], say: string, more = false): void => {
    const was = rows.length > 1 ? at : 0;
    list.empty(); rows = []; at = 0;
    if (o.first && !f.value.trim()) row(o.first.name, o.first.small, o.first.take);
    for (const n of o.notes(f.value)) row(n.name, 'Your note', () => o.onNote(n.path));
    for (const w of works) row(w.title, [w.authors.slice(0, 3).join(', '), w.year].filter(Boolean).join(', '), () => o.onWork(w));
    if (say) list.createEl('p', { text: say, attr: { role: 'status' } });
    // More below: you may have gone down the list already.
    if (more && was < rows.length) at = was;
    mark();
  };
  const search = (): Promise<void> => {
    window.clearTimeout(timer);
    const mine = ++turn, q = f.value.trim();
    if (!q) { show([], ''); return Promise.resolve(); }
    show([], 'Searching');
    let found: Work[] = [];
    const run = o.search(q, (works) => { if (mine === turn) { const more = !!found.length; found = works; show(works, 'Searching', more); } }).then(
      () => { if (mine === turn) show(found, found.length || o.notes(q).length ? '' : 'Nothing found. Try the author, or fill it in by hand.', true); },
      () => { if (mine === turn) show([], `The catalogues cannot be reached. Try again${o.onLater ? ', fill it in by hand, or decide later' : ' or fill it in by hand'}.`); },
    ).finally(() => { if (asked === run) asked = null; });
    return (asked = run);
  };

  f.addEventListener('input', () => { turn++; asked = null; show([], ''); window.clearTimeout(timer); timer = window.setTimeout(() => void search(), PAUSE); });
  f.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step && rows.length) { e.preventDefault(); at = (at + step + rows.length) % rows.length; mark(); }
    else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (rows.length) rows[at].take(); else if (!asked) void search();
    }
  });
  if (o.onHand) box.createEl('button', { cls: 'pdfr-other', text: 'Fill in by hand' }).addEventListener('click', () => { if (open) o.onHand!(); });
  if (o.onLater) box.createEl('button', { cls: 'pdfr-other', text: 'Decide later' }).addEventListener('click', () => { if (open) { stop(); o.onLater!(); } });
  if (o.now) void search(); else {
    show([], '');
    // Words you did not type yourself: taken from the file, they go out only at your press. Below your notes, so Enter takes those first.
    if (o.words) {
      const b = list.createEl('button');
      b.createEl('b', { text: 'Search for these words' }); b.createEl('small', { text: 'Sends them to the catalogues' });
      const go = (): void => { if (open && !asked) void search(); };
      b.addEventListener('click', go); rows.push({ b, take: go }); mark();
    }
  }
  return stop;
}
