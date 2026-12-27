// Literature Reader: the properties of a book's notes in one sitting (reading workflow, section 8).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, doc, notices } from './adapter.ts';
import { reset, rest } from './literature-reader.ts';
import { HIS_KINDS as DEFAULT_KINDS, vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default;
beforeEach(async () => { await reset(); notices.length = 0; });

const LIT = 'lit/@paper.md', ENTITY = "---\ntitle:\ntype: \"[[entities]]\"\nkind:\nrole:\ntradition:\nimage:\nrelated:\n---\n";
const NOTE = '---\ntitle: Yoga\nauthor(s): "[[Vasudeva]]"\npdf: "[[paper.pdf]]"\n---\n\nSee [[Trika]] and [[people/Trika]], [[There]], [[cover.webp]].\n';
const entity = (more = '') => `---\ntitle: Śiva\ntype: "[[entities]]"\nkind: \nrole: \ntradition: \nimage: \nrelated: "[[@paper]]"\n${more}---\nText.\n`;
function start(files: Record<string, string> = {}, data: any = {}) {
  const app = vault({ 'f/paper.pdf': '', 'There.md': '', [LIT]: NOTE, 'useful/templates/note-entity.md': ENTITY, 'z/a.md': '---\nkind: deity\nrole: author\n---\n', 'z/b.md': '---\nkind: person\nrole: author\n---\n', 'z/c.md': '---\nkind: person\ntradition: "[[Trika]]"\n---\n', ...files });
  const p = new Reader(app), was = p.prefs.bind(p); p.data = data; p.prefs = () => ({ ...was(), colors: [], head: true, passages: false, folder: 'lit', books: 'books', kinds: DEFAULT_KINDS }); const saved: string[] = []; p.saveData = async (d: any) => { saved.push(JSON.stringify(d)); }; p.wire(); app.workspace.getActiveViewOfType = () => null; app.workspace.getActiveFile = () => app.active?.view.file ?? null;
  let w: any; const open = () => { w = p.sitting.open(app.file(LIT)); return w; };
  const all = () => w.contentEl.all(), text = () => all().map((e: any) => e.text).filter(Boolean).join('|'), key = async (k: string, e: any = {}) => { let stopped = false; w.modalEl.fire('keydown', { key: k, target: w.contentEl, preventDefault() { stopped = true; }, ...e }); await rest(15); return stopped; };
  const field = () => w.contentEl.querySelector('input'), type = async (k: string, e: any = {}) => { let stopped = false; field().fire('keydown', { key: k, preventDefault() { stopped = true; }, ...e }); await rest(15); return stopped; }, offered = () => w.contentEl.querySelectorAll('.pdfr-value').map((b: any) => b.querySelector('span').text);
  return { app, p, saved, open, text, key, field, type, offered, w: () => w, front: (path: string) => app.metadataCache.getFileCache(app.file(path)).frontmatter };
}
const DONE = { [LIT]: '---\ntitle: Yoga\npdf: "[[paper.pdf]]"\n---\n', '01 library/entities/Śiva.md': entity() };

test('Enter makes those with a kind, the others stay names', async () => {
  const s = start(); s.open(); assert.match(s.text(), /Vasudeva/); assert.match(s.text(), /Trika/); assert.doesNotMatch(s.text(), /There|cover/); assert.deepEqual(s.w().contentEl.querySelectorAll('.is-on').map((b: any) => b.text), ['Entity']); assert.ok(s.w().contentEl.button('Make 1 note'));
  await s.key('Enter'); assert.ok(s.app.file('01 library/entities/Vasudeva.md')); assert.ok(![...s.app.all.keys()].some((k) => /Trika/.test(k as string))); assert.equal(notices.length, 0);
  assert.match(s.text(), /Vasudeva/); assert.ok(s.field()); assert.match(s.text(), /kind/); // the new note is asked for at once
});
test('the arrows go to a name, a number gives it a kind and goes on, the same number takes it back', async () => {
  const s = start(); s.open(); const rows = () => s.w().contentEl.querySelectorAll('.pdfr-one'), on = (i: number) => rows()[i].querySelectorAll('.is-on').map((b: any) => b.text).join(), at = () => rows().findIndex((r: any) => r.hasClass('is-at')), names = rows().map((r: any) => r.querySelector('span').text), t = names.indexOf('Trika'), v = names.indexOf('Vasudeva');
  while (at() !== t) await s.key('ArrowDown'); await s.key('1'); assert.equal(on(t), 'Tag'); while (at() !== t) await s.key('ArrowUp'); await s.key('2'); assert.equal(on(t), 'Idea'); while (at() !== t) await s.key('ArrowUp'); await s.key('2'); assert.equal(on(t), ''); assert.equal(on(v), 'Entity');
  rows()[t].button('Tag').fire('click'); assert.equal(on(t), 'Tag'); assert.ok(s.w().contentEl.button('Make 2 notes')); await s.key('Enter'); assert.ok(s.app.file('01 library/tags/Trika.md')); assert.match(s.app.text(LIT), /See \[\[Trika\]\] and \[\[Trika\]\], \[\[There\]\]/);
});
test('one that cannot be made stays, with the reason; the others are made', async () => {
  const s = start(), create = s.app.vault.create; s.app.vault.create = async (p: string, t: string) => { if (/Vasudeva/.test(p)) throw new Error('disk'); return create(p, t); }; s.open(); const rows = s.w().contentEl.querySelectorAll('.pdfr-one'); rows.find((r: any) => r.querySelector('span').text === 'Trika').button('Tag').fire('click'); await s.key('Enter');
  assert.ok(s.app.file('01 library/tags/Trika.md')); assert.equal(s.w().contentEl.querySelectorAll('.pdfr-one').length, 1); assert.match(s.text(), /disk/);
});
test('kind, role and tradition of an entity are asked for, image is not; a number takes a value and goes on', async () => {
  const s = start(DONE), path = '01 library/entities/Śiva.md'; s.open(); assert.deepEqual(s.w().contentEl.querySelectorAll('.pdfr-ask').map((r: any) => r.querySelector('span').text), ['kind', 'role', 'tradition']); assert.deepEqual(s.offered(), ['person', 'deity']);
  assert.equal(await s.type('2'), true); assert.equal(s.front(path).kind, 'deity'); assert.deepEqual(s.offered(), ['author']); await s.type('1'); assert.equal(s.front(path).role, 'author'); assert.deepEqual(s.offered(), ['Trika']); await s.type('1'); assert.equal(s.front(path).tradition, '[[Trika]]'); assert.equal(s.field(), null);
});
test('values used for this book come first, then the most used; typing narrows, Enter takes what you typed', async () => {
  const s = start({ ...DONE, '01 library/entities/Pārvatī.md': entity().replace('kind: ', 'kind: goddess').replace('role: ', 'role: x').replace('tradition: ', 'tradition: y') }); s.open(); assert.deepEqual(s.offered(), ['goddess', 'person', 'deity']);
  s.field().type('DE'); assert.deepEqual(s.offered(), ['goddess', 'deity']); await s.type('ArrowDown'); await s.type('ArrowDown'); await s.type('Enter'); assert.equal(s.front('01 library/entities/Śiva.md').kind, 'deity'); s.field().type('first  yogin'); assert.deepEqual(s.offered(), []); assert.equal(await s.type('1'), false); await s.type('Enter'); assert.equal(s.front('01 library/entities/Śiva.md').role, 'first yogin');
});
test('an answer is written at once and only that property changes', async () => {
  const s = start(DONE), path = '01 library/entities/Śiva.md', before = s.front(path), v = s.app.show(path); v.editor.text += 'Not saved yet.\n'; s.open(); await s.type('1'); assert.deepEqual(s.front(path), { ...before, kind: 'person' }); assert.match(s.app.text(path), /Text\.\nNot saved yet\.\n$/); s.w().close(); assert.equal(s.front(path).kind, 'person');
});
test('Leave empty is not asked again, after a rename too', async () => {
  const s = start(DONE), path = '01 library/entities/Śiva.md'; s.open(); assert.equal(await s.type('Tab'), true); assert.equal(s.front(path).kind, ''); assert.equal(JSON.stringify(s.p.data.left), JSON.stringify({ [path]: ['kind'] })); assert.match(s.saved.at(-1)!, /"left"/); s.w().close();
  s.app.vault.rename(s.app.file(path), 'e/Shiva.md'); assert.deepEqual(Object.keys(s.p.data.left), ['e/Shiva.md']); s.open(); assert.deepEqual(s.w().contentEl.querySelectorAll('.pdfr-ask').map((r: any) => r.querySelector('span').text), ['role', 'tradition']);
});
test('back to a line: one left empty can still be answered; Enter on an empty field goes on and asks another time', async () => {
  const s = start(DONE), path = '01 library/entities/Śiva.md'; s.open(); await s.type('Tab'); await s.type('Tab', { shiftKey: true }); await s.type('1'); assert.equal(s.front(path).kind, 'person'); assert.equal(s.p.data.left[path], undefined); await s.type('Enter'); assert.match(s.w().contentEl.querySelector('.is-now').querySelector('span').text, /tradition/); assert.equal(s.p.data.left[path], undefined);
});
test('several tags for one note; Enter goes on', async () => {
  const s = start({ [LIT]: DONE[LIT], '01 library/tags/play.md': '---\ntype: "[[tags]]"\ntags: \nrelated: "[[@paper]]"\n---\n', 'z/t.md': '---\ntags: [yoga, tantra]\n---\n' }), path = '01 library/tags/play.md'; s.open(); assert.deepEqual(s.offered(), ['tantra', 'yoga']); await s.type('1'); assert.deepEqual(s.offered(), ['yoga']); s.field().type('Kashmir Shaivism'); await s.type('Enter'); assert.deepEqual(s.front(path).tags, ['tantra', 'Kashmir-Shaivism']);
  await s.type('Tab'); assert.equal(s.field(), null); assert.equal(s.p.data.left?.[path], undefined);
});
test('an answer that cannot be written: the line says so and can be answered again', async () => {
  const s = start(DONE), was = s.app.fileManager.processFrontMatter; s.app.fileManager.processFrontMatter = async () => { throw new Error('broken properties'); }; s.open(); await s.type('1'); assert.match(s.text(), /broken properties/); s.app.fileManager.processFrontMatter = was; await s.type('Tab', { shiftKey: true }); await s.type('1'); assert.equal(s.front('01 library/entities/Śiva.md').kind, 'person');
});
test('the line at the top says what is missing and opens the window; nothing missing: it is not there', async () => {
  const s = start({ '01 library/entities/Śiva.md': entity() }), v = s.app.show(LIT), sizer = v.contentEl.createDiv(); v.metadataEditor = { containerEl: sizer.createDiv(), collapsed: true, setCollapse() {} }; await s.p.heads.update(); const line = () => v.contentEl.querySelector('.pdfr-lack'); assert.equal(line().text, '2 names without a note, 3 to complete');
  let opened: any = null; s.p.sitting.open = (n: any) => { opened = n; }; line().fire('click'); assert.equal(opened.path, LIT);
  s.p.data.left = { '01 library/entities/Śiva.md': ['kind', 'role', 'tradition'] }; await s.p.heads.update(); assert.equal(line().text, '2 names without a note'); s.app.all.get(LIT)!.text = DONE[LIT]; await s.p.heads.update(); assert.equal(line(), null); assert.ok(v.contentEl.querySelector('.pdfr-head'));
});
test('the command: in the literature note, a note made from it, or its PDF; with nothing missing you are told', async () => {
  const s = start(DONE), here = (path: string | null) => { s.app.active = path ? s.app.show(path).leaf : null; return s.p.sitting.here(true); }; assert.equal(here(LIT), true); assert.equal(here('01 library/entities/Śiva.md'), true); assert.equal(here('z/a.md'), false); assert.equal(here(null), false); s.app.workspace.getActiveViewOfType = () => ({ file: s.app.file('f/paper.pdf') }); assert.equal(here(null), true);
  s.p.data.left = { '01 library/entities/Śiva.md': ['kind', 'role', 'tradition'] }; assert.equal(s.p.sitting.open(s.app.file(LIT)), null); assert.match(notices.join(), /Nothing is missing/);
});
test('the keyboard is in the list of names from the start and after every change, before any button', () => {
  const s = start(); s.open(); const el = s.w().contentEl, list = () => el.querySelector('.pdfr-sit-list'), first = () => el.all().find((e: any) => e.attrs.tabindex === '0' || (e.tag === 'button' && e.attrs.tabindex !== '-1'));
  assert.equal(first(), list(), 'Obsidian gives the focus to the first of these'); assert.equal(doc.activeElement, list()); el.querySelectorAll('.pdfr-one')[0].button('Book').fire('click'); assert.equal(doc.activeElement, list());
});
