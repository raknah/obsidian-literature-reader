// Faults of Literature Reader found on 2026-12-26 (fifth review): settings that arrive from another device while you change
// one, and a book that took another book's cover. Stubs, not Obsidian.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, doc, obsidian } from './adapter.ts';
import { vault } from './pdf-vault.ts';

const J = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const rest = (ms = 5) => new Promise((r) => setTimeout(r, ms));

function reader(files: Record<string, string>, disk: { now: any }) {
  const Reader = adapter<any>('src/literature-reader/main.ts').default, app = vault(files), p = new Reader(app);
  doc.head = doc.createElement('head'); app.workspace.onLayoutReady = () => {};
  p.loadData = async () => { const d = J(disk.now); await rest(4); return d; }; p.saveData = async (d: any) => { disk.now = J(d); };
  return { app, p };
}
test('a setting changed while another device\'s arrive is kept, and the original look switched off elsewhere stays off', async () => {
  const at = (more = {}) => ({ k: { page: 3, y: 0, ...more } }), disk = { now: { laid: 1, settings: { head: true, dropRefs: true }, size: 1, files: at({ original: true }) } as any }, { p } = reader({}, disk);
  await p.onload(); const open = p.data.files.k;
  disk.now = { laid: 1, settings: { head: false, dropRefs: true }, size: 1.5, files: at() };
  const ext = p.onExternalSettingsChange(); await rest(1); const set = p.set({ dropRefs: false }); open.page = 8; await Promise.all([ext, set]); p.remember(); await rest(20);
  assert.equal(p.data.files.k, open, 'an open PDF keeps hold of its place');
  for (const d of [disk.now, J(p.data)]) { assert.deepEqual(d.settings, { head: false, dropRefs: false }); assert.equal(d.size, 1.5); assert.deepEqual(d.files, { k: { page: 8, y: 0 } }); }
});

// ---- covers ----------------------------------------------------------------------------------------------------------

const JPG = Uint8Array.from([0xff, 0xd8, 0xff, ...Array<number>(6000).fill(1)]).buffer;
const book = (title: string, family: string): any => ({ key: 'k', type: 'book', title, authors: [family], year: '', picture: 'https://covers.openlibrary.org/b/id/7-L.jpg', csl: { type: 'book', title, author: [{ family }] } });
async function library(files: Record<string, string>) {
  const { app, p } = reader(files, { now: { settings: { covers: 'covers', books: 'books', folder: 'lit' } } });
  await p.onload(); obsidian.requestUrl = async () => ({ status: 200, arrayBuffer: JPG, json: {} });
  return { app, lib: p.library };
}
test('a book does not take the cover of another whose title is the first half of its own', async () => {
  for (const cover of ['covers/Neuroscience.jpg', '"[[Neuroscience.jpg]]"', 'Covers/neuroscience.jpg']) {
    const { lib } = await library({ 'covers/Neuroscience.jpg': 'Purves', 'books/Neuroscience.md': `---\ntitle: "Neuroscience"\ncover: ${cover}\n---\n` });
    assert.equal(await lib.cover(book('Neuroscience: Exploring the Brain', 'Bear')), 'covers/Neuroscience Exploring the Brain.jpg', cover);
  }
});
test('two books of one title have two covers, and the first stays as it is', async () => {
  const { app, lib } = await library({ 'covers/Pathology.jpg': 'Robbins', 'books/Pathology.md': '---\ntitle: "Pathology"\ncover: covers/Pathology.jpg\n---\n' });
  assert.equal(await lib.cover(book('Pathology', 'Rubin')), 'covers/Pathology 2.jpg'); assert.equal(app.text('covers/Pathology.jpg'), 'Robbins');
});
test('a picture you put there yourself, which no note uses yet, is still taken', async () => {
  const { lib } = await library({ 'covers/Breath.jpg': 'his', 'books/Other.md': '---\ntitle: "Other"\ncover: covers/Other.jpg\n---\n' });
  assert.equal(await lib.cover(book('Breath: The New Science', 'Nestor')), 'covers/Breath.jpg');
});
