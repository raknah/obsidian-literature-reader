// Literature Reader: reading options. What is chosen, what is kept, and what a PDF does with it. How it looks is not proved here.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adapter, El, TFile } from './adapter.ts';
import { host, lib, open, reset, rest } from './literature-reader.ts';
import { BOOK_LOOK, bookLook, changed, fitOf, fontName, graded, gradesOf, PDF_ALL, PDF_ONE, RANGES, stepped, styleOf } from '../src/core/reading-look.ts';

beforeEach(reset);
const says = (e: any): string => e.all().map((x: any) => x.text).join(' ');
const labelled = (v: any, label: string): any => v.contentEl.querySelector('.pdfr-look').all().find((e: any) => e.attrs['aria-label'] === label);

test('steps go to round values, from wherever it stands, and end at the ends', () => {
  assert.equal(stepped(1, 1, PDF_ALL), 1.1); assert.equal(stepped(1.1, 1, PDF_ALL), 1.2); assert.equal(stepped(1.1, -1, PDF_ALL), 1);
  // What stands on the page is a hair beside the step, whole pixels being what they are: a press must still be seen.
  assert.equal(stepped(0.9999937, 1, PDF_ALL), 1.1); assert.equal(stepped(1.0000063, -1, PDF_ALL), 0.9); assert.equal(stepped(0.899, 1, PDF_ONE), 1); assert.equal(stepped(1.7999, 1, PDF_ALL), null); assert.equal(stepped(0.6001, -1, PDF_ALL), null);
  assert.equal(stepped(1.166, 1, PDF_ALL), 1.2); assert.equal(stepped(0.83, -1, PDF_ALL), 0.8);
  assert.equal(stepped(1.8, 1, PDF_ALL), null); assert.equal(stepped(0.6, -1, PDF_ALL), null); assert.equal(stepped(0, -1, RANGES.letters), null);
  for (const r of Object.values(RANGES)) { let v: number | null = r.least, n = 0; while (v !== null && n++ < 99) { const up: number | null = stepped(v, 1, r); if (up !== null) assert.ok(up > v); v = up; } assert.ok(n < 99); }
});
test('what is on the disk is made whole; only what differs is kept', () => {
  for (const bad of [undefined, null, 7, 'x', [], { size: 'big', line: NaN, par: '1', align: 'middle', paper: 'pink', font: 3 }]) assert.deepEqual(bookLook(bad), BOOK_LOOK);
  const l = bookLook({ size: 99, line: 0, font: 'A"; } body { x', paper: 'sepia', hyphens: false, later: 1 });
  assert.equal(l.size, 3); assert.equal(l.line, 1.1); assert.doesNotMatch(l.font, /["';{}]/); assert.equal(l.paper, 'sepia');
  assert.deepEqual(changed(bookLook({ size: 1, line: 1.8 })), { line: 1.8 }); assert.deepEqual(changed(BOOK_LOOK), {});
  assert.equal(fontName('  "Gill   Sans" '), 'Gill Sans'); assert.equal(fitOf('page'), 'page'); assert.equal(fitOf(99), PDF_ONE.most); assert.equal(fitOf('x'), undefined); assert.equal(fitOf(NaN), undefined);
});
test('a font and a gap that are not chosen leave the text as it was', () => {
  const s = styleOf(BOOK_LOOK); assert.equal(s['--pdfr-face'], null); assert.equal(s['--pdfr-par'], null); assert.equal(s['--pdfr-line'], '1.6');
  assert.match(styleOf({ ...BOOK_LOOK, font: 'Charter', par: 0 })['--pdfr-face']!, /^"Charter", /); assert.equal(styleOf({ ...BOOK_LOOK, par: 0 })['--pdfr-par'], '0em');
});

test('weights: only steps that do something; what a font lacks between regular and bold is drawn', () => {
  const by = (...w: number[]) => gradesOf((x) => w[x / 100 - 3]);
  assert.deepEqual(by(1, 2, 3, 4, 5), { all: [300, 400, 500, 600, 700], own: true });
  assert.deepEqual(by(2, 2, 3, 4, 4), { all: [400, 500, 700], own: true });
  const two = by(2, 2, 2, 3, 3); assert.deepEqual(two, { all: [400, 500, 600, 700], own: false });
  assert.equal(graded(300, two), 400); assert.equal(graded(600, by(2, 2, 3, 4, 4)), 500);
  const of = (weight: any, g?: any) => { const s = styleOf({ ...BOOK_LOOK, weight }, g); return [s['--pdfr-weight'], s['--pdfr-hair'], s['--pdfr-bold']]; };
  assert.deepEqual(of(null), [null, null, null]); assert.deepEqual(of(300), ['300', null, '500']); assert.deepEqual(of(600), ['600', null, '800']);
  assert.deepEqual(of(null, two), [null, null, '700']); assert.deepEqual(of(300, two), ['400', null, '700']); assert.deepEqual(of(700, two), ['700', null, '900']);
  const [w, thin, bold] = of(500, two), thick = of(600, two)[1]; assert.equal(w, '400'); assert.equal(bold, '700'); assert.match(thin!, /^0\.\d+em$/); assert.ok(parseFloat(thick!) > parseFloat(thin!));
  for (const bad of ['500', 450, 900, NaN]) assert.equal(bookLook({ weight: bad }).weight, null); assert.equal(bookLook({ weight: 500 }).weight, 500);
});

test('held back by the pane, a PDF still grows: this one alone, and the pane moves sideways', async () => {
  const h = host({ size: 1.8 }), a = await open(h), room = 900 - 52 - 44;
  assert.ok(Math.abs(a.v.box(1).w - room) < 1); assert.ok(!a.v.scroll.hasClass('pdfr-wide'));
  await a.scroll(200); const read = a.v.place(315);
  a.v.larger(1);
  assert.ok(a.v.box(1).w > room, String(a.v.box(1).w)); assert.ok(a.v.scroll.hasClass('pdfr-wide')); assert.equal(h.data.size, 1.8);
  assert.equal(a.v.place(315).page, read.page); assert.ok(Math.abs(a.v.place(315).y - read.y) < 1e-6);
  assert.ok(Math.abs((await open(h, 'two')).v.box(1).w - room) < 1);
  a.v.usual(); assert.ok(Math.abs(a.v.box(1).w - room) < 1); assert.ok(!a.v.scroll.hasClass('pdfr-wide')); assert.equal(a.v.scroll.scrollLeft, 0); assert.equal(h.data.size, 1.8);
  a.v.usual(); assert.equal(h.data.size, undefined); assert.ok(a.v.box(1).w < room);
});
test('smaller from a page the pane holds back is smaller at once', async () => {
  const h = host({ size: 1.8 }), { v } = await open(h), w = v.box(1).w; v.larger(-1); assert.ok(v.box(1).w < w); assert.equal(h.data.size, 1.8);
});
test('the width, and the whole page; remembered for this PDF', async () => {
  const h = host(), a = await open(h), v = a.v;
  v.setFit('width'); assert.ok(Math.abs(v.box(1).w - 804) < 1);
  v.setFit('page'); assert.ok(v.box(1).h <= 880.5 && v.box(1).h > 700, String(v.box(1).h)); assert.ok(!v.scroll.hasClass('pdfr-wide'));
  await a.scroll(200); v.setFit(undefined); v.scroll.scrollTop += 300; v.setFit('page'); assert.equal(v.scroll.scrollTop, v.top(200) - 10);
  const w = v.box(1).w; await v.onUnloadFile(); assert.equal((await open(h, 'one', 'b.pdf')).v.box(1).w, w); assert.notEqual((await open(h, 'two')).v.box(1).w, w);
});
test('pages of another shape, whole pages: each fits', async () => {
  lib.pages = 6; lib.size = (n) => (n === 2 ? [1600, 800] : n === 3 ? [300, 2000] : [600, 800]);
  const { v } = await open(); v.setFit('page'); for (const n of [1, 2, 3]) { const b = v.box(n); assert.ok(b.w <= 805 && b.h <= 881, JSON.stringify([n, b])); }
});
test('two fingers: the point between them stays, and it is drawn sharp only once they rest', async () => {
  const { v } = await open(); await rest(5); v.setFit(1.5); await rest(5);
  const at = { x: 500, y: 400 }, part = (): number[] => { const p = v.place(at.y), b = v.box(p.page); return [p.page, p.y, (v.scroll.scrollLeft + at.x - b.left) / b.w]; }, before = part(), drawn = lib.drawn.length;
  let stopped = 0; for (let i = 0; i < 8; i++) v.scroll.fire('wheel', { ctrlKey: true, metaKey: false, deltaY: -6, clientX: at.x, clientY: at.y, preventDefault() { stopped++; } });
  assert.equal(stopped, 8); assert.ok(v.state.fit > 2.3 && v.state.fit < 2.5, String(v.state.fit));
  const after = part(); assert.equal(after[0], before[0]); assert.ok(Math.abs(after[1] - before[1]) < 1e-6); assert.ok(Math.abs(after[2] - before[2]) < 1e-6);
  assert.equal(lib.drawn.length, drawn); await rest(200); assert.ok(lib.drawn.length > drawn);
  v.scroll.fire('wheel', { ctrlKey: false, metaKey: false, deltaY: -6, preventDefault() { stopped++; } }); assert.equal(stopped, 8); // plain scrolling is the pane's
});

test('the card on a PDF: every row does what it says, and it goes with Escape or a press on the page', async () => {
  const h: any = host(), told: any[] = []; h.relook = (v: any) => told.push(v); const { v } = await open(h);
  v.toggleOptions(); const card = v.contentEl.querySelector('.pdfr-look');
  assert.match(says(card), /100 %/); assert.match(says(card), /every PDF/); assert.ok(!says(card).includes('Reset'));
  labelled(v, 'Larger').click(); assert.equal(h.data.size, 1.1); assert.match(says(card), /110 %/); assert.equal(told.length, 1);
  card.button('Width').click(); assert.equal(v.state.fit, 'width'); assert.match(says(card), /this PDF/); assert.ok(card.button('Width').hasClass('is-on'));
  card.button('Text').click(); assert.equal(v.state.fit, undefined);
  labelled(v, 'Sepia').click(); assert.equal(h.data.paper, 'sepia'); assert.ok(v.contentEl.hasClass('pdfr-sepia') && v.contentEl.hasClass('pdfr-light'));
  labelled(v, 'Night').click(); assert.ok(v.contentEl.hasClass('pdfr-night') && !v.contentEl.hasClass('pdfr-light') && !v.contentEl.hasClass('pdfr-sepia'));
  labelled(v, 'Original look').click(); assert.equal(v.state.original, true);
  card.button('Reset').click(); assert.deepEqual([h.data.size, h.data.paper, v.state.original, v.state.fit], [undefined, undefined, undefined, undefined]); assert.ok(!v.contentEl.hasClass('pdfr-paper') && !v.contentEl.hasClass('pdfr-original'));
  assert.ok(v.press('Escape')); assert.equal(v.contentEl.querySelector('.pdfr-look'), null);
  v.toggleOptions(); v.toggleOptions(); assert.equal(v.contentEl.querySelector('.pdfr-look'), null);
  v.toggleOptions(); v.contents(); assert.equal(v.contentEl.querySelector('.pdfr-look'), null); v.toggleOptions(); assert.equal(v.contentEl.querySelector('.pdfr-toc'), null);
  await v.onUnloadFile(); assert.ok(!v.card.isOpen);
});
test('the keyboard stays on the button you press', async () => {
  const { doc } = await import('./adapter.ts'), { v } = await open(); v.toggleOptions(); labelled(v, 'Larger').focus(); labelled(v, 'Larger').click();
  assert.equal(doc.activeElement, labelled(v, 'Larger'));
});

const { EpubView } = adapter<{ EpubView: new (leaf: any, host: any) => any }>('src/literature-reader/epub-view.ts');
function book(data: any = {}) {
  const h: any = host(data), v = new EpubView({ app: { workspace: { on() {} } } }, h); let laid = 0;
  v.file = new TFile('b.epub'); v.doc = { pages: 1 }; v.scroll = v.contentEl.createDiv(); v.inner = v.scroll.createDiv(); v.anchored = (f: () => void) => f(); v.layout = () => { laid++; };
  return { h, v, laid: () => laid, card: () => v.contentEl.querySelector('.pdfr-look') as El };
}
test('the card on a book: size, font, lines, width, paper, spacing; one choice for all books, apart from the PDFs', () => {
  const { h, v, card, laid } = book({ size: 1.3 }); v.line1 = { usual: 700, most: 900 };
  v.toggleOptions(); assert.match(says(card()), /every book/); assert.ok(!says(card()).includes('Original look'));
  labelled(v, 'Larger').click(); labelled(v, 'Lines: more').click(); labelled(v, 'Width: less').click(); labelled(v, 'White').click();
  assert.deepEqual({ ...h.data.book }, { size: 1.4, line: 1.7, width: 0.9, paper: 'white' }); assert.equal(h.data.size, 1.3); assert.equal(h.data.paper, undefined); assert.ok(laid() >= 3);
  card().all().find((e) => e.dataset.at === 'fold Font')!.click(); card().button('Georgia').click(); assert.equal(h.data.book.font, 'Georgia');
  card().all().find((e) => e.dataset.at === 'fold More spacing')!.click();
  labelled(v, 'Paragraphs: more').click(); labelled(v, 'Letters: more').click(); labelled(v, 'Words: more').click(); card().button('Straight').click(); labelled(v, 'Divide words').click();
  assert.deepEqual([h.data.book.par, h.data.book.letters, h.data.book.words, h.data.book.align, h.data.book.hyphens], [1, 0.01, 0.05, 'both', false]);
  labelled(v, 'Weight: more').click(); labelled(v, 'Weight: more').click(); assert.equal(h.data.book.weight, 600); assert.match(says(card()), /Semibold/);
  labelled(v, 'Weight: more').click(); assert.ok(labelled(v, 'Weight: more').disabled); assert.match(says(card()), /Bold/);
  card().button('Reset').click(); assert.deepEqual({ ...h.data.book }, {}); assert.ok(!v.contentEl.hasClass('pdfr-paper'));
});
test('a size from before holds for books too, until either is changed', () => {
  const { h, v } = book({ size: 1.3 }); assert.equal(v.look.size, 1.3); assert.equal(h.data.book, undefined);
  v.sizeAll(1.5); assert.equal(v.look.size, 1.3); assert.equal(h.data.size, 1.5);
});
test('in a narrow pane narrower begins at what you see, and wider is off', () => {
  const { h, v } = book(); v.line1 = { usual: 700, most: 420 }; v.toggleOptions();
  assert.ok(labelled(v, 'Width: more').disabled); labelled(v, 'Width: less').click(); assert.equal(h.data.book.width, 0.5);
});

test('dark paper is asked for in one way everywhere, and every class of the card has its style', () => {
  const css = readFileSync('styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const l of css.split('\n').filter((x) => /mix-blend-mode: screen/.test(x) && /pdfr-(?:ink|sel|m|drawn|pg-ink) /.test(x))) assert.match(l, /pdfr-night:not\(\.pdfr-original\)/);
  const code = readFileSync('src/literature-reader/look.ts', 'utf8'); for (const m of code.matchAll(/pdfr-(?:look|switch|swatch)[\w-]*/g)) assert.ok(css.includes(`.${m[0]}`), m[0]);
});
