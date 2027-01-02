// Literature Reader: marking by touch. What a finger selects, and what it leaves alone; how it looks is not proved here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapter, doc, El, obsidian, page } from './adapter.ts';

const { Selecting } = adapter<any>('src/literature-reader/select.ts');
/** Two paragraphs of ten words, each word 10 wide and each line 20 high. */
function view(byTouch: boolean | null = true) {
  const items = [0, 1].map((n) => ({ str: Array.from({ length: 10 }, (_, i) => `w${n}${i}`).join(' ') })), words = items.flatMap((t, item) => Array.from(t.str.matchAll(/\S+/g), (m) => ({ item, from: m.index, to: m.index + m[0].length })));
  const scroll = new El('div'), box = { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 }; scroll.getBoundingClientRect = () => ({ ...box, top: -200, height: 400, bottom: 200 });
  const sheet = scroll.createDiv(); sheet.getBoundingClientRect = () => box;
  const index = (o: { item: number; offset: number }, end: boolean): number => words.findIndex((w) => w.item === o.item && (end ? o.offset <= w.to : o.offset < w.to));
  const rows = (r: any) => { const a = index(r.from, false), b = index(r.to, true), out = []; for (let l = Math.floor(a / 10); l <= Math.floor(b / 10); l++) out.push({ x0: l === Math.floor(a / 10) ? (a % 10) / 10 : 0, x1: l === Math.floor(b / 10) ? (b % 10 + 1) / 10 : 1, y0: l / 2, y1: (l + 1) / 2 }); return out; };
  const p = { page: 1, book: true, sheet, items, flat: 1, words: () => words, near: (x: number, y: number) => Math.min(1, Math.floor(y * 2)) * 10 + Math.min(9, Math.floor(x * 10)), rows, lines: rows };
  const v: any = { scroll, byTouch: byTouch ?? undefined, typed: false, coming: () => false, update() {}, settle() {}, picks: [] as any[], held: () => v.typed, pageAt: () => p, shown: (n: number) => (n === 1 ? p : undefined), size: () => ({ w: 1, h: 1 }), label: () => ({ text: '' }), put: (e: El) => e, picked: (x: any) => v.picks.push(x), unpick: () => s.clear() }, s = new Selecting(v);
  const fire = (t: string, x = 0, y = 0, more = {}): boolean => { let stopped = false; scroll.fire(t, { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', button: 0, cancelable: true, preventDefault: () => { stopped = true; }, ...more }); return stopped; };
  const said = (x = v.picks.at(-1)): string => x.parts.map((q: any) => items.slice(q.range.from.item, q.range.to.item + 1).map((t, i, all) => t.str.slice(i ? 0 : q.range.from.offset, i === all.length - 1 ? q.range.to.offset : undefined)).join(' ')).join(' ');
  const grips = (): El[] => scroll.children.filter((e: El) => e.hasClass('pdfr-grip')), take = (i: number, x: number, y: number): void => grips()[i].fire('pointerdown', { clientX: x, clientY: y, pointerId: 1, button: 0 });
  return { v, s, fire, said, grips, take };
}

test('a finger that rests on a word takes it; drawn on, all words up to where it is lifted, backwards too', () => {
  const q = view(); assert.ok(q.s.hold(25, 10, 1)); assert.equal(q.v.picks.length, 0, 'the pen waits for the finger'); q.fire('pointerup'); assert.equal(q.said(), 'w02');
  q.s.hold(25, 10, 1); q.fire('pointermove', 55, 10); q.fire('pointermove', 35, 30); q.fire('pointerup'); assert.equal(q.said(), 'w02 w03 w04 w05 w06 w07 w08 w09 w10 w11 w12 w13');
  q.s.hold(75, 10, 1); q.fire('pointermove', 15, 10); q.fire('pointerup'); assert.equal(q.said(), 'w01 w02 w03 w04 w05 w06 w07'); assert.equal(q.v.picks.length, 3, 'once for each');
});
test('the page stands still while a finger selects, and only then; a scroll leaves what is selected', () => {
  const q = view(); assert.equal(q.fire('touchmove'), false); q.s.hold(25, 10, 1); assert.equal(q.fire('touchmove'), true); q.fire('pointerup'); assert.equal(q.fire('touchmove'), false);
  q.fire('pointercancel'); assert.equal(q.grips().length, 2); assert.ok(q.s.ends);
});
test('a handle moves its own end, also where it was chosen for you, and beyond the other end', () => {
  const q = view(); q.s.take({ kind: 'text', parts: [{ page: 1, range: { from: { item: 0, offset: 0 }, to: { item: 0, offset: 39 } } }] }); assert.equal(q.grips().length, 2); const [first] = q.grips();
  // The finger lies below the line it means: what counts is how far it goes.
  q.take(1, 100, 32); q.fire('pointermove', 56, 32); q.fire('pointerup'); assert.equal(q.said(), 'w00 w01 w02 w03 w04 w05');
  q.take(0, 0, -8); assert.equal(q.grips()[0], first, 'the one under the finger is not made anew'); q.fire('pointermove', 32, -8); q.fire('pointerup'); assert.equal(q.said(), 'w03 w04 w05');
  q.take(0, 30, -8); q.fire('pointermove', 85, -8); q.fire('pointerup'); assert.equal(q.said(), 'w05 w06 w07 w08');
  // Only touched: nothing else is selected.
  q.take(1, 90, 32); q.fire('pointerup'); assert.equal(q.said(), 'w05 w06 w07 w08');
});
test('what you have typed in the pen is not lost to a finger; with the mouse, and in books, there are no handles', () => {
  const q = view(); q.s.hold(25, 10, 1); q.fire('pointerup'); q.v.typed = true; assert.equal(q.s.hold(75, 10, 1), false); q.take(1, 30, 32); q.fire('pointermove', 90, 32); q.fire('pointerup'); assert.equal(q.v.picks.length, 1);
  for (const by of [false, null]) { const m = view(by); m.fire('pointerdown', 25, 10, { pointerType: 'mouse' }); m.fire('pointermove', 55, 10); m.fire('pointerup'); assert.equal(m.said(), 'w02 w03 w04 w05'); assert.equal(m.grips().length, 0); m.fire('pointerdown', 25, 10); m.fire('pointermove', 55, 10); m.fire('pointerup'); assert.equal(m.v.picks.length, 1, 'a finger scrolls'); }
});

const { TapeView } = adapter<any>('src/literature-reader/tape-view.ts'), rest = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** What the tape listens to on its page; `windows`: a window that knows who listens, and the one the tab is moved to. */
function tape() {
  const v: any = Object.create(TapeView.prototype), held: number[][] = [], made = (): any => { const on = new Set<any>(); return { ...doc.win, on, setTimeout, clearTimeout, addEventListener: (_t: string, f: any) => on.add(f), removeEventListener: (_t: string, f: any) => on.delete(f) }; }, windows = [made(), made()];
  v.contentEl = page(); v.contentEl.win = windows[0]; v.contentEl.onWindowMigrated = (f: any) => { v.migrate = (to: any) => { v.contentEl.win = to; f(to); }; return () => {}; };
  const ends: (() => void)[] = []; v.register = (f: () => void) => ends.push(f); v.registerDomEvent = (el: any, t: string, f: any) => el.addEventListener(t, f);
  v.doc = {}; v.taken = null; v.touched = false; v.selecting = { hold: (...a: number[]) => { held.push(a); return true; } };
  const pass = v.contentEl.createDiv({ cls: 'pdfr-pass' }), fire = (t: string, x: number, y: number, more = {}): void => v.contentEl.fire(t, { target: pass, clientX: x, clientY: y, pointerId: 1, isPrimary: true, pointerType: 'touch', button: 0, stopImmediatePropagation() {}, ...more });
  return { v, held, fire, windows, ends };
}
test('two fingers on the page never select: not a pinch, not one beside the finger that selects; one that rests does', async () => {
  const q = tape(), two = { pointerId: 2, isPrimary: false }; q.v.touches();
  q.fire('pointerdown', 20, 20); q.fire('pointerdown', 80, 90, two); await rest(500); assert.deepEqual(q.held, []);
  q.fire('pointerup', 80, 90, two); q.fire('pointerup', 20, 20);
  q.fire('pointerdown', 20, 20); await rest(500); q.fire('pointerdown', 80, 90, two); await rest(500); assert.deepEqual(q.held, [[20, 20, 1]]);
  // The first one is lifted, its click means nothing more, though the second has come since.
  let stopped = false; q.fire('pointerup', 20, 20); q.fire('click', 20, 20, { stopImmediatePropagation: () => { stopped = true; } }); assert.ok(stopped);
});
test('the tab is moved to a window of its own, and back: a click there is heard, once, and a finger that rests is too', async () => {
  const q = tape(), [a, b] = q.windows; const open = Object.getPrototypeOf(TapeView.prototype), was = open.onOpen; open.onOpen = async () => {}; try { await q.v.onOpen(); } finally { open.onOpen = was; }
  assert.deepEqual([a.on.size, b.on.size], [1, 0]); q.v.migrate(b); assert.deepEqual([a.on.size, b.on.size], [0, 1]); let heard = 0; q.v.lowered = () => { heard++; }; for (const f of b.on) f({}); assert.equal(heard, 1);
  a.setTimeout = () => { throw new Error('the window he left'); }; q.fire('pointerdown', 20, 20); await rest(500); assert.equal(q.held.length, 1);
  q.v.migrate(a); assert.deepEqual([a.on.size, b.on.size], [1, 0]); for (const f of q.ends) f(); assert.deepEqual([a.on.size, b.on.size], [0, 0]);
});

/** A page as it is built: a highlight lies over the passages, beside them in the page and not in one. */
function marked() {
  const q = tape(), did: string[] = [], scroll = q.v.contentEl.createDiv({ cls: 'pdfr-scroll' }), sheet = scroll.createDiv({ cls: 'pdfr-sheet' }), prose = sheet.createDiv({ cls: 'pdfr-prose' });
  const passes = [0, 1].map((i) => { const e = prose.createDiv({ cls: 'pdfr-pass' }); e.dataset.pass = String(i); return e; }), m = sheet.createDiv({ cls: 'pdfr-m' }); m.dataset.mark = 'm1'; const colour = m.createDiv();
  // Two passages, one above the other; the highlight lies in the second.
  q.v.doc = { all: [0, 1].map((item) => ({ page: 1, item, text: 'some words' })), these: (a: number, b: number) => [a, b], sentenceAt: () => ({ from: 0, to: 4 }), time: () => 0 };
  q.v.wordAt = (_x: number, y: number) => ({ s: { page: 1 }, w: { item: y < 50 ? 0 : 1, from: 0, to: 4 } });
  q.v.edit = (id: string) => { did.push(`open ${id}`); q.v.pen = { held: () => false, close() {} }; }; q.v.unpick = () => { did.push('let go'); q.v.pen = null; q.v.taken = null; };
  q.v.choose = (parts: any) => { did.push(`choose ${JSON.stringify(parts)}`); q.v.pen = { held: () => false, close() {} }; }; q.v.touched = true;
  const tap = (target: El, y: number): string[] => { did.length = 0; q.v.tapped({ target, clientX: 10, clientY: y }); return [...did]; };
  return { ...q, tap, passes, colour, prose };
}
test('a tap on a highlight opens it: later, after a tap elsewhere, and while another passage is chosen', () => {
  const q = marked(); assert.deepEqual(q.tap(q.colour, 80), ['let go', 'open m1']);
  // Its pen is open: a tap beside it closes that and takes nothing; the next one on the highlight opens it again.
  assert.deepEqual(q.tap(q.passes[0], 20), ['let go']); assert.deepEqual(q.tap(q.colour, 80), ['let go', 'open m1']); q.tap(q.passes[0], 20);
  assert.deepEqual(q.tap(q.passes[0], 20), ['choose [0,0]']); assert.deepEqual(q.tap(q.colour, 80), ['let go', 'open m1']);
});
test('a finger that rests on highlighted words selects there too, and the phone offers no menu of its own', async () => {
  const q = marked(); q.v.touches(); q.fire('pointerdown', 10, 80, { target: q.colour }); await rest(500); assert.deepEqual(q.held, [[10, 80, 1]]);
  let stopped = false; q.fire('contextmenu', 10, 80, { target: q.colour, preventDefault: () => { stopped = true; } }); assert.ok(stopped);
});
test('with the mouse: a right-click on highlighted words offers to correct them', () => {
  const q = marked(), was = obsidian.Menu; let asked = false; q.v.touched = false; obsidian.Menu = class { addItem(): unknown { return this; } showAtMouseEvent(): void { /* not drawn here */ } };
  q.v.menuOn({ target: q.colour, clientX: 10, clientY: 80, preventDefault: () => { asked = true; } }); assert.ok(asked);
  asked = false; q.v.menuOn({ target: q.prose, clientX: 10, clientY: 80, preventDefault: () => { asked = true; } }); assert.equal(asked, false); obsidian.Menu = was;
});
test('on a phone the pen finds its place once more when the keyboard has come up', () => {
  const q = tape(), was = obsidian.Platform.isPhone; let sized!: () => void, gone = 0, placed = 0;
  q.v.whole = page(); q.v.replace = () => { placed++; }; q.v.contentEl.win.ResizeObserver = class { constructor(f: () => void) { sized = f; } observe(): void { /* told by hand */ } disconnect(): void { gone++; } };
  obsidian.Platform.isPhone = true; try { q.v.touches(); } finally { obsidian.Platform.isPhone = was; }
  sized(); assert.equal(placed, 0); q.v.pen = {}; q.v.whole.addClass('is-writing'); sized(); assert.equal(placed, 1); for (const f of q.ends) f(); assert.equal(gone, 1);
});
