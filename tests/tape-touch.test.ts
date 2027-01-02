// Literature Reader: marking by touch. What a finger selects, and what it leaves alone; how it looks is not proved here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapter, El } from './adapter.ts';

const { Selecting } = adapter<any>('src/literature-reader/select.ts');
/** Two paragraphs of ten words, each word 10 wide and each line 20 high. */
function view(byTouch: boolean | null = true) {
  const items = [0, 1].map((n) => ({ str: Array.from({ length: 10 }, (_, i) => `w${n}${i}`).join(' ') })), words = items.flatMap((t, item) => Array.from(t.str.matchAll(/\S+/g), (m) => ({ item, from: m.index, to: m.index + m[0].length })));
  const scroll = new El('div'), box = { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 }; scroll.getBoundingClientRect = () => ({ ...box, top: -200, height: 400, bottom: 200 });
  const sheet = scroll.createDiv(); sheet.getBoundingClientRect = () => box;
  const index = (o: { item: number; offset: number }, end: boolean): number => words.findIndex((w) => w.item === o.item && (end ? o.offset <= w.to : o.offset < w.to));
  const rows = (r: any) => { const a = index(r.from, false), b = index(r.to, true), out = []; for (let l = Math.floor(a / 10); l <= Math.floor(b / 10); l++) out.push({ x0: l === Math.floor(a / 10) ? (a % 10) / 10 : 0, x1: l === Math.floor(b / 10) ? (b % 10 + 1) / 10 : 1, y0: l / 2, y1: (l + 1) / 2 }); return out; };
  const p = { page: 1, book: true, sheet, items, flat: 1, words: () => words, near: (x: number, y: number) => Math.min(1, Math.floor(y * 2)) * 10 + Math.min(9, Math.floor(x * 10)), rows, lines: rows };
  const v: any = { scroll, byTouch: byTouch ?? undefined, typed: false, picks: [] as any[], held: () => v.typed, pageAt: () => p, shown: (n: number) => (n === 1 ? p : undefined), size: () => ({ w: 1, h: 1 }), label: () => ({ text: '' }), put: (e: El) => e, picked: (x: any) => v.picks.push(x), unpick: () => s.clear() }, s = new Selecting(v);
  const fire = (t: string, x = 0, y = 0, more = {}): boolean => { let stopped = false; scroll.fire(t, { clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', button: 0, cancelable: true, preventDefault: () => { stopped = true; }, ...more }); return stopped; };
  const said = (x = v.picks.at(-1)): string => x.parts.map((q: any) => items.slice(q.range.from.item, q.range.to.item + 1).map((t, i, all) => t.str.slice(i ? 0 : q.range.from.offset, i === all.length - 1 ? q.range.to.offset : undefined)).join(' ')).join(' ');
  const grips = (): El[] => scroll.children.filter((e: El) => e.hasClass('pdfr-grip')), take = (i: number, x: number, y: number): void => grips()[i].fire('pointerdown', { clientX: x, clientY: y, pointerId: 1, button: 0 });
  return { v, s, fire, said, grips, take };
}

test('a finger that rests on a word takes it; drawn on, all words up to where it is lifted, backwards too', () => {
  const q = view(); assert.ok(q.s.hold(25, 10)); assert.equal(q.v.picks.length, 0, 'the pen waits for the finger'); q.fire('pointerup'); assert.equal(q.said(), 'w02');
  q.s.hold(25, 10); q.fire('pointermove', 55, 10); q.fire('pointermove', 35, 30); q.fire('pointerup'); assert.equal(q.said(), 'w02 w03 w04 w05 w06 w07 w08 w09 w10 w11 w12 w13');
  q.s.hold(75, 10); q.fire('pointermove', 15, 10); q.fire('pointerup'); assert.equal(q.said(), 'w01 w02 w03 w04 w05 w06 w07'); assert.equal(q.v.picks.length, 3, 'once for each');
});
test('the page stands still while a finger selects, and only then; a scroll leaves what is selected', () => {
  const q = view(); assert.equal(q.fire('touchmove'), false); q.s.hold(25, 10); assert.equal(q.fire('touchmove'), true); q.fire('pointerup'); assert.equal(q.fire('touchmove'), false);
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
  const q = view(); q.s.hold(25, 10); q.fire('pointerup'); q.v.typed = true; assert.equal(q.s.hold(75, 10), false); q.take(1, 30, 32); q.fire('pointermove', 90, 32); q.fire('pointerup'); assert.equal(q.v.picks.length, 1);
  for (const by of [false, null]) { const m = view(by); m.fire('pointerdown', 25, 10, { pointerType: 'mouse' }); m.fire('pointermove', 55, 10); m.fire('pointerup'); assert.equal(m.said(), 'w02 w03 w04 w05'); assert.equal(m.grips().length, 0); m.fire('pointerdown', 25, 10); m.fire('pointermove', 55, 10); m.fire('pointerup'); assert.equal(m.v.picks.length, 1, 'a finger scrolls'); }
});
