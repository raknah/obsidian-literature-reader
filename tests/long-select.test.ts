// Literature Reader: selecting far, through sections and pages that the view takes away and draws. The view, the pen and the selection are the real ones; only the pages are made up here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapter, El } from './adapter.ts';
import { host as plainHost } from './literature-reader.ts';

const { ReaderView } = adapter<any>('src/literature-reader/view.ts'), { EpubView } = adapter<any>('src/literature-reader/epub-view.ts'), { TapeView } = adapter<any>('src/literature-reader/tape-view.ts'), { Selecting } = adapter<any>('src/literature-reader/select.ts');
const rest = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms)), TALL = 400, PANE = 300, LINES = 20;
const name = (page: number, line: number, word: number): string => `p${page}l${line}w${word}`;
const from = (a: [number, number, number], b: [number, number, number]): string => { const out: string[] = [], at = ([p, l, w]: number[]): number => (p * LINES + l) * 10 + w; for (let i = at(a); i <= at(b); i++) out.push(name(Math.floor(i / 10 / LINES), Math.floor(i / 10) % LINES, i % 10)); return out.join(' '); };

/** Forty pages of 20 lines, each line 20 high and of ten words 10 wide; the pane is 300 high. */
function view(kind: 'tape' | 'book' | 'pages', touch = false) {
  const View = kind === 'tape' ? TapeView : kind === 'book' ? EpubView : ReaderView, h: any = plainHost(), picks: any[] = [], N = 40;
  Object.assign(h, { prefs: () => ({ colors: [{ id: 'idea', name: 'Idea', hex: '#19b5b8' }] }), names: () => () => [], writing: () => null, own: () => null, home: () => null, refer() {}, word: () => undefined, capture() {} });
  const v = new View({ app: { workspace: { on() {} } } }, h);
  v.app = { workspace: { on() {} } }; v.file = { path: 'a', basename: 'a' }; v.doc = { pages: N, hyphenated: new Set(), divided: new Set(), nonsense: () => false }; v.state = {}; v.touched = touch;
  v.contentEl.clientWidth = 100; v.contentEl.clientHeight = PANE;
  v.scroll = v.contentEl.createDiv({ cls: 'pdfr-scroll' }); v.inner = v.scroll.createDiv(); v.scroll.getBoundingClientRect = v.contentEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: PANE, right: 100, bottom: PANE });
  v.sizes = Array.from({ length: N }, () => ({ w: 100, h: TALL })); v.dims = v.sizes.map((_: any, i: number) => ({ top: i * TALL, left: 0, w: 100, h: TALL, scale: 1, crop: { x: 0, y: 0, w: 1, h: 1 } }));
  let stuck: number[] = [], go: (() => void)[] = [];
  v.make = (page: number) => {
    const el = v.inner.createDiv({ cls: 'pdfr-page' }), sheet = el.createDiv(), box = () => { const top = (page - 1) * TALL - v.scroll.scrollTop; return { left: 0, top, width: 100, height: TALL, right: 100, bottom: top + TALL }; };
    sheet.getBoundingClientRect = box;
    const items = Array.from({ length: LINES }, (_, l) => ({ str: Array.from({ length: 10 }, (_x, i) => name(page, l, i)).join(' '), x: 0, y: l, w: 1, h: 1 })), all = items.flatMap((t, item) => Array.from(t.str.matchAll(/\S+/g), (m) => ({ item, from: m.index, to: m.index + m[0].length, box: { x: 0, y: item / LINES, w: 1, h: 1 / LINES } })));
    const rows = (r: any): any[] => { if (!p.scale) return []; const n = (o: any): number => items[o.item].str.slice(0, o.offset).split(' ').length; return [[r.from.item, (n(r.from) - 1) / 10, 1], [r.to.item, 0, n(r.to) / 10]].map(([l, x0, x1]) => ({ x0: l === r.from.item ? (n(r.from) - 1) / 10 : x0, x1, y0: l / LINES, y1: (l + 1) / LINES })); };
    const p: any = { page, el, sheet, book: kind !== 'pages', crop: { x: 0, y: 0, w: 1, h: 1 }, items: [], links: [], scale: 0, flat: 1, words: () => (p.scale ? all : []), near: (x: number, y: number) => (p.scale ? Math.min(LINES - 1, Math.floor(y * LINES)) * 10 + Math.min(9, Math.floor(x * 10)) : -1), rows, lines: rows, place() {}, drop: () => el.remove(),
      draw: async () => { await (stuck.includes(page) ? new Promise<void>((ok) => { go.push(ok); }) : undefined); p.items = items; p.scale = 1; } };
    return p;
  };
  v.drawHighlights = v.drawHits = v.glowing = v.drawMap = v.tell = v.layout = () => {}; v.labels = { of: () => ({ text: '' }) }; v.label = () => ({ text: '', sure: true }); v.place = (dy = 0) => { const t = v.scroll.scrollTop + dy; return { page: Math.max(1, Math.min(N, Math.floor(t / TALL) + 1)), y: 0 }; };
  v.margin = () => ''; v.offer = () => {}; v.corrects = () => undefined; v.replace = () => {};
  const opens = v.picked.bind(v); v.picked = (p: any) => { picks.push(p); opens(p); };
  const s = v.selecting = new Selecting(v); v.update();
  const fire = (t: string, x = 0, y = 0, more = {}): void => v.scroll.fire(t, { clientX: x, clientY: y, pointerId: 1, pointerType: touch ? 'touch' : 'mouse', button: 0, cancelable: true, ...more });
  const scroll = async (to: number, wait = true): Promise<void> => { v.scroll.scrollTop = to; v.scrolled(); if (wait) await rest(); };
  const said = (p = picks.at(-1)): string => p.parts.map((q: any) => { const t = v.shown(q.page).items; return t.slice(q.range.from.item, q.range.to.item + 1).map((l: any, i: number, all: any[]) => l.str.slice(i ? 0 : q.range.from.offset, i === all.length - 1 ? q.range.to.offset : undefined)).join(' '); }).join(' ');
  const begin = (x: number, y: number): void => { if (touch) s.hold(x, y, 1); else { fire('pointerdown', x, y); fire('pointermove', x + 5, y); } };
  return { v, s, h, picks, fire, scroll, said, begin, stand: () => [...v.drawn.keys()].sort((a: number, b: number) => a - b), grips: (): El[] => v.scroll.children.filter((e: El) => e.hasClass('pdfr-grip')), hold: (...n: number[]) => { stuck = n; }, free: async () => { stuck = []; for (const f of go.splice(0)) f(); await rest(); } };
}

for (const kind of ['tape', 'book', 'pages'] as const) for (const touch of kind === 'tape' ? [false, true] : [false]) {
  const by = `${kind}, by ${touch ? 'finger' : 'mouse'}`;
  test(`${by}: from where he began to where he let go, however far; the pages between stay, and go with the selection`, async () => {
    for (const far of [1, 3, 30]) {
      const q = view(kind, touch); await q.scroll(200); q.begin(25, 150); // line 17 of page 1
      for (let n = 1; n <= far; n++) { await q.scroll(200 + n * TALL); q.fire('pointermove', 55, 150); }
      q.fire('pointerup', 55, 150); await rest();
      assert.equal(q.picks.length, 1); assert.equal(q.said(), from([1, 17, 2], [1 + far, 17, 5])); for (let n = 1; n <= 1 + far; n++) assert.ok(q.stand().includes(n), `page ${n}`);
      q.v.unpick(); await rest(); assert.ok(q.stand().length <= 4, `stand: ${q.stand()}`);
      // Backwards.
      q.begin(55, 150); for (let n = far; n >= 0; n--) { await q.scroll(200 + n * TALL); q.fire('pointermove', 25, 150); }
      q.fire('pointerup', 25, 150); await rest(); assert.equal(q.said(), from([1, 17, 2], [1 + far, 17, 5]));
    }
  });
  test(`${by}: he is faster than the pages are drawn: the pen waits for them, and has the words where he let go`, async () => {
    const q = view(kind, touch); await q.scroll(200); q.begin(25, 150); q.hold(3, 4, 5, 6, 7);
    await q.scroll(200 + 5 * TALL); q.fire('pointermove', 55, 150); q.fire('pointerup', 55, 150); await rest(); assert.equal(q.picks.length, 0);
    // The page rolls on a little by itself.
    await q.scroll(240 + 5 * TALL); await q.free(); await rest(); assert.equal(q.picks.length, 1); assert.equal(q.said(), from([1, 17, 2], [6, 17, 5]));
    // Let go before all is there: nothing opens later.
    q.v.unpick(); q.begin(25, 150); q.hold(8, 9, 10, 11, 12); await q.scroll(240 + 9 * TALL); q.fire('pointermove', 55, 150); q.fire('pointerup', 55, 150); q.v.unpick(); await q.free(); assert.equal(q.picks.length, 1); assert.equal(q.s.span(), null);
  });
}
test('a book in whose middle a page cannot be drawn: the pen opens all the same', async () => {
  const q = view('pages'); await q.scroll(200); const make = q.v.make; q.v.make = (n: number) => { const p = make(n); if (n === 3) p.draw = async () => { p.scale = 1; p.words = () => []; }; return p; };
  q.begin(25, 150); await q.scroll(200 + 6 * TALL); q.fire('pointermove', 55, 150); q.fire('pointerup', 55, 150); await rest(); assert.equal(q.picks.length, 1); assert.equal(q.picks[0].parts.map((p: any) => p.page).join(), '1,2,4,5,6,7');
});
test('by touch: scrolled far away and back, the selection, the pen and both handles are there, and a handle moves its end', async () => {
  const q = view('tape', true); await q.scroll(200); q.begin(25, 150); q.fire('pointermove', 55, 190); q.fire('pointerup'); assert.equal(q.said(), from([1, 17, 2], [1, 19, 5])); assert.ok(q.v.pen);
  await q.scroll(20 * TALL); assert.equal(q.v.pen, null, 'no pen without its passage'); assert.equal(q.grips().length, 2); assert.ok(q.stand().includes(1)); assert.equal(q.v.busy(), false);
  await q.scroll(200); assert.ok(q.v.pen); assert.equal(q.said(), from([1, 17, 2], [1, 19, 5])); assert.equal(q.grips().length, 2);
  q.grips()[1].fire('pointerdown', { clientX: 60, clientY: 200, pointerId: 7, button: 0 }); await q.scroll(200 + 2 * TALL); q.fire('pointermove', 60, 160, { pointerId: 7 }); q.fire('pointerup', 60, 160, { pointerId: 7 }); await rest();
  assert.ok(q.said().startsWith('p1l17w2 ') && q.said().split(' ').at(-1)!.startsWith('p3'), q.said().slice(-20));
  // The other end, from where its page is out of sight.
  await q.scroll(200); q.grips()[0].fire('pointerdown', { clientX: 20, clientY: 150, pointerId: 8, button: 0 }); q.fire('pointermove', 20, 110, { pointerId: 8 }); q.fire('pointerup', 20, 110, { pointerId: 8 }); await rest(); assert.ok(q.said().startsWith('p1l15w2 ') && q.said().split(' ').at(-1)!.startsWith('p3'), q.said());
});
test('by touch: back to the voice lets go what was left behind, so that the page goes along again; the mouse lets it go by scrolling, as before', async () => {
  const q = view('tape', true); await q.scroll(200); q.begin(25, 150); q.fire('pointerup'); await q.scroll(20 * TALL); assert.ok(q.s.gone);
  q.v.audio = { playing: true, time: 0 }; q.v.bring = () => {}; q.v.follows = false; q.v.along(); assert.equal(q.s.gone, null); assert.equal(q.s.span(), null); assert.equal(q.grips().length, 0); await rest(); assert.ok(!q.stand().includes(1)); await q.scroll(200); assert.equal(q.v.pen, null);
  for (const kind of ['tape', 'book', 'pages'] as const) { const m = view(kind); await m.scroll(200); m.begin(25, 150); m.fire('pointerup', 30, 150); assert.ok(m.v.pen); await m.scroll(20 * TALL); assert.equal(m.v.pen, null); assert.equal(m.s.span(), null); assert.ok(m.s.ends, 'Shift and a click go on from there'); assert.ok(!m.stand().includes(1)); }
});
test('words you have typed: the passage stays drawn and marked while you look elsewhere, and its words are all there', async () => {
  const q = view('pages'); await q.scroll(200); q.begin(25, 150); await q.scroll(200 + TALL); q.fire('pointermove', 55, 150); q.fire('pointerup', 55, 150); await rest();
  q.v.held = () => true; await q.scroll(30 * TALL); assert.ok(q.v.pen); assert.ok(q.stand().includes(1) && q.stand().includes(2)); assert.equal(q.said(), from([1, 17, 2], [2, 17, 5]));
});
test('only the finger, pen or mouse that began counts: another one neither moves the end nor lets go', async () => {
  const q = view('tape', true); await q.scroll(200); q.begin(25, 150); q.fire('pointermove', 35, 150); q.fire('pointermove', 85, 250, { pointerId: 2 }); q.fire('pointerup', 85, 250, { pointerId: 2 }); assert.equal(q.picks.length, 0);
  q.fire('pointercancel', 0, 0, { pointerId: 2 }); q.fire('pointerdown', 85, 250, { pointerId: 3, pointerType: 'mouse' }); q.fire('pointerup', 35, 150); assert.equal(q.said(), from([1, 17, 2], [1, 17, 3]));
});
test('a pen on a screen selects like the mouse, and the page stands still under it; a finger still scrolls', async () => {
  for (const kind of ['tape', 'book', 'pages'] as const) {
    const q = view(kind), pen = { pointerType: 'pen', pointerId: 5 }, still = (): boolean => { let is = false; q.fire('touchmove', 0, 0, { preventDefault: () => { is = true; } }); return is; }; await q.scroll(200);
    q.fire('pointerdown', 25, 150, { pointerType: 'touch' }); assert.equal(still(), false); q.fire('pointerup', 25, 150, { pointerType: 'touch' });
    q.fire('pointerdown', 25, 150, pen); assert.equal(still(), true, 'from the first movement: later the browser does not ask'); q.fire('pointermove', 55, 150, pen); q.fire('pointerup', 55, 150, pen); assert.equal(still(), false); assert.equal(q.said(), from([1, 17, 2], [1, 17, 5]));
  }
});
