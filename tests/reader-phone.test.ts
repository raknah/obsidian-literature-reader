// Literature Reader on a phone: adding and editing references. PDFs open in Obsidian's own viewer there.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, doc, notices, obsidian } from './adapter.ts';
import { COLORS, lib, reset, rest } from './literature-reader.ts';
import { vault } from './pdf-vault.ts';

const DOI = '10.1038/s41593-025-01965-8', TITLE = 'A common anomaly across mouse models', PAPER = `${TITLE}\nhttps://doi.org/${DOI}`;
const WORK = { type: 'journal-article', title: TITLE, author: [{ given: 'Jean-Paul', family: 'Noel' }], issued: { 'date-parts': [[2025]] }, DOI };
const file = (name: string): any => ({ name, arrayBuffer: async () => new TextEncoder().encode(`%PDF-1.7 ${name}`).buffer });
let known = true;
beforeEach(async () => {
  await reset(); notices.length = 0; known = true; lib.pages = 3; lib.text = (n) => (n === 1 ? PAPER : 'text');
  obsidian.Platform.isMobile = true;
  obsidian.requestUrl = async (o: any) => { const url = decodeURIComponent(o.url); return known && url === `https://doi.org/${DOI}` ? { status: 200, json: WORK } : url.includes('crossref') ? { status: 200, json: { message: { items: [] } } } : url.includes('search.json') ? { status: 200, json: { docs: [] } } : { status: 404, json: {} }; };
});
afterEach(() => { obsidian.Platform.isMobile = false; });

function start(files: Record<string, string> = {}, data: any = {}) {
  const Reader = adapter<any>('src/literature-reader/main.ts').default, app = vault(files), p = new Reader(app), windows: any[] = [], saved: any[] = [];
  doc.head = doc.createElement('head'); app.workspace.onLayoutReady = () => {};
  p.loadData = async () => JSON.parse(JSON.stringify(data)); p.saveData = async (d: any) => { saved.push(JSON.parse(JSON.stringify(d))); };
  p.data = JSON.parse(JSON.stringify(data)); p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', head: true, folder: 'lit', files: 'files/papers', books: 'books', covers: 'covers', bibliography: '', body: '## Notes' });
  p.wire(); p.adding.onWindow = (w: any) => { windows.push(w); };
  const shown = () => app.leaves.map((l: any) => [l.view.type, l.view.file?.path]);
  return { app, p, windows, saved, shown };
}

test('PDFs stay with Obsidian, and nothing is said about it', () => {
  const s = start(); let took = 0; s.app.viewRegistry = { unregisterExtensions() { took++; }, registerExtensions() { took++; } };
  s.p.takeOver(); assert.equal(took, 0); assert.deepEqual(notices, []);
});
test('a PDF from Files: found, its note is made and opens; the window goes', async () => {
  const s = start(); await s.p.adding.addPdf(file('x.pdf')); await rest(20);
  assert.deepEqual([...s.app.all.keys()].sort(), ['files/papers/noel2025common/noel2025common.pdf', 'lit/@noel2025common.md']);
  assert.deepEqual(s.shown(), [['markdown', 'lit/@noel2025common.md']]); assert.equal(s.windows.length, 1); assert.equal(s.windows[0].shut, true);
});
test('not found: the question stands in the window; Decide later makes the note', async () => {
  known = false; const s = start(); await s.p.adding.addPdf(file('x.pdf')); await rest(20);
  const w = s.windows[0]; assert.ok(!w.shut); assert.ok(w.contentEl.querySelector('input')); assert.deepEqual(s.shown(), []);
  w.contentEl.button('Decide later').fire('click'); await rest(20);
  assert.equal(w.shut, true); assert.equal(s.shown().length, 1); assert.equal(s.shown()[0][0], 'markdown');
});
test('you close the window: the PDF is in the vault, you are told how to go on, and the command asks again', async () => {
  known = false; const s = start(); await s.p.adding.addPdf(file('x.pdf')); await rest(20);
  s.windows[0].close(); await rest(5);
  assert.deepEqual([...s.app.all.keys()], ['files/papers/x.pdf']); assert.match(notices.join(' '), /x\.pdf is in your vault.*Find the reference/);
  known = true; await s.p.adding.find({ file: s.app.file('files/papers/x.pdf'), leaf: null }); await rest(20);
  assert.deepEqual(s.shown(), [['markdown', 'lit/@noel2025common.md']]);
});
test('the way into the PDF from its note: Obsidian\'s viewer, in the same tab, at the page you stopped at', async () => {
  const s = start({ 'lit/@k.md': '---\ntitle: "T"\npdf: "[[k.pdf]]"\n---\n', 'k.pdf': '' });
  await s.p.pairs.read(s.app.file('k.pdf'), null, '#page=7');
  assert.deepEqual(s.shown(), [['pdf', 'k.pdf']]); assert.equal(s.app.leaves[0].opened.eState.subpath, '#page=7');
});
test('a phone keeps the reading places another device has saved since', async () => {
  const disk = { laid: 2, files: { a: { page: 3, y: 0 } }, folded: ['x.md'] }, s = start({}, disk);
  await s.p.onload(); disk.files.a.page = 90;
  s.p.data.folded.push('y.md'); s.p.remember(); await rest(5);
  assert.deepEqual(s.saved.at(-1), { laid: 2, files: { a: { page: 90, y: 0 } }, folded: ['x.md', 'y.md'], notes: {} });
  await s.p.onExternalSettingsChange(); assert.equal(s.p.data.files.a.page, 90);
});
test('marks of another device that wait for their note are kept, and one that has arrived there goes here too', async () => {
  const w = (pdf: string) => ({ pdf, picked: { kind: 'text', parts: [] }, color: 'idea', quote: 'q' }), disk: any = { waiting: [w('a.pdf'), w('b.pdf')] }, s = start({}, disk);
  await s.p.onload(); const kept = s.p.data.waiting[1];
  disk.waiting = [w('b.pdf'), w('c.pdf')]; await s.p.onExternalSettingsChange();
  assert.equal(s.p.data.waiting.map((x: any) => x.pdf).join(), 'b.pdf,c.pdf'); assert.equal(s.p.data.waiting[0], kept);
});
test('nothing changed: nothing is written', async () => {
  const s = start({}, { laid: 2, notes: {}, size: 1 }); await s.p.onload(); s.p.remember(); await rest(5); assert.deepEqual(s.saved, []);
});
