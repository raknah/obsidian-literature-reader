// Notes from your templates, made in a vault (reading workflow, Task 5), and their rows in the settings.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Kind } from '../src/core/note-make.ts';
import { adapter, notices } from './adapter.ts';
import { quiet, reset, rest } from './literature-reader.ts';
import { HIS_KINDS as DEFAULT_KINDS, his, vault } from './pdf-vault.ts';

const { Maker } = adapter<any>('src/literature-reader/make.ts'), Reader = adapter<any>('src/literature-reader/main.ts').default, { ReaderSettings } = adapter<any>('src/literature-reader/settings.ts');
beforeEach(async () => { await reset(); notices.length = 0; });

const T = 'useful/templates', LIT = '01 library/literature/@vasudeva2004yoga.md';
const TAG = "---\ntitle:\ntype:\n  - \"[[tags]]\"\ntags:\nrelated:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\nstatus:\n  - stub\naliases:\n---\n";
const CONCEPT = "---\ntitle:\nauthor(s):\nyear:\nsource:\ntype:\n  - \"[[concepts]]\"\ntags:\ncreated: <% tp.date.now('YYYY-MM-DD') %>\n---\n\n# Flashcards\n";
const day = () => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

function start(more: Record<string, string> = {}, kinds: Kind[] = DEFAULT_KINDS) {
  const app = vault({ [`${T}/note-tag.md`]: TAG, [`${T}/note-concept.md`]: CONCEPT, [LIT]: '---\nauthor(s): "[[Somadeva Vasudeva]]"\nyear: 2004\n---\n', ...more }), folders = new Set<string>();
  app.vault.createFolder = async (p: string) => { if (folders.has(p)) throw new Error('Folder already exists.'); folders.add(p); };
  app.vault.adapter.exists = async (p: string) => folders.has(p) || app.all.has(p);
  // As Obsidian does it: a note that is being made is not there yet.
  const create = app.vault.create; app.vault.create = async (p: string, t: string) => { await rest(2); return create(p, t); };
  return { app, folders, maker: new Maker(app, () => ({ kinds })), lit: app.vault.getFileByPath(LIT), text: (p: string) => app.all.get(p)?.text as string | undefined, paths: () => [...app.all.keys()] as string[], kind: (id: string) => kinds.find((k) => k.id === id)! };
}

test('a concept note from the literature note: in its folder, with hyphens in the file name, filled in', async () => {
  const s = start(), { note, made } = await s.maker.make(s.kind('concept'), 'Mālinīvijayottaratantra Title Analysis', s.lit);
  assert.equal(made, true); assert.equal(note.path, '01 library/mālinīvijayottaratantra-title-analysis.md');
  assert.equal(s.text(note.path), CONCEPT.replace('title:', 'title: Mālinīvijayottaratantra Title Analysis').replace('author(s):', 'author(s):\n  - "[[Somadeva Vasudeva]]"').replace('year:', 'year: 2004').replace('source:', 'source: "[[@vasudeva2004yoga]]"').replace("<% tp.date.now('YYYY-MM-DD') %>", day()));
  assert.deepEqual(notices, []);
});
test('a tag as typed, its folder made once, also when two are asked for at the same time', async () => {
  const s = start(), [a, b] = await Promise.all([s.maker.make(s.kind('tag'), 'What is a self?', s.lit), s.maker.make(s.kind('tag'), 'recognition', s.lit)]);
  assert.equal(a.note.path, '01 library/tags/What is a self.md'); assert.equal(b.note.path, '01 library/tags/recognition.md');
  assert.match(s.text(a.note.path)!, /^title: What is a self\?$/m); assert.match(s.text(a.note.path)!, /^related:\n {2}- "\[\[@vasudeva2004yoga\]\]"$/m); assert.deepEqual([...s.folders], ['01 library/tags']);
});
test('the same name twice, quickly: one note', async () => {
  const s = start(), [a, b] = await Promise.all([s.maker.make(s.kind('tag'), 'recognition', null), s.maker.make(s.kind('tag'), 'Recognition', null)]);
  assert.equal(a.made, true); assert.equal(b.made, false); assert.equal(a.note, b.note); assert.equal(s.paths().filter((p) => /recognition/i.test(p)).length, 1);
});
test('the same name with other capitals, in another folder, or with loose accents: that note, and nothing is made', async () => {
  const there = { '03 ideas/mālinī.md': 'mine', '02 other/title-analysis.md': 'mine' }, s = start(there), n = s.paths().length;
  for (const [id, title, path] of [['tag', 'MĀLINĪ', '03 ideas/mālinī.md'], ['tag', 'Mālinī'.normalize('NFD'), '03 ideas/mālinī.md'], ['concept', 'Title Analysis', '02 other/title-analysis.md']]) {
    const r = await s.maker.make(s.kind(id), title, s.lit); assert.equal(r.made, false, title); assert.equal(r.note.path, path); assert.equal(s.text(path), 'mine');
  }
  assert.equal(s.paths().length, n); assert.equal(s.maker.exists('malini'), null); assert.equal(s.maker.exists(' '), null);
});
test('an alias counts as it is written, and a note of that name comes first', async () => {
  const s = start({ 'b/Tantrāloka.md': '---\naliases: [TĀ, The Light]\n---\n', 'b/One.md': '---\naliases: Alone\n---\n' });
  assert.equal(s.maker.exists('TĀ'.normalize('NFD')).path, 'b/Tantrāloka.md'); assert.equal(s.maker.exists('Alone').path, 'b/One.md'); assert.equal(s.maker.exists('tā'), null);
  const t = start({ 'a.md': '---\naliases: [Self, x]\n---\n', 'z/self.md': '' }); assert.equal(t.maker.exists('Self').path, 'z/self.md');
});
test('another command in the template, or no template: title, type and created, and you are told', async () => {
  const s = start({ [`${T}/note-tag.md`]: `${TAG}<% tp.file.title %>` }), one = await s.maker.make(s.kind('tag'), 'one', s.lit), two = await s.maker.make(s.kind('entity'), 'two', s.lit);
  assert.equal(s.text(one.note.path), `---\ntitle: one\ntype:\n  - "[[tags]]"\ncreated: ${day()}\n---\n`); assert.equal(s.text(two.note.path), `---\ntitle: two\ntype:\n  - "[[entities]]"\ncreated: ${day()}\n---\n`);
  assert.equal(notices.length, 2); assert.match(notices[0], /note-tag/); assert.match(notices[1], /note-entity/);
});
test('a template that cannot be used: you are told what is in the note, and it is that', async () => {
  // A kind of your that has a type; the same without one, as every kind made in the settings is; and one that keeps its link.
  const keys = (t: string) => [...t.matchAll(/^([\w()]+):/gm)].map((m) => m[1]);
  for (const [type, keep, says, there] of [['[[tags]]', undefined, 'title, type and created only', ['title', 'type', 'created']], ['', undefined, 'title and created only', ['title', 'created']], ['', ['related'], 'title, created and its link only', ['title', 'created', 'related']]] as const) {
    notices.length = 0; const s = start({}), kind = { ...s.kind('tag'), type, template: `${T}/gone` }, r = await s.maker.make(kind, 'one', s.lit, keep ? { keep: [...keep] } : {});
    assert.deepEqual(keys(s.text(r.note.path)!), there); assert.equal(notices[0], `There is no template ${T}/gone. one has ${says}.`);
  }
  notices.length = 0; const s = start({ 'x/two.md': '' }); await s.maker.make({ ...s.kind('tag'), type: '', template: `${T}/gone` }, 'two', s.lit); assert.equal(s.text('x/two.md'), `---\ntitle: two\ncreated: ${day()}\n---\n`); assert.match(notices[0], / two has title and created only\.$/);
});
test('a kind without a template or folder says so on purpose: no message, at the top of the vault', async () => {
  const own = { ...DEFAULT_KINDS[0], folder: '', template: '' }, s = start({}, [own]), r = await s.maker.make(own, 'x', null);
  assert.equal(r.note.path, 'x.md'); assert.deepEqual(notices, []); assert.equal(s.folders.size, 0);
});
test('without a template the note has everything that is known: whose it is, the year, the source', async () => {
  const own = { ...DEFAULT_KINDS.find((k) => k.id === 'concept')!, template: '', type: '' }, s = start({}, [own]), t = s.text((await s.maker.make(own, 'Title Analysis', s.lit, { related: ['autism'] })).note.path)!;
  assert.match(t, /^---\ntitle: Title Analysis\n[\s\S]*Vasudeva[\s\S]*^year: 2004$[\s\S]*^source: "\[\[@vasudeva2004yoga\]\]"$/m); assert.match(t, /^related:\n {2}- "\[\[autism\]\]"$/m); assert.deepEqual(notices, []);
});
test('a template written without .md is found; a chosen file name and aliases are used', async () => {
  const own = { ...DEFAULT_KINDS[0], template: `/${T}/note-tag` }, s = start({}, [own]), r = await s.maker.make(own, 'Tantrāloka', s.lit, { file: 'tantra: loka', aliases: ['TĀ'] });
  assert.equal(r.note.path, '01 library/tags/tantra loka.md'); assert.match(s.text(r.note.path)!, /^aliases:\n {2}- TĀ$/m); assert.match(s.text(r.note.path)!, /^title: Tantrāloka$/m); assert.deepEqual(notices, []);
});
test('one that cannot be made is an error, and the next one is made all the same', async () => {
  const s = start(), create = s.app.vault.create; s.app.vault.create = async () => { throw new Error('File already exists.'); };
  await assert.rejects(s.maker.make(s.kind('tag'), 'a', null), /already exists/); s.app.vault.create = create;
  assert.equal((await s.maker.make(s.kind('tag'), 'b', null)).made, true);
});

/** The plugin's objects come from another realm. */
const plain = (v: any) => JSON.parse(JSON.stringify(v));
function settings() {
  const app = vault({ [`${T}/note-tag.md`]: TAG, 'a.pdf': '' }), saved: any[] = [];
  app.viewRegistry = { unregisterExtensions() {}, registerExtensions() {} }; app.plugins.enabledPlugins = new Set(); app.workspace.openLinkText = async () => {};
  const p = new Reader(app); p.data = his(); p.saveData = async (d: any) => { saved.push(JSON.parse(JSON.stringify(d))); }; p.wire(); p.scans.tesseract = async () => null;
  const tab = new ReaderSettings(app, quiet(p)); tab.update();
  const field = (label: string) => { const f = tab.containerEl.all().find((e: any) => e.attrs['aria-label'] === label); if (!f) throw new Error(`no ${label}`); return f; };
  const put = async (label: string, v: string) => { const f = field(label); f.value = v; f.fire('change'); await rest(5); };
  return { p, tab, field, put, saved };
}
test('settings: name, folder and template of a kind are changed on leaving the field; nothing else moves', async () => {
  const s = settings(); assert.equal(s.field('Folder of Tag').value, '01 library/tags'); assert.equal(s.field('Template of Entity').value, `${T}/note-entity.md`); assert.equal(s.saved.length, 0);
  await s.put('Folder of Tag', '/tags/'); await s.put('Name of kind 3', 'Notion'); await s.put('Template of Tag', `${T}/note-tag`);
  const k = plain(s.p.prefs().kinds); assert.deepEqual([k[0].folder, k[0].template, k[2].name, k[2].id], ['tags', `${T}/note-tag`, 'Notion', 'concept']); assert.deepEqual(k[1], DEFAULT_KINDS[1]); assert.equal(DEFAULT_KINDS[0].folder, '01 library/tags'); assert.deepEqual(notices, []);
});
test('settings: a name that is taken goes back; a template that is not there is kept, and you are told', async () => {
  const s = settings(); await s.put('Name of kind 2', 'tag'); assert.equal(s.field('Name of kind 2').value, 'Idea'); assert.equal(s.saved.length, 0); assert.equal(notices.length, 1);
  await s.put('Template of Idea', 'x/none.md'); assert.equal(s.p.prefs().kinds[1].template, 'x/none.md'); assert.match(notices[1], /x\/none\.md/);
});
test('settings: what a note gets without a template is what it gets', async () => {
  // No template: all that is known. One that is not there, or asks for more than the date: see the test of the notices above.
  const own = { ...DEFAULT_KINDS[1], template: '' }, m = start({}, [own]), t = m.text((await m.maker.make(own, 'x', m.lit)).note.path)!; for (const k of ['title', 'created', 'author(s)', 'year', 'source']) assert.ok(t.includes(`\n${k}:`), k);
  const s = settings(), about = () => s.tab.getSettingDefinitions().find((g: any) => g.heading === 'New notes').items[0].desc;
  assert.match(about(), /Without a template, a note gets all that is known/); assert.match(about(), /only its title, type and created/);
  s.p.data.settings = { ...s.p.data.settings, kinds: plain(DEFAULT_KINDS).map((k: any) => ({ ...k, type: '' })) }; assert.match(about(), /only its title and created/); assert.doesNotMatch(about(), /type/);
  s.tab.update(); await s.put('Template of Idea', 'x/none.md'); assert.equal(notices.at(-1), 'There is no note x/none.md. Until there is, a new Idea gets its title and created only.');
});
test('settings: a kind is added and taken away again; your six stay', async () => {
  const s = settings(), add = async () => { await s.tab.containerEl.button('Add a kind').press(); await rest(5); };
  await add(); assert.equal(s.saved.length, 0); assert.equal(notices.length, 1); // no name yet
  s.field('Name of the new kind').type('Passage'); s.field('Folder of the new kind').type('01 library/passages'); await add();
  assert.deepEqual(plain(s.p.prefs().kinds)[6], { id: 'passage', name: 'Passage', folder: '01 library/passages', template: '', type: '', ask: ['tags'] });
  assert.throws(() => s.field('Remove Tag'), /no Remove Tag/); await s.field('Remove Passage').press(); await rest(5); assert.deepEqual(plain(s.p.prefs().kinds), DEFAULT_KINDS);
});
