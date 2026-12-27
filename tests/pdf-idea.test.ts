// Literature Reader: an idea of your own, started from the page of a tag (the simple model, point 3).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, notices, obsidian } from './adapter.ts';
import { COLORS, reset, rest } from './literature-reader.ts';
import { HIS_KINDS, vault } from './pdf-vault.ts';
import { DEFAULT_KINDS } from '../src/core/note-make.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default;
beforeEach(async () => { await reset(); notices.length = 0; obsidian.Platform.isMobile = false; });

const TAG = '---\ntype: "[[tags]]"\n---\n', HL = '> [!hl] [[play]]\n> Said so.\n', IDEA = '---\ntitle:\ntype:\n  - "[[ideas]]"\nrelated:\ncreated: <% tp.date.now(\'YYYY-MM-DD\') %>\n---\n\n\n\n---\n\n# References\n';
function start(files: Record<string, string> = {}, kinds: any = HIS_KINDS) {
  const app = vault({ 'my/things/play.md': TAG, 'v/talk.md': HL, 'z/other.md': '', 'useful/templates/note-idea.md': IDEA, ...files }), p = new Reader(app);
  p.prefs = () => ({ colors: COLORS, noteSide: 'right', opens: 'reader', head: false, passages: true, folder: 'lit', books: 'books', kinds }); p.saveData = async () => {}; p.wire();
  app.workspace.getActiveFile = () => app.active?.view.file ?? null;
  const on = (path: string): any => { const v = app.show(path); app.active = v.leaf; return v; };
  let w: any = null; const open = p.newIdea.bind(p); p.newIdea = (f: any) => (w = open(f));
  const field = (label: string) => w.contentEl.all().find((e: any) => e.attrs['aria-label'] === label), says = () => w.contentEl.all().map((e: any) => e.text).join(' ');
  const make = async (title: string) => { assert.equal(p.ideaHere(false), true); field('Title').type(title); field('Title').fire('keydown', { key: 'Enter', preventDefault() {} }); await rest(10); await p.settled(); };
  return { app, p, on, field, says, make, w: () => w };
}

test('New idea from this tag: title only; the idea has its folder, template and the tag in related, and opens beside', async () => {
  const s = start(), tag = s.on('my/things/play.md'); await s.make('What is Play');
  assert.equal(s.w().shut, true); assert.equal(s.field('Chapter'), undefined);
  assert.equal(s.w().shouldRestoreSelection, false); // else Obsidian gives the keyboard back to the tag's note, and your next words land there

  assert.match(s.app.text('03 ideas/What is Play.md'), /^title: What is Play\ntype:\n {2}- "\[\[ideas\]\]"\nrelated:\n {2}- "\[\[play\]\]"\ncreated: \d{4}-\d\d-\d\d\n---[\s\S]*# References\n$/m);
  assert.equal(s.app.text('my/things/play.md'), TAG); assert.equal(s.app.text('v/talk.md'), HL); assert.equal(s.app.text('z/other.md'), '');
  assert.equal(tag.leaf.view.file.path, 'my/things/play.md'); assert.equal(s.app.split.from, tag.leaf); assert.equal(s.app.split.leaf.view.file.path, '03 ideas/What is Play.md'); assert.equal(s.app.active, s.app.split.leaf);
});
test('without a template, in neutral folders', async () => {
  const s = start({ 'Tags/play.md': '' }, DEFAULT_KINDS); s.on('Tags/play.md'); await s.make('Mine');
  assert.match(s.app.text('Ideas/Mine.md'), /^---\ntitle: Mine\ncreated: [\d-]+\nrelated:\n {2}- "\[\[play\]\]"\n---\n$/); assert.equal(notices.length, 0);
});
test('a template without related, or one that is not there: the tag is linked all the same', async () => {
  const s = start({ 'useful/templates/note-idea.md': '---\ntitle:\n---\nBody\n' }); s.on('my/things/play.md'); await s.make('One'); assert.match(s.app.text('03 ideas/One.md'), /related:\n {2}- "\[\[play\]\]"\n---\nBody\n$/);
  const t = start({}, HIS_KINDS.map((k) => ({ ...k, template: k.id === 'idea' ? 'no/such' : k.template }))); t.on('my/things/play.md'); await t.make('Two'); assert.match(t.app.text('03 ideas/Two.md'), /related:\n {2}- "\[\[play\]\]"/); assert.match(notices.join(), /no\/such/);
});
test('a template that fills in related itself: it is kept, and you are told that the tag is not linked', async () => {
  const s = start({ 'useful/templates/note-idea.md': '---\ntitle:\nrelated: "[[home]]"\n---\n' }); s.on('my/things/play.md'); await s.make('One');
  assert.match(s.app.text('03 ideas/One.md'), /^related: "\[\[home\]\]"$/m); assert.match(notices.join(), /One has no link to play/);
});
test('a note with this title or file name: you are told, it opens, nothing is made', async () => {
  const s = start({ 'z/Old Thought.md': 'Mine.\n' }), n = s.app.all.size; s.on('my/things/play.md'); s.p.ideaHere(false); s.field('Title').type('old thought'); assert.match(s.says(), /There is a note already: Old Thought\. It opens\./);
  await s.make('old thought'); assert.equal(s.app.all.size, n); assert.equal(s.app.text('z/Old Thought.md'), 'Mine.\n'); assert.equal(s.app.active.view.file.path, 'z/Old Thought.md');
});
test('the name of the tag itself: the window stays and says why', async () => {
  const s = start(), n = s.app.all.size; s.on('my/things/play.md'); await s.make('Play'); assert.equal(s.w().shut, false); assert.match(s.says(), /name of this note/); assert.equal(s.app.all.size, n);
});
test('the command is there on a tag, a concept and a page with passages; not elsewhere, not on a phone', async () => {
  const s = start({ 'c/c.md': '---\ntype: "[[concepts]]"\n---\n' }), is = (path: string) => { s.on(path); return s.p.ideaHere(true); };
  assert.equal(is('my/things/play.md'), true); assert.equal(is('c/c.md'), true); assert.equal(is('z/other.md'), false); s.app.active = null; assert.equal(s.p.ideaHere(true), false); assert.equal(s.w(), null);
  // Passages shown under a note that is no tag by type or folder.
  const t = start({ 'my/things/play.md': '' }), v = t.on('my/things/play.md'); assert.equal(t.p.ideaHere(true), false);
  const sizer = v.contentEl.createDiv(); sizer.createDiv({ cls: 'embedded-backlinks' }); await t.p.foot.update(); await rest(2); assert.equal(t.p.ideaHere(true), true);
  obsidian.Platform.isMobile = true; assert.equal(t.p.ideaHere(true), false);
});
