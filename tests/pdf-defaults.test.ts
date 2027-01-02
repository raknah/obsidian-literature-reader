// The reader is given to others: its defaults are neutral, and what was saved is never touched.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_KINDS } from '../src/core/note-make.ts';
import { adapter, notices } from './adapter.ts';
import { quiet, reset, rest } from './literature-reader.ts';
import { HIS_KINDS, HIS_SETTINGS, vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default, { ReaderSettings, DEFAULTS } = adapter<any>('src/literature-reader/settings.ts'), { SittingWindow } = adapter<any>('src/literature-reader/sitting.ts');
beforeEach(async () => { await reset(); notices.length = 0; });

/** The plugin's objects come from another realm. */
const J = (v: any) => JSON.parse(JSON.stringify(v));
test('the defaults are neutral', () => {
  const d = J(DEFAULTS);
  assert.deepEqual([d.folder, d.files, d.books, d.covers, d.bibliography, d.body, d.quoted], ['References', 'References/PDFs', 'References/Books', 'References/covers', '', '', '']);
  assert.deepEqual(d.kinds, J(DEFAULT_KINDS));
});

// ---- loading

function load(data: any) {
  const app = vault({}), p = new Reader(app), disk = { now: data as any, writes: 0 };
  app.viewRegistry = { unregisterExtensions() {}, registerExtensions() {} }; app.plugins.enabledPlugins = new Set(); app.workspace.onLayoutReady = () => {};
  p.loadData = async () => J(disk.now); p.saveData = async (d: any) => { disk.now = J(d); disk.writes++; };
  // The parts of onload that need a real window are left out.
  p.paint = () => {}; p.dress = () => {}; p.registerEditorExtension = () => {}; p.registerMarkdownPostProcessor = () => {}; p.register = () => {};
  return { app, p, disk };
}
async function loaded(data: any) { const s = load(data); (globalThis as any).document ??= {}; await s.p.onload(); await rest(5); return s; }

test('loading settings that were saved writes nothing and leaves them as they are, with a marker an older version put there', async () => {
  const s = await loaded({ laid: 2, files: { k: { page: 3, y: 0 } }, settings: HIS_SETTINGS });
  assert.equal(s.disk.writes, 0); assert.equal(s.p.prefs().folder, '01 library/literature'); assert.equal(s.p.library.books, '01 library/books');
  assert.deepEqual(s.p.prefs().kinds.map((k: any) => k.id), ['tag', 'idea', 'concept', 'book', 'entity', 'chapter']);
  await s.p.set({ noteSide: 'left' }); assert.deepEqual(s.disk.now.settings, { ...J(HIS_SETTINGS), noteSide: 'left' }); assert.equal(s.disk.now.files.k.page, 3);
});
test('a new user writes nothing at loading and keeps the neutral defaults', async () => {
  const s = await loaded(null);
  assert.equal(s.disk.writes, 0); assert.equal(s.p.prefs().folder, 'References');
  await s.p.set({ noteSide: 'left' }); assert.deepEqual(s.disk.now.settings, { noteSide: 'left' });
  assert.equal((await loaded(s.disk.now)).p.prefs().folder, 'References');
});
test('settings that came from another device are taken over, and nothing is written for it', async () => {
  const s = await loaded(null);
  s.disk.now = J({ settings: HIS_SETTINGS, files: { k: { page: 9, y: 0 } } }); await s.p.onExternalSettingsChange(); await rest(5);
  assert.equal(s.p.prefs().folder, '01 library/literature'); assert.equal(s.p.data.files.k.page, 9); assert.equal(s.disk.writes, 0);
});

// ---- the empty values

function fresh(files: Record<string, string> = {}) {
  const s = load(null); for (const [p, t] of Object.entries(files)) void s.app.vault.create(p, t);
  s.p.data = {}; s.p.wire(); return s;
}
test('the neutral kinds make notes without a type, and nothing is said about templates', async () => {
  const s = fresh({ 'References/@a.md': '' }), from = s.app.file('References/@a.md');
  for (const k of s.p.maker.kinds()) {
    const { note } = await s.p.maker.make(k, `a ${k.id}`, from);
    assert.ok(note.path.startsWith(`${k.folder}/`), note.path); assert.doesNotMatch(s.app.text(note.path), /^type:/m);
  }
  assert.deepEqual(notices, []);
});
test('no folder for books: a book is kept like a paper, by its key, and begins with nothing below', async () => {
  const s = fresh(), was = s.p.prefs.bind(s.p); s.p.prefs = () => ({ ...was(), books: '' }); const made = await s.p.library.create({ key: 'purves2018', type: 'book', title: 'Neuroscience', authors: [], year: '', csl: { type: 'book', title: 'Neuroscience' } }, 'purves2018', null, null);
  assert.equal(made.path, 'References/@purves2018.md'); assert.match(s.app.text(made.path), /---\n\n$/);
});
test('no bibliography: nothing is written, and the command says why', async () => {
  const s = fresh({ 'References/a.md': '---\ntitle: A\nid: a2000\n---\n' }), before = s.app.all.size;
  await s.p.bibliography.now();
  assert.equal(s.app.all.size, before); assert.deepEqual(notices, ['No file is set for the bibliography.']);
});
test('a kind that is not there is not chosen for a name', () => {
  const s = fresh({ 'References/@a.md': '' });
  const w = new SittingWindow(s.app, s.p.sitting, s.app.file('References/@a.md'), [{ name: 'Moore', kind: 'entity' }, { name: 'TA', kind: 'book' }], []);
  assert.deepEqual(J(w.names.map((n: any) => n.kind)), [null, 'book']);
});
test('settings: the places show the neutral defaults; only the kinds the reader needs cannot be removed', () => {
  const s = fresh(); s.p.scans.tesseract = async () => null;
  const tab = new ReaderSettings(s.app, quiet(s.p)); tab.update();
  const all = tab.containerEl.all(), says = (e: any) => e.attrs['aria-label'];
  assert.ok(all.some((e: any) => e.placeholder === 'References/PDFs' && e.value === 'References/PDFs'));
  assert.ok(!all.some((e: any) => says(e)?.startsWith('Remove Tag') || says(e)?.startsWith('Remove Book')));
  s.p.data.settings = J({ kinds: [...HIS_KINDS] }); tab.update();
  const labels = tab.containerEl.all().map(says).filter((l: any) => l?.startsWith('Remove ') && !l.includes('highlights'));
  assert.deepEqual(labels, ['Remove Entity']);
});
test('settings: what Tesseract answers is shown once, and Obsidian goes on', async () => {
  const s = fresh(), broken: unknown[] = [], hear = (e: unknown) => { broken.push(e); };
  s.p.scans.tesseract = async () => ({ languages: ['eng', 'san'] });
  process.on('unhandledRejection', hear);
  const tab = new ReaderSettings(s.app, quiet(s.p)); tab.update();
  await new Promise((r) => setTimeout(r, 20)); process.off('unhandledRejection', hear);
  assert.ok(tab.containerEl.all().some((e: any) => /It has eng, san/.test(e.text)));
  assert.deepEqual(broken.map(String), []);
});
test('the golden glow: nothing at 0; dragging shows it in every window at once, letting go keeps it', async () => {
  const sheet = (): any => ({ textContent: '', replaceSync(t: string) { this.textContent = t; } }), s = fresh(), one = sheet(), two = sheet(), saved: any[] = []; s.p.styles.set({}, one); s.p.styles.set({ popout: true }, two); s.p.scans.tesseract = async () => null; s.p.file = { save: async (d: any) => { saved.push(J(d.settings)); } }; delete s.p.paint;
  assert.equal(s.p.prefs().glow, 0); s.p.paint(); assert.doesNotMatch(one.textContent, /glow/);
  const tab = new ReaderSettings(s.app, quiet(s.p)); tab.update(); const slider = tab.containerEl.all().find((e: any) => e.dataset.setting === 'Golden glow').querySelector('input');
  for (const v of [10, 55]) { slider.value = v; slider.fire('input'); }
  for (const w of [one, two]) assert.match(w.textContent, /:is\(\.theme-dark \.pdfr:not\(\.pdfr-light, \.pdfr-original\), \.pdfr-night:not\(\.pdfr-original\)\) \.pdfr-glow \{ display: block; opacity: 0\.55; \}/);
  assert.deepEqual(saved, []); slider.fire('change'); await rest(3); assert.deepEqual(saved.map((x: any) => x.glow), [55]);
  await s.p.set({ glow: 0 }); assert.doesNotMatch(one.textContent, /glow/);
});
test('settings: when a selected word is looked up; without Custom SRS, that it is needed', () => {
  const says = (s: any): boolean => { const tab = new ReaderSettings(s.app, quiet(s.p)); s.p.scans.tesseract = async () => null; tab.update(); const row = tab.containerEl.all().find((e: any) => e.dataset.setting === 'Meanings of words'); return /Custom SRS looks words up and keeps them/.test(row.all().map((e: any) => e.text).join(' ')); };
  const s = fresh(); assert.equal(says(s), true); const f = async (): Promise<null> => null; s.app.plugins.plugins['canvas-srs'] = { words: { look: f, have: () => null, keep: f, reading: f } }; assert.equal(says(s), false);
});
test('who had the glow as a switch keeps what you saw', () => { const s = fresh(); s.p.data.settings = { glow: true }; assert.equal(s.p.prefs().glow, 40); s.p.data.settings = { glow: false }; assert.equal(s.p.prefs().glow, 0); });

test('one look for the bottom of notes: on at first, in every window, and the switch takes it away at once', async () => {
  const s = fresh(), on: boolean[] = []; s.p.styles.set({ body: { toggleClass: (c: string, v: boolean) => { assert.equal(c, 'pdfr-bottom'); on.push(v); } } }, { textContent: '' }); s.p.file = { save: async () => {} }; delete s.p.prefs; delete s.p.set; s.p.scans.tesseract = async () => null;
  s.p.bottom(); const tab = new ReaderSettings(s.app, quiet(s.p)); tab.update(); await tab.containerEl.all().find((e: any) => e.dataset.setting === 'One look for the bottom of a note').querySelector('.toggle').set(false); await new Promise((r) => setTimeout(r, 5)); assert.deepEqual(on, [true, false]);
});
test('page and tags above a highlight: on for new and older data, in every window; the switch takes it away at once, and it goes with the plugin', async () => {
  const s = fresh(), page = () => { const on = new Set<string>(); return { on, body: { toggleClass: (c: string, v: boolean) => { if (v) on.add(c); else on.delete(c); }, removeClass: (c: string) => on.delete(c) } }; }, one = page(), two = page(); s.p.file = { save: async () => {} }; for (const f of ['prefs', 'set', 'paint', 'dress']) delete s.p[f]; s.p.scans.tesseract = async () => null;
  const has = (): boolean[] => [one, two].map((d) => d.on.has('pdfr-page-top'));
  assert.equal(J(DEFAULTS).pageOnTop, true); assert.equal(s.p.prefs().pageOnTop, true, 'saved before there was a choice');
  for (const d of [one, two]) { s.p.styles.set(d, null); } s.p.above(); assert.deepEqual(has(), [true, true]);
  const tab = new ReaderSettings(s.app, quiet(s.p)); tab.update(); const toggle = tab.containerEl.all().find((e: any) => e.dataset.setting === 'Page and tags above a highlight').querySelector('.toggle');
  await toggle.set(false); await rest(5); assert.deepEqual(has(), [false, false]); assert.equal(s.p.data.settings.pageOnTop, false);
  await s.p.set({ pageOnTop: true }); assert.deepEqual(has(), [true, true]); s.p.undress(); assert.deepEqual(has(), [false, false]);
});
test('page and tags above a highlight: a window that opens later has it, and a change from another device comes at once', async () => {
  const s = await loaded({ settings: {} }), on = new Set<string>(), body = { toggleClass: (c: string, v: boolean) => { if (v) on.add(c); else on.delete(c); } }, view = { CSSStyleSheet: class { replaceSync() {} }, getComputedStyle: () => ({ getPropertyValue: () => '' }) }, d = { body, adoptedStyleSheets: [], defaultView: view, win: view };
  delete s.p.paint; delete s.p.dress; s.p.dress(d); assert.ok(on.has('pdfr-page-top'));
  s.disk.now = { settings: { pageOnTop: false } }; await s.p.onExternalSettingsChange(); assert.ok(!on.has('pdfr-page-top'));
});
test('where the notes of books go: the new folder only for a first installation, also after it was saved; who had an empty field keeps it', async () => {
  const a = await loaded(null); assert.equal(a.p.prefs().books, 'References/Books'); await a.p.set({ glow: 3 });
  assert.equal((await loaded(a.disk.now)).p.prefs().books, 'References/Books'); assert.equal(a.disk.now.settings.books, undefined);
  for (const data of [{}, { settings: { folder: 'Papers' } }, { settings: { books: '' } }]) assert.equal((await loaded(data)).p.prefs().books, '');
  assert.equal((await loaded({ titled: true, settings: HIS_SETTINGS })).p.prefs().books, '01 library/books');
});
