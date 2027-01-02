// Literature Reader: whom a guessed or typed name means among the people of the vault. Every name is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meant, nameAt, peopleLike, speakers, unlinked, type Person } from '../src/core/people.ts';

const P: Person[] = [
  { name: 'Robert L. Halden', note: true, works: 1 }, { name: 'Ada Winter', works: 4 }, { name: 'Ada M. Winter', works: 1 }, { name: 'Jörg Müller', note: true, works: 2 },
  { name: 'Wei Zhang', works: 1 }, { name: 'Li Na Chen', works: 1 }, { name: 'Lu Chen', works: 1 }, { name: 'Paul de Vries', note: true, also: ['P. Devries', 'Uncle Paul'], works: 0 },
];
const is = (n: string, people = P): unknown => { const m = meant(n, people); return m && [m.name, m.sure]; };

test('a guessed name is the one your notes have, if only one fits', () => {
  assert.deepEqual(is('Robert Halden'), ['Robert L. Halden', true]); assert.deepEqual(is('Halden, Robert'), ['Robert L. Halden', true]); assert.deepEqual(is('R. Halden'), ['Robert L. Halden', false]); assert.deepEqual(is('R. L. Halden'), ['Robert L. Halden', false]);
  assert.deepEqual(is('Jorg Muller'), ['Jörg Müller', true]); assert.deepEqual(is('Uncle Paul'), ['Paul de Vries', true]);
});
test('nothing is said of a name that is right, unknown, contradicts, or could be several', () => {
  for (const n of ['Robert L. Halden', 'Halden, Robert L.', 'Robert A. Halden', 'Roberta Halden', 'Halden', 'Ada Winter', 'L. Chen', 'Somebody Else', '', 'Wei Zhang']) assert.equal(is(n), null, n);
});
test('a wrong spelling that is in the vault already does not win over the one with a note, or the one used more', () => {
  assert.deepEqual(is('Robert Halden', [...P, { name: 'Robert Halden', works: 1 }]), ['Robert L. Halden', true]);
  assert.equal(is('Robert Halden', [...P, { name: 'Robert Halden', note: true, works: 1 }]), null);
  assert.deepEqual(is('Ada M. Winter'), ['Ada Winter', true]);
});
test('typing finds them by any part, without accents, and as a link', () => {
  const f = (t: string): string[] => peopleLike(t, P).map((p) => p.name);
  assert.deepEqual(f('hal'), ['Robert L. Halden']); assert.deepEqual(f('[[RObert L. Ha'), ['Robert L. Halden']); assert.deepEqual(f('muller'), ['Jörg Müller']); assert.deepEqual(f('Halden, Rob'), ['Robert L. Halden']);
  assert.deepEqual(f('winter'), ['Ada Winter', 'Ada M. Winter']); assert.deepEqual(f('uncle'), ['Paul de Vries']); assert.deepEqual(f(''), []); assert.deepEqual(f('xyz'), []); assert.equal(peopleLike('a', P, 2).length <= 2, true);
});
test('links are names, and several speakers stand in one line', () => {
  assert.equal(unlinked('[[Robert L. Halden]]'), 'Robert L. Halden'); assert.equal(unlinked('[[figures/Ada Winter|Ada]], [[Wei Zhang]]'), 'Ada Winter, Wei Zhang');
  assert.equal(speakers('[[Ada Winter]], Wei Zhang'), 'Ada Winter\nWei Zhang'); assert.equal(speakers('Halden, Robert'), 'Halden, Robert');
});
test('the name the cursor stands in', () => {
  const at = (t: string, c: number, many = false): string => t.slice(...nameAt(t, c, many));
  assert.equal(at('Ada Winter, Wei Zh', 18), 'Wei Zh'); assert.equal(at('Ada Winter, Wei Zh', 3), 'Ada Winter'); assert.equal(at('Halden, Rob', 10), 'Halden, Rob'); assert.equal(at('', 0), ''); assert.equal(at('Ada Winter, ', 12), '');
  assert.equal(at('Ada Winter\nWei\nLu Chen', 13, true), 'Wei'); assert.equal(at('Ada Winter\n', 11, true), ''); assert.equal(at('Ada', 0, true), 'Ada');
});

// ---- in the windows

const { beforeEach } = await import('node:test'), { adapter, notices, said } = await import('./adapter.ts') as any, { COLORS, reset, rest } = await import('./literature-reader.ts') as any, { vault } = await import('./pdf-vault.ts') as any;
const Reader = (adapter('src/literature-reader/main.ts') as any).default, { ReferenceForm } = adapter('src/literature-reader/form.ts') as any;
beforeEach(async () => { await reset(); notices.length = 0; said.length = 0; });
const NOTES = { '01 library/entities/Robert L. Halden.md': '---\ntitle: Robert L. Halden\ntype:\n  - "[[entities]]"\n---\n', 'b/King.md': '---\ntitle: King\nauthor(s):\n  - "[[Robert L. Halden]]"\n---\n', 'b/Lamps.md': '---\ntitle: Lamps\nauthor(s):\n  - "[[Ada Winter]]"\n---\n' };
function start(): any {
  const app = vault(NOTES), p = new Reader(app);
  p.data = {}; p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', folder: '01 library/literature', files: 'files/papers', books: 'books', covers: 'files/books', bibliography: '', body: '## Notes', hears: 'apple' }); p.wire(); p.taken = true;
  app.onPdf = async (v: any) => { v.setWaiting = () => {}; v.state = {}; };
  p.tapes.missing = () => null; p.tapes.start = async () => {}; p.tapes.whisper = () => 'no'; p.adding.whereIs = () => '/his/x.mp3';
  return { app, p, md: () => [...app.all.keys()].find((x: string) => x.endsWith('.md') && !(x in NOTES))! };
}
const field = (w: any, name: string): any => w.contentEl.querySelectorAll('input').find((i: any) => i.getAttribute?.('aria-label') === name || i.attrs?.['aria-label'] === name);
const names = (w: any): string[] => w.contentEl.querySelectorAll('.pdfr-names button span').map((b: any) => b.text);
const FILE = 'Before you continue to YouTube - 012 - [RH12] Dr. Robert Halden | The Keeper Within- A Study (1989).mp3';

test('the guessed speaker of a recording gets the name of your notes, says so, and can be taken back', async () => {
  const s = start(), w = s.p.adding.tape(new File(['x'], FILE)), f = field(w, 'Speaker');
  assert.equal(f.value, 'Robert L. Halden'); assert.match(w.contentEl.querySelector('.pdfr-same').textContent, /Your notes write Robert Halden like this/);
  w.contentEl.button('Keep Robert Halden').fire('click'); assert.equal(f.value, 'Robert Halden'); assert.equal(w.contentEl.querySelector('.pdfr-same'), null);
  f.type('[[rob'); assert.deepEqual(names(w), ['Robert L. Halden']); f.fire('keydown', { key: 'ArrowDown' }); f.fire('keydown', { key: 'Enter' }); assert.equal(f.value, 'Robert L. Halden'); assert.deepEqual(names(w), []);
  f.type('[[Robert L. Halden]]'); w.contentEl.button('Add').fire('click'); await rest(30);
  assert.match(s.app.text(s.md()), /author\(s\)[^\n]*\n?[^\n]*"?\[\[Robert L\. Halden\]\]/); assert.doesNotMatch(s.app.text(s.md()), /\[\[\[\[|\[\[Robert Halden/);
});
test('Enter without a choice in the list adds what you typed: a new person stays a new person', async () => {
  const s = start(), w = s.p.adding.tape(new File(['x'], 'talk.mp3')), f = field(w, 'Speaker');
  f.type('Roberta Hal'); assert.deepEqual(names(w), []); f.type('Robert Hal'); assert.deepEqual(names(w), ['Robert L. Halden']); f.fire('keydown', { key: 'Enter' }); await rest(30);
  assert.match(s.app.text(s.md()), /\[\[Robert Hal\]\]/);
});
test('the form for a reference offers names for the line you are in, and changes none by itself', async () => {
  const saved: any[] = [], people = (): Person[] => P, f = new ReferenceForm({}, 'Edit', { type: 'book', title: 'King', author: [{ given: 'Robert', family: 'Halden' }, { given: 'Ada', family: 'Winter' }] }, async (c: any) => { saved.push(c); }, people); f.close = () => {}; f.open();
  const a = f.contentEl.all().find((e: any) => e.dataset.field === 'author'); assert.equal(a.value, 'Robert Halden\nAda Winter');
  f.contentEl.button('Use Robert L. Halden').fire('click'); assert.equal(a.value, 'Robert L. Halden\nAda Winter'); assert.equal(f.contentEl.querySelector('.pdfr-same'), null);
  a.type('Robert L. Halden\nmull'); assert.deepEqual(names(f), ['Jörg Müller']); f.contentEl.querySelector('.pdfr-names button').fire('click'); assert.equal(a.value, 'Robert L. Halden\nJörg Müller');
  f.contentEl.button('Save').fire('click'); await rest(5); assert.equal(JSON.stringify(saved[0].author), '[{"given":"Robert L.","family":"Halden"},{"given":"Jörg","family":"Müller"}]');
});
test('a paper that is added by itself keeps the name of the catalogue until you press; then only that name changes', async () => {
  const s = start(), csl = { id: '', type: 'article-journal', title: 'On keepers', author: [{ given: 'Robert', family: 'Halden' }, { given: 'Ada', family: 'Winter' }], issued: { 'date-parts': [[1991]] }, DOI: '10.1/k' };
  s.p.library.full = async (w: any) => w; s.p.adding.cover = async () => null;
  const note = await s.p.adding.addWork({ key: 'halden1991keepers', type: csl.type, title: csl.title, authors: ['Robert Halden', 'Ada Winter'], year: '1991', csl });
  assert.match(s.app.text(note.path), /\[\[Robert Halden\]\]/); assert.equal(said.length, 1); assert.match(notices.join(), /Robert Halden may be Robert L\. Halden in your notes/);
  said[0].button('Use Robert L. Halden').fire('click'); await rest(20);
  const t = s.app.text(note.path); assert.match(t, /\[\[Robert L\. Halden\]\], \[\[Ada Winter\]\]/); assert.doesNotMatch(t, /\[\[Robert Halden\]\]/);
});
