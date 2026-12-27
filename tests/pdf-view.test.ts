// Literature Reader, the pages: which are drawn, which hold their place, what is remembered. A made-up PDF.js stands in; how
// a page looks is not proved here.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { doc, TFile } from './adapter.ts';
import { ReaderView, host, lib, open, reset, rest } from './literature-reader.ts';

beforeEach(reset);

test('of 614 pages at most five stand on the page, and all of them hold their height', async () => {
  const { v, shown, scroll } = await open();
  assert.ok(shown().includes(1) && shown().length <= 5, String(shown()));
  const full = v.top(614) + v.top(2) - v.top(1);
  assert.ok(full > 613 * 600);
  await scroll(300);
  assert.ok(shown().includes(300) && !shown().includes(1) && shown().length <= 5, String(shown()));
  assert.equal(v.top(614) + v.top(2) - v.top(1), full);
});
test('a slow page that you have scrolled away from is stopped and never appears', async () => {
  const o = await open();
  lib.slow.add(300); await o.scroll(300); assert.ok(lib.drawn.includes(300));
  await o.scroll(20); lib.go.forEach((f) => f()); await rest(5);
  assert.deepEqual(lib.cancelled, [300]); assert.equal(o.at(300), undefined);
  assert.ok(o.at(20).querySelector('canvas')); // and it does not hold up the pages you are at
});
test('pages of another size keep their shape and never leave the pane', async () => {
  lib.pages = 6; lib.size = (n) => (n === 2 ? [1600, 800] : [600, 800]);
  const { v } = await open(), b = v.box(2), a = v.box(1);
  assert.ok(Math.abs(b.w / b.h - 2) < 0.01 && b.w <= 900, JSON.stringify(b)); assert.ok(Math.abs(a.w / a.h - 0.75) < 0.01);
});
test('a PDF with a password goes to Obsidian\'s own viewer; a damaged one is named', async () => {
  lib.fail = 'PasswordException';
  const a = await open();
  assert.deepEqual(JSON.parse(JSON.stringify(a.states)), [{ type: 'pdf', state: { file: 'a.pdf' }, active: true }]);
  lib.fail = 'InvalidPDFException';
  const b = await open();
  assert.deepEqual(b.states, []); assert.match(b.v.contentEl.all().map((e: any) => e.text).join(' '), /damaged/);
});
test('where you stopped is kept with the file itself, whatever it is called; another file starts at the top', async () => {
  const h = host(), a = await open(h);
  await a.scroll(200); await a.v.onUnloadFile(); assert.ok(h.saved > 0);
  const b = await open(h, 'one', 'renamed/b.pdf');
  assert.equal(b.v.place().page, 200); assert.ok(b.shown().includes(200));
  assert.equal((await open(h, 'two')).v.place().page, 1);
});
test('original look: the whole sheet, remembered for this PDF', async () => {
  const h = host(), a = await open(h);
  await a.scroll(200); a.v.setOriginal(true); assert.equal(a.v.place().page, 200); assert.ok(a.v.contentEl.hasClass('pdfr-original'));
  await a.v.onUnloadFile();
  assert.ok((await open(h, 'one', 'c.pdf')).v.contentEl.hasClass('pdfr-original')); assert.ok(!(await open(h, 'two')).v.contentEl.hasClass('pdfr-original'));
});
test('larger and smaller holds for every PDF and keeps you at the same words', async () => {
  const h = host(), a = await open(h), w = a.v.box(1).w;
  await a.scroll(200);
  const read = a.v.place(315); // a third of the way down the pane
  a.v.larger(-1); assert.ok(a.v.box(1).w < w);
  assert.equal(a.v.place(315).page, read.page); assert.ok(Math.abs(a.v.place(315).y - read.y) < 1e-6);
  assert.equal((await open(h, 'two')).v.box(1).w, a.v.box(1).w);
});
test('closed while it is still opening: nothing is drawn into the tab', async () => {
  const h = host(), leaf = { app: { workspace: { on() {} }, vault: { readBinary: async () => { await rest(5); return new ArrayBuffer(3); } } } }, v = new ReaderView(leaf, h);
  v.file = new TFile('a.pdf'); const p = v.onLoadFile(v.file); await v.onUnloadFile(); await p;
  assert.equal(v.doc, null); assert.deepEqual(lib.drawn, []);
});
test('words keep their place on the page when the pane changes while they are measured', async () => {
  lib.pages = 1; lib.text = () => 'one two'; lib.layer = true;
  const { v } = await open(); await rest(5); const w = v.shown(1).words();
  assert.equal(w.length, 2); assert.equal(w[1].box.y, 92 / 800); assert.equal(w[1].box.h, 10 / 800); assert.ok(Math.abs(w[1].box.x - w[0].box.x) > 0.005);
});
test('a command while the PDF is still opening does nothing and breaks nothing', async () => {
  const { v } = await open(); const again = v.onLoadFile(v.file); await v.onUnloadFile(); const opening = v.onLoadFile(v.file);
  for (let i = 0; i < 40; i++) { v.larger(1); v.fitColumn(); v.find(); v.back(); v.contents(); v.setOriginal(false); await v.go(3); await Promise.resolve(); if (v.doc) break; }
  await opening; await again; assert.ok(v.doc); await v.go(3); assert.equal(v.current(), 3);
});
test('opened or come back to, the page takes the keys at once: Space and the arrows scroll; a search you are typing keeps them', async () => {
  const { v } = await open();
  v.setEphemeralState({ focus: true }); assert.equal(doc.activeElement, v.scroll);
  v.find(); const field = v.contentEl.querySelector('input'); assert.equal(doc.activeElement, field);
  v.setEphemeralState({ focus: true }); assert.equal(doc.activeElement, field);
  doc.activeElement = null; v.setEphemeralState({ subpath: '#page=3' }); assert.equal(doc.activeElement, null);
});
test('the keys reach a PDF that Obsidian made active before it had opened', async () => {
  const { v } = await open(); await v.onUnloadFile(); doc.activeElement = null;
  const opening = v.onLoadFile(v.file); v.setEphemeralState({ focus: true }); await opening;
  assert.equal(doc.activeElement, v.scroll);
});
test('every drawn page has a small copy of its print for the glow, right above the print; a drawn-over page has one, not two', async () => {
  const o = await open(), all = (): any[] => o.at(1).querySelectorAll('canvas'), [ink, glow] = all();
  assert.equal(ink.cls, 'pdfr-ink'); assert.equal(glow.cls, 'pdfr-glow'); assert.ok(glow.width > 0 && glow.width * 4 <= ink.width, `${glow.width} of ${ink.width}`);
  assert.ok(Math.abs(glow.width / glow.height - ink.width / ink.height) < 0.02);
  await (o.v as any).drawn.get(1).draw(() => {}); assert.notEqual(all()[1], glow); assert.equal(all().filter((c) => c.cls === 'pdfr-glow').length, 1);
});
