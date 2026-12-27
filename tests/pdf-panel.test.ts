// Literature Reader, the panel beside the page: contents and pictures of the pages. A made-up PDF.js stands in and nothing
// is laid out, so the test gives the list its size; how it looks is not proved here.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { doc } from './adapter.ts';
import { host, lib, open, reset, rest } from './literature-reader.ts';
import { bySection, columns, inView, SIZE, WIDTH } from '../src/core/pdf-panel.ts';

beforeEach(reset);

const kept = (more: any = {}) => ({ open: true, tab: 'pages', size: 140, width: 200, ...more });
const $ = (o: any, s: string): any => o.v.contentEl.querySelector(s);
const all = (o: any, s: string): any[] => o.v.contentEl.querySelectorAll(s);
const text = (e: any): string => e.all().map((x: any) => x.text).filter(Boolean).join(' ');
const pictures = (o: any): number[] => all(o, '.pdfr-pg').filter((c) => c.querySelector('canvas')).map((c) => Number(c.dataset.page)).sort((a, b) => a - b);
const cell = (o: any, page: number): any => all(o, '.pdfr-pg').find((c) => c.dataset.page === String(page));
const tab = (o: any, name: string): any => all(o, '.pdfr-panel-tab').find((b) => b.text === name);
const key = (o: any, target: any, k: string): any => { const seen = { stopped: false, prevented: false }; $(o, '.pdfr-panel').fire('keydown', { target, key: k, preventDefault() { seen.prevented = true; }, stopPropagation() { seen.stopped = true; } }); return seen; };
/** The page gives up the width the panel takes, as the stylesheet has it. */
const css = (o: any): void => { Object.defineProperty(o.v.scroll, 'clientWidth', { configurable: true, get: () => 900 - (parseFloat(o.v.scroll.style.left) || 0) }); };
/** A list 200 by 500: one picture of 140 across, 187 high, a row every 219. */
async function sized(o: any, width = 200, height = 500): Promise<any> {
  const list = $(o, '.pdfr-pg-list'); list.clientWidth = width; list.clientHeight = height; list.fire('scroll'); await rest(10); return list;
}
/** The pane is opened with its pictures already measured. */
async function pages(more: any = {}, h: any = host({ panel: kept(more) })) {
  const o = await open(h); const list = await sized(o); return { ...o, h, list };
}
const OUT = [{ title: 'One', dest: [0], items: [{ title: 'One a', dest: [99], items: [{ title: 'One a i', dest: [199], items: [{ title: 'too deep', dest: [209] }] }] }] }, { title: 'Two', dest: [300] }, { title: 'Fig. 3', dest: [310] }];
const at = async (o: any, page: number): Promise<void> => { await o.v.go(page, 0.5); await rest(5); };

test('80 to 320 pixels, as many side by side as fit, one at least', async () => {
  assert.deepEqual([SIZE.least, SIZE.most, SIZE.usual, WIDTH.least, WIDTH.most, WIDTH.usual], [80, 320, 140, 160, 640, 200]);
  assert.equal(columns(176, 140, 12), 1); assert.equal(columns(292, 140, 12), 2); assert.equal(columns(291, 140, 12), 1); assert.equal(columns(50, 320, 12), 1);
  assert.deepEqual(inView(0, 500, 219, 1, 614), { from: 1, to: 4 }); assert.deepEqual(inView(2190, 500, 219, 2, 614), { from: 19, to: 28 });
  assert.deepEqual(inView(1e6, 500, 219, 3, 14), { from: 14, to: 14 });
  assert.deepEqual(bySection([{ page: 1 }, { page: 10 }, { page: 10 }, { page: 30 }], [1, 9, 10, 29, 30, 99]), [2, 0, 2, 2]);
  const o = await pages(); await sized(o, 500, 500);
  assert.equal(cell(o, 1).style.top, cell(o, 3).style.top); assert.notEqual(cell(o, 1).style.top, cell(o, 4).style.top);
  const slider = $(o, '.pdfr-panel-foot input'); assert.deepEqual([slider.attrs.min, slider.attrs.max, slider.value], ['80', '320', '140']);
});

test('614 pages: only those in view and one row more are drawn; out of view they are let go', async () => {
  const o = await pages();
  assert.deepEqual(pictures(o), [1, 2, 3, 4]); // three rows in view and one more
  assert.equal(all(o, '.pdfr-pg-ink').length, 4);
  const first = all(o, '.pdfr-pg-ink');
  lib.thumbs.length = 0;
  o.list.scrollTop = 219 * 300 + 12; o.list.fire('scroll'); await rest(10);
  assert.deepEqual(pictures(o), [300, 301, 302, 303, 304]);
  assert.deepEqual(lib.thumbs.map((t) => t.page).sort(), [300, 301, 302, 303, 304]); assert.ok(lib.thumbs.every((t) => t.width === 140));
  assert.ok(first.every((c) => c.width === 0 && c.height === 0 && !c.parent));
  assert.ok(all(o, '.pdfr-pg').length <= 6, String(all(o, '.pdfr-pg').length)); // and the one the arrows stand on
  tab(o, 'Contents').fire('click'); assert.equal(all(o, 'canvas.pdfr-pg-ink').length, 0);
});

test('one picture at a time, and none while the page you read is being drawn', async () => {
  const h = host({ panel: kept() });
  lib.slowThumbs = true;
  const o = await open(h); await sized(o);
  assert.equal(lib.thumbs.length - lib.thumbCancelled.length, 1); assert.equal(lib.thumbGo.length, lib.thumbs.length);
  assert.equal(all(o, 'canvas.pdfr-pg-ink').length, 0);
  const waiting = lib.thumbs.at(-1)!.page, before = lib.thumbs.length;
  lib.slow.add(300); await o.scroll(300);
  assert.ok(lib.thumbCancelled.includes(waiting), 'the one on its way is given up'); assert.equal(all(o, 'canvas.pdfr-pg-ink').length, 0);
  await sized(o); assert.equal(lib.thumbs.length, before, 'none while the page is drawn');
  lib.slow.clear(); lib.go.forEach((f) => f()); await rest(10);
  assert.equal(lib.thumbs.length, before + 1);
  lib.thumbGo.at(-1)!(); await rest(10);
  assert.equal(all(o, 'canvas.pdfr-pg-ink').length, 1); assert.equal(lib.thumbs.length, before + 2);
});

test('the slider stretches at once and draws sharp once it rests', async () => {
  const o = await pages(), old = cell(o, 1).querySelector('canvas'), n = lib.thumbs.length, slider = $(o, '.pdfr-panel-foot input');
  await sized(o, 500); const m = lib.thumbs.length;
  slider.value = '200'; slider.fire('input');
  assert.equal(cell(o, 1).style.width, '200px'); assert.equal(cell(o, 1).querySelector('.pdfr-pg-sheet').style.width, '200px');
  assert.equal(cell(o, 1).querySelector('canvas'), old);
  await rest(100); slider.value = '220'; slider.fire('input'); await rest(150);
  assert.equal(lib.thumbs.length, m, 'not while it moves'); assert.ok(n <= m);
  await rest(120);
  assert.ok(lib.thumbs.length > m && lib.thumbs.slice(m).every((t) => t.width === 220), JSON.stringify(lib.thumbs.slice(m)));
  assert.notEqual(cell(o, 1).querySelector('canvas'), old); assert.equal(old.width, 0); assert.equal(cell(o, 1).querySelectorAll('canvas').length, 1);
  assert.equal(o.h.data.panel.size, 220);
});

test('contents: three levels, the section you are in stands out and moves with you, a click goes there and the panel stays', async () => {
  lib.outline = OUT;
  const o = await open(host({ panel: kept({ tab: 'contents' }) })), list = all(o, '.pdfr-con');
  assert.deepEqual(list.map((b) => text(b)), ['One 1', 'One a 100', 'One a i 200', 'Two 301', 'Fig. 3 311']);
  assert.ok(list[1].hasClass('is-depth-1') && list[2].hasClass('is-depth-2'));
  const inSight: any[] = []; for (const b of list) b.scrollIntoView = () => inSight.push(b);
  const here = (): string[] => list.filter((b) => b.hasClass('is-here')).map((b) => text(b));
  assert.deepEqual(here(), ['One 1']);
  doc.activeElement = o.v.scroll;
  await at(o, 150); assert.deepEqual(here(), ['One a 100']); assert.equal(inSight.at(-1), list[1]); assert.equal(doc.activeElement, o.v.scroll);
  await at(o, 312); assert.deepEqual(here(), ['Two 301']); // a figure is not a section
  list[2].fire('click'); await rest(5);
  assert.equal(o.v.current(), 200); assert.deepEqual(here(), ['One a i 200']); assert.ok($(o, '.pdfr-panel'));
});

test('no contents list: Pages first, and Contents says so', async () => {
  const h = host({ panel: kept({ tab: 'contents' }) }), o = await open(h);
  assert.equal(tab(o, 'Pages').attrs['aria-selected'], 'true'); assert.ok($(o, '.pdfr-pg-list'));
  assert.equal(h.data.panel.tab, 'contents', 'what he chose for other PDFs stays');
  tab(o, 'Contents').fire('click');
  assert.equal(text($(o, '.pdfr-panel-body')), 'This PDF has no contents list.'); assert.equal($(o, '.pdfr-panel-foot'), null);
});

test('your marks stand on the pictures and are counted by section', async () => {
  lib.outline = OUT;
  const o = await pages();
  o.v.setMarks([{ id: 'a', page: 2, y: 0.25, len: 0.02, color: 'red' }, { id: 'b', page: 2, y: 0.5, len: 0.1, color: 'blue' }, { id: 'c', page: 320, y: 0.1, len: 0.02, color: 'red' }]);
  const strokes = cell(o, 2).querySelectorAll('.pdfr-pg-mark');
  assert.deepEqual(strokes.map((s: any) => [s.style.top, s.style.height, s.style.background]), [['25%', '2%', 'red'], ['50%', '10%', 'blue']]);
  assert.equal(cell(o, 1).querySelectorAll('.pdfr-pg-mark').length, 0);
  o.list.scrollTop = 219 * 318 + 12; o.list.fire('scroll'); await rest(10);
  assert.equal(cell(o, 320).querySelectorAll('.pdfr-pg-mark').length, 1); // also on a picture made later
  tab(o, 'Contents').fire('click');
  assert.deepEqual(all(o, '.pdfr-con-n').map((e) => e.text), ['2', '', '', '1', '']);
  o.v.setMarks([]); assert.deepEqual(all(o, '.pdfr-con-n').map((e) => e.text), ['', '', '', '', '']);
});

test('opening, closing and dragging leave you at the same place in the text', async () => {
  const h = host(), o = await open(h); css(o);
  await o.scroll(200);
  const read = (): any => o.v.place(315), was = read(), wide = o.v.box(200).w;
  const same = (): void => { assert.equal(read().page, was.page); assert.ok(Math.abs(read().y - was.y) < 1e-6, `${read().y} ${was.y}`); };
  o.v.togglePanel(); await rest(5);
  assert.equal(o.v.scroll.style.left, '200px'); assert.ok(o.v.box(200).w < wide || o.v.box(200).left + o.v.box(200).w <= 700); same();
  const edge = $(o, '.pdfr-panel-edge'); let captured = 0; edge.setPointerCapture = () => { captured++; };
  edge.fire('pointerdown', { button: 0, pointerId: 1, clientX: 200 }); edge.fire('pointermove', { clientX: 450 });
  assert.equal(captured, 1); assert.equal(o.v.scroll.style.left, '450px'); same();
  edge.fire('pointermove', { clientX: 2000 }); assert.equal(h.data.panel.width, 640); assert.equal(o.v.scroll.style.left, '580px'); // the page keeps 320 px
  edge.fire('pointermove', { clientX: -50 }); assert.equal(h.data.panel.width, 160); same();
  edge.fire('pointerup', {}); edge.fire('pointermove', { clientX: 400 }); assert.equal(h.data.panel.width, 160);
  key(o, edge, 'ArrowRight'); assert.equal(h.data.panel.width, 176); assert.equal(edge.attrs['aria-valuenow'], '176'); key(o, edge, 'End'); assert.equal(h.data.panel.width, 640);
  o.v.togglePanel(); await rest(5); assert.equal($(o, '.pdfr-panel'), null); assert.equal(o.v.scroll.style.left, ''); assert.equal(o.v.box(200).w, wide); same();
  // In a narrow pane it lies over the page, which keeps its width.
  o.v.contentEl.clientWidth = 500; Object.defineProperty(o.v.scroll, 'clientWidth', { configurable: true, get: () => 500 - (parseFloat(o.v.scroll.style.left) || 0) });
  o.v.onResize(); const narrow = o.v.box(200).w;
  o.v.togglePanel(); assert.equal(o.v.scroll.style.left, ''); assert.equal(o.v.box(200).w, narrow); assert.ok($(o, '.pdfr-panel').hasClass('is-over'));
});

test('open or not, tab, size and width are kept for all PDFs; another PDF in the tab gets its own pages', async () => {
  const h: any = host(), a = await open(h);
  assert.equal($(a, '.pdfr-panel'), null);
  a.v.togglePanel(); assert.deepEqual({ ...h.data.panel }, { open: true, tab: 'contents', size: 140, width: 200 }); assert.ok(h.saved > 0);
  h.data.panel = { open: true, tab: 'pages', size: 100, width: 300 }; // from another device
  lib.slowThumbs = true;
  const b = await open(h, 'two', 'b.pdf'); await sized(b);
  assert.equal($(b, '.pdfr-panel').style.width, '300px'); assert.equal(lib.thumbs.at(-1)!.width, 100);
  const n = lib.thumbs.length, old = $(b, '.pdfr-pg-list');
  const slider = $(b, '.pdfr-panel-foot input'); slider.value = '120'; slider.fire('input'); // a timer is running
  await b.v.onUnloadFile(); assert.equal($(b, '.pdfr-panel'), null);
  await rest(250); old.fire('scroll'); assert.equal(lib.thumbs.length, n, 'nothing of the old one goes on');
  lib.pages = 3; lib.slowThumbs = false; await b.v.onLoadFile(b.v.file); await rest(5); await sized(b);
  assert.deepEqual(pictures(b), [1, 2, 3]); assert.equal(all(b, '.pdfr-panel').length, 1); assert.equal(lib.thumbs.at(-1)!.width, 120);
});

test('T opens and closes; arrows and Enter in Pages; Escape gives the keyboard back to the page', async () => {
  const o = await open(), press = (k: string, target: any = o.v.scroll): unknown => o.v.scope.keys.find((x: any) => x.key === k && !x.mods.length).fn({ target });
  assert.equal(press('t'), false); assert.ok($(o, '.pdfr-panel'));
  assert.equal(press('t', { closest: (s: string) => (s.includes('input') ? {} : null) }), undefined); assert.ok($(o, '.pdfr-panel'));
  const list = await sized(o, 500); // three across
  cell(o, 1).focus();
  assert.deepEqual(key(o, doc.activeElement, 'ArrowRight'), { stopped: true, prevented: true }); assert.equal(doc.activeElement, cell(o, 2));
  key(o, doc.activeElement, 'ArrowDown'); assert.equal(doc.activeElement, cell(o, 5));
  key(o, doc.activeElement, 'ArrowLeft'); key(o, doc.activeElement, 'ArrowUp'); assert.equal(doc.activeElement, cell(o, 1));
  key(o, doc.activeElement, 'ArrowUp'); assert.equal(doc.activeElement, cell(o, 1));
  for (let i = 0; i < 9; i++) key(o, doc.activeElement, 'ArrowDown');
  assert.equal(doc.activeElement, cell(o, 28)); assert.ok(list.scrollTop > 0); assert.equal(o.v.place(20).page, 1, 'the page has not moved');
  assert.equal(doc.activeElement.attrs.tabindex, '0'); assert.equal(all(o, '.pdfr-pg').filter((c) => c.attrs.tabindex === '0').length, 1);
  assert.equal(key(o, doc.activeElement, 'Enter').prevented, true); await rest(5);
  assert.equal(o.v.current(), 28); assert.ok(cell(o, 28).hasClass('is-at'));
  // The page's own keys are not the panel's.
  const inPanel = { closest: (s: string) => (s === '.pdfr-panel' ? {} : null) };
  for (const k of ['Escape', '1', 'Tab', 'q']) assert.equal(press(k, inPanel), undefined);
  key(o, doc.activeElement, 'Escape'); assert.equal(doc.activeElement, o.v.scroll);
  cell(o, 28).focus(); press('t', inPanel); assert.equal($(o, '.pdfr-panel'), null); assert.equal(doc.activeElement, o.v.scroll);
});
test('after the slider is let go the keyboard is the page\'s again', async () => {
  const o = await pages(), slider = $(o, '.pdfr-panel-foot input'); slider.focus(); slider.fire('pointerup'); assert.equal(doc.activeElement, o.v.scroll);
});
