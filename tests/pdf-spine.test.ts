// Literature Reader: the map beside the page, contents, printed numbers, search, going back.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, doc } from './adapter.ts';
import { host, lib, open, rest, reset } from './literature-reader.ts';

const { Search } = adapter<{ Search: new (doc: any, found: (h: any[]) => void) => any }>('src/literature-reader/search.ts');
beforeEach(reset);
const spine = (o: any): any => o.v.contentEl.querySelector('.pdfr-spine');
const text = (e: any): string => e.all().map((x: any) => x.text).filter(Boolean).join(' ');
/** The map has 28 px of air above and 44 below, in a pane of 900. */
const at = (part: number): number => 28 + part * (900 - 72);
const OUT = [{ title: 'Beginnings', dest: [0] }, { title: 'The middle part', dest: [300] }, { title: 'Fig. 3', dest: [310] }];

test('pointing at the map names the section and the page; a click goes there', async () => {
  lib.outline = OUT; lib.labels = Array.from({ length: 614 }, (_, i) => (i < 14 ? 'i' : String(i - 13)));
  const o = await open();
  spine(o).fire('pointermove', { clientY: at(0.52) });
  const tip = o.v.contentEl.querySelector('.pdfr-tip'); assert.match(text(tip), /^The middle part 306$/);
  spine(o).fire('pointerleave'); assert.equal(o.v.contentEl.querySelector('.pdfr-tip'), null);
  spine(o).fire('click', { clientY: at(0.5) }); await rest(5);
  assert.ok(Math.abs(o.v.place(20).page - 308) <= 1, String(o.v.place(20).page));
});
test('a mark on the map: a click goes to the mark, not to the page beside it', async () => {
  const o = await open();
  o.v.setMarks([{ id: 'm', page: 100, y: 0.5, len: 0.02, color: '#ff0000' }]);
  const m = o.v.contentEl.querySelector('.pdfr-mk'); assert.ok(m);
  spine(o).fire('click', { clientY: at((99 + 0.5) / 614) + 3 }); await rest(5);
  const p = o.v.place(0.33 * 900); assert.equal(p.page, 100); assert.ok(Math.abs(p.y - 0.5) < 0.05);
});
test('back returns to where you were reading, once for every jump', async () => {
  const o = await open(); await o.scroll(20);
  await o.v.jump(300); await o.v.jump(500); o.v.back(); await rest(5); assert.equal(o.v.place(20).page, 300);
  o.v.back(); await rest(5); assert.equal(o.v.place(20).page, 20); assert.equal(o.v.back(), false);
});
test('this page is printed as: the pages after it count on from there, and it is kept', async () => {
  const h = host(), o = await open(h); await o.scroll(100);
  assert.equal(o.v.label(100).sure, false);
  o.v.contentEl.querySelector('.pdfr-num').fire('click');
  const f = o.v.contentEl.querySelector('.pdfr-printed input'); f.type('90'); o.v.contentEl.querySelector('.pdfr-printed').fire('submit');
  assert.deepEqual([o.v.label(100), o.v.label(120)].map((l: any) => [l.text, l.sure]), [['90', true], ['110', true]]);
  assert.equal(o.v.contentEl.querySelector('.pdfr-toc'), null);
  await o.v.onUnloadFile(); assert.equal((await open(h, 'one', 'b.pdf')).v.label(120).text, '110');
});
test('a page number typed goes to the page it is printed on, roman ones too; a number no page has says so', async () => {
  lib.labels = Array.from({ length: 614 }, (_, i) => (i < 5 ? ['i', 'ii', 'iii', 'iv', 'v'][i] : String(i - 4)));
  const o = await open(), to = async (n: string): Promise<any> => { o.v.contentEl.querySelector('.pdfr-num').fire('click'); const f = o.v.contentEl.querySelector('.pdfr-to input'); f.type(n); o.v.contentEl.querySelector('.pdfr-to').fire('submit'); await rest(5); return o.v.contentEl.querySelector('.pdfr-toc'); };
  assert.equal(await to('147'), null); assert.equal(o.v.place(20).page, 152); assert.equal(await to(' IV '), null); assert.equal(o.v.place(20).page, 4);
  const open1 = await to('900'); assert.ok(open1); assert.match(text(open1), /No page 900/); assert.equal(o.v.place(20).page, 4);
  assert.equal(o.v.back(), true); await rest(5); assert.equal(o.v.place(20).page, 152);
});
test('without a contents list the keyboard is in the page number at once', async () => {
  const o = await open(); o.v.contentEl.querySelector('.pdfr-num').fire('click'); assert.equal(doc.activeElement, o.v.contentEl.querySelector('.pdfr-to input'));
});
test('contents: the section you are in stands out, a click goes there; without a list it says so', async () => {
  lib.outline = OUT; const o = await open(); await o.scroll(305);
  o.v.contentEl.querySelector('.pdfr-num').fire('click');
  const list = o.v.contentEl.querySelectorAll('.pdfr-toc button'); assert.deepEqual(list.map((b: any) => text(b)), ['Beginnings 1', 'The middle part 301', 'Fig. 3 311']);
  assert.ok(list[1].hasClass('is-here')); list[0].fire('click'); await rest(5); assert.equal(o.v.place(20).page, 1);
  lib.outline = null; const p = await open(host(), 'two');
  p.v.contentEl.querySelector('.pdfr-num').fire('click'); assert.match(text(p.v.contentEl.querySelector('.pdfr-toc')), /This PDF has no contents list\./);
});

const item = (str: string) => ({ str, hasEOL: true, x: 0, y: 0, w: 10, h: 10 });
test('search goes through the whole PDF; typing on drops the older search', async () => {
  const seen: any[][] = [], pages: Record<number, string> = { 1: 'the brain', 2: 'no', 3: 'Brain and brains' };
  const s = new Search({ pages: 3, items: async (n: number) => { await rest(1); return [item(pages[n])]; } }, (h) => seen.push(h));
  const old = s.run('bra'), now = s.run('brains');
  assert.equal(await now, 1); assert.equal(await old, 0);
  assert.deepEqual([...seen.at(-1)!].map((h) => h.page), [3]); assert.ok(seen.every((h) => h.length <= 1));
  assert.equal(await s.run('brain'), 3);
});
test('Cmd+F: the field, the count, Enter to the next, Escape to leave', async () => {
  lib.pages = 5; lib.text = (n) => (n === 2 || n === 4 ? 'a rare word' : 'other');
  const o = await open(); o.v.find();
  const f = o.v.contentEl.querySelector('.pdfr-find input'); f.type('rare'); await rest(20);
  const count = (): string => text(o.v.contentEl.querySelector('.pdfr-find')); assert.match(count(), /1 of 2/);
  f.fire('keydown', { key: 'Enter' }); await rest(5); assert.match(count(), /1 of 2/); assert.equal(o.v.place(0.33 * 900).page, 2);
  f.fire('keydown', { key: 'Enter' }); await rest(5); assert.match(count(), /2 of 2/); assert.equal(o.v.place(0.33 * 900).page, 4);
  f.fire('keydown', { key: 'Enter' }); assert.match(count(), /1 of 2/); f.fire('keydown', { key: 'Enter', shiftKey: true }); assert.match(count(), /2 of 2/);
  f.type('zebra'); await rest(20); assert.match(count(), /None/);
  f.fire('keydown', { key: 'Escape' }); assert.equal(o.v.contentEl.querySelector('.pdfr-find'), null);
});
