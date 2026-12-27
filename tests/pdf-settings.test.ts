// Literature Reader's settings: colours and names, reference numbers, the side of the note, who opens PDFs.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { addType, colourCss, colourOf, inUse, removeType, rename } from '../src/core/pdf-colors.ts';
import { quote } from '../src/core/pdf-text.ts';
import { adapter, notices } from './adapter.ts';
import { COLORS, reset, rest } from './literature-reader.ts';
import { his, vault } from './pdf-vault.ts';

const Reader = (adapter<any>('src/literature-reader/main.ts')).default;
beforeEach(async () => { await reset(); notices.length = 0; });

test('a new name goes into the notes from then on; callouts with the old one keep their colour', () => {
  const a = rename(COLORS, 2, 'My Method')!; assert.deepEqual(a[2], { id: 'my-method', name: 'My Method', hex: '#a4c115', was: ['concept'] });
  assert.equal(colourOf(a, 'my-method')!.hex, '#a4c115'); assert.equal(colourOf(a, 'concept')!.hex, '#a4c115'); assert.equal(colourOf(a, 'other'), undefined);
  assert.deepEqual(rename(a, 2, 'Concept')![2], { id: 'concept', name: 'Concept', hex: '#a4c115', was: ['my-method'] }); assert.equal(COLORS[2].id, 'concept');
});
test('a name that is empty, or belongs or belonged to another colour, is refused', () => {
  assert.equal(rename(COLORS, 0, '  '), null); assert.equal(rename(COLORS, 0, '||'), null); assert.equal(rename(COLORS, 0, 'important'), null);
  const a = rename(COLORS, 2, 'Method')!; assert.equal(rename(a, 0, 'Concept'), null);
});
test('the theme knows your three as they are; whatever differs brings its own rule, and #spaced stays gold', () => {
  assert.equal(colourCss(COLORS, COLORS), '');
  const css = colourCss([{ ...COLORS[0], hex: '#123456' }, COLORS[1], rename(COLORS, 2, 'Method')![2]], COLORS);
  assert.match(css, /\[data-callout-metadata="idea"\][^{]*\{ border-left-color: #123456; \}/); assert.match(css, /\[data-callout-metadata="method"\][^{]*\{ border-left-color: #a4c115; \}/);
  assert.doesNotMatch(css, /"concept"|"important"/); assert.match(css, /:not\(:has\(a\.tag\[href="#spaced"\]\)\)/);
});
test('a theme that knows no highlights: all types bring their colour, and the reader its own look, in each window for itself', () => {
  const p = new Reader(vault({})), page = (vars: Record<string, string>) => { const on = new Set<string>(), body = { toggleClass: (c: string, v: boolean) => { if (v) on.add(c); else on.delete(c); } }; return { on, style: { textContent: '', replaceSync(t: string) { this.textContent = t; } }, vars, body, defaultView: { getComputedStyle: () => ({ getPropertyValue: (n: string) => vars[n] ?? '' }) } }; };
  const ink = { '--hl-rule-width': ' 2.7px', '--hl-rule-idea': '#19b5b8', '--hl-rule-important': '#ff0000', '--hl-rule-concept': '#a4c115' }, theme = page(ink), none = page({}), older = page({ '--hl-rule-width': '3px' });
  p.data = {}; for (const d of [theme, none, older]) p.styles.set(d, d.style); p.dressed();
  const rules = (d: any): string => d.style.textContent.split('\n').filter((l: string) => l.startsWith('body [data-callout')).join();
  assert.equal(rules(theme), ''); assert.ok(!theme.on.has('pdfr-own-hl'));
  for (const hex of ['#19b5b8', '#ff0000', '#a4c115']) { assert.ok(rules(none).includes(hex)); assert.ok(rules(older).includes(hex)); }
  assert.ok(none.on.has('pdfr-own-hl')); assert.ok(!older.on.has('pdfr-own-hl'), 'it draws them, only without the three colours');
  Object.assign(none.vars, ink); p.dressed(); assert.equal(rules(none), ''); assert.ok(!none.on.has('pdfr-own-hl'), 'he has changed the theme');
});
test('a new type has the next number and its own rule in the style', () => {
  const a = addType(COLORS, ' My Question ', '#8844ff')!; assert.deepEqual(a[3], { id: 'my-question', name: 'My Question', hex: '#8844ff' }); assert.equal(a.length, 4); assert.equal(COLORS.length, 3);
  assert.match(colourCss(a, COLORS), /^body \[data-callout="hl"\]\[data-callout-metadata="my-question"\].*#8844ff/);
});
test('a removed type leaves the pen, its highlights keep their colour', () => {
  const a = removeType(rename(COLORS, 1, 'Vital')!, 'vital')!; assert.deepEqual(inUse(a).map((c) => c.id), ['idea', 'concept']);
  assert.equal(colourOf(a, 'vital')!.hex, '#ff0000'); assert.equal(colourOf(a, 'important')!.hex, '#ff0000'); assert.match(colourCss(a, COLORS), /"vital"/);
});
test('the same name again, an earlier one too, brings it back in its place with the colour chosen now', () => {
  const a = removeType(COLORS, 'important')!, b = addType(a, 'Important', '#aa0000')!; assert.deepEqual(b[1], { id: 'important', name: 'Important', hex: '#aa0000' }); assert.equal(b.length, 3);
  const c = addType(removeType(rename(COLORS, 1, 'Vital')!, 'vital')!, 'Important', '#ff0000')!; assert.deepEqual(c[1], { id: 'important', name: 'Important', hex: '#ff0000', was: ['vital'] });
});
test('nine at most; the last one stays', () => {
  let a = COLORS; for (let n = 4; n < 10; n++) a = addType(a, `Type ${n}`, '#111111')!; assert.equal(inUse(a).length, 9); assert.equal(addType(a, 'Tenth', '#111111'), null);
  a = removeType(a, 'idea')!; assert.equal(inUse(addType(a, 'Tenth', '#111111')!).length, 9); assert.equal(addType(addType(a, 'Tenth', '#111111')!, 'Idea', '#111111'), null);
  assert.equal(removeType(removeType(removeType(COLORS, 'idea')!, 'important')!, 'concept'), null); assert.equal(removeType(COLORS, 'nothing'), null);
});
test('a name that belongs or belonged to another is refused', () => {
  for (const n of ['', ' ', '||', 'Idea', 'IDEA']) assert.equal(addType(COLORS, n, '#111111'), null, n);
  assert.equal(addType(rename(COLORS, 0, 'Thought')!, 'Idea', '#111111'), null); assert.equal(rename(removeType(COLORS, 'idea')!, 1, 'Idea'), null); // a removed one keeps its name
});
test('reference numbers can stay in the quote', () => {
  const items = [{ str: 'as shown', hasEOL: false, x: 50, y: 92, w: 40, h: 10 }, { str: '12', hasEOL: false, x: 90, y: 90, w: 6, h: 6 }, { str: ' before', hasEOL: true, x: 96, y: 92, w: 35, h: 10 }], all = { from: { item: 0, offset: 0 }, to: { item: 2, offset: 7 } };
  assert.equal(quote(items, all, { dropRefs: true, hyphenated: () => false }), 'as shown before'); assert.match(quote(items, all, { dropRefs: false, hyphenated: () => false }), /¹²/);
});

function start() {
  const app = vault({ 'a.pdf': '' }), opens: string[] = [], saved: any[] = [];
  app.viewRegistry = { unregisterExtensions: () => opens.push('-'), registerExtensions: (_e: string[], t: string) => opens.push(t) }; app.plugins.enabledPlugins = new Set(); app.workspace.openLinkText = async () => {};
  const p = new Reader(app); p.data = his(); p.saveData = async (d: any) => { saved.push(JSON.parse(JSON.stringify(d))); }; p.wire();
  return { app, p, opens, saved };
}
test('who opens PDFs changes at once, both ways, and links are taken over only once', async () => {
  const s = start(), before = s.app.workspace.openLinkText; s.p.follow(); s.p.follow(); s.p.takeOver(); const mine = s.app.workspace.openLinkText; assert.notEqual(mine, before); assert.equal(s.opens.at(-1), 'literature-reader');
  await s.p.set({ opens: 'obsidian' }); await rest(5); assert.equal(s.opens.at(-1), 'pdf'); assert.equal(s.p.taken, false); assert.equal(s.saved.at(-1).settings.opens, 'obsidian');
  await s.p.set({ opens: 'reader' }); assert.equal(s.opens.at(-1), 'literature-reader'); assert.equal(s.p.taken, true); assert.equal(s.app.workspace.openLinkText, mine);
});
test('the side of the note and the reference numbers are kept with the rest', async () => {
  const s = start(); s.p.data = { size: 1.1, files: { x: { page: 3, y: 0 } } }; await s.p.set({ noteSide: 'left' }); await s.p.set({ dropRefs: false });
  assert.deepEqual(s.saved.at(-1), { size: 1.1, files: { x: { page: 3, y: 0 } }, settings: { noteSide: 'left', dropRefs: false } }); assert.equal(s.p.prefs().noteSide, 'left'); assert.equal(s.p.prefs().opens, 'reader');
});
test('the template of a quoted source is a setting of its own, kept with the rest', async () => {
  const s = start(); assert.equal(s.p.prefs().quoted, 'useful/templates/note-quoted-source.md'); await s.p.set({ quoted: 'my/other.md' });
  assert.equal(s.saved.at(-1).settings.quoted, 'my/other.md'); assert.equal(s.p.prefs().quoted, 'my/other.md');
});
