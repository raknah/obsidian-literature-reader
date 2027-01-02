// Literature Reader: adding a PDF. Which work it is, where file and note go, and that nothing is overwritten or half made.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { titleOf } from '../src/core/pdf-identify.ts';
import { notesFor, withPdf } from '../src/core/pdf-pair.ts';
import { adapter, notices, obsidian } from './adapter.ts';
import { COLORS, lib, reset, rest } from './literature-reader.ts';
import { vault } from './pdf-vault.ts';

const Reader = (adapter<any>('src/literature-reader/main.ts')).default, { Doc } = adapter<any>('src/literature-reader/engine.ts');
const sent: string[] = [];
let shelf: any[] = [], papers: any[] = [], offline = false, known: Record<string, any> = {}, gate: Promise<void> | null = null, covers: Record<string, ArrayBuffer> = {};
beforeEach(async () => {
  await reset(); notices.length = 0; sent.length = 0; shelf = []; papers = []; offline = false; lib.pages = 3; known = {}; gate = null; covers = {};
  // The catalogues, as they answer.
  obsidian.requestUrl = async (o: any) => {
    const url = decodeURIComponent(o.url), ok = (json: any) => ({ status: 200, json }), none = { status: 404, json: {} };
    sent.push(url.replace('https://doi.org/', ''));
    if (offline) throw new Error('net');
    if (url.startsWith('https://doi.org/')) { await gate; const w = Object.entries(known).find(([k]) => k.toLowerCase() === url.slice(16).toLowerCase())?.[1]; return w ? ok(w) : none; }
    if (url.includes('/api/books?')) { const i = /ISBN:(\d+)/.exec(url)![1], w = known[i]; return ok(w ? { [`ISBN:${i}`]: w } : {}); }
    if (url.includes('openlibrary.org/search.json')) return ok({ docs: shelf });
    if (url.includes('/editions.json')) return ok({ entries: known.editions ?? [] });
    if (url.includes('api.crossref.org')) return ok({ message: { items: papers } });
    const c = Object.entries(covers).find(([k]) => url.includes(k)); return c ? { status: 200, arrayBuffer: c[1] } : none;
  };
});
const DOI = '10.1038/s41593-025-01965-8', PAPER = `A common anomaly across mouse models\nhttps://doi.org/${DOI}`;
const csl = (title: string, more: any = {}) => ({ type: 'journal-article', title, author: [{ given: 'Jean-Paul', family: 'Noel' }], issued: { 'date-parts': [[2025]] }, DOI, ...more });
const file = (name: string, bytes = `%PDF-1.7 ${name}`): any => ({ name, arrayBuffer: async () => new TextEncoder().encode(bytes).buffer });

const PLACES = { folder: 'lit', files: 'files/papers', books: 'books', covers: 'covers', bibliography: '', body: '## Notes' };
/** A vault, and catalogues that know some works by number. */
function start(works: Record<string, any> = {}, files: Record<string, string> = {}) {
  known = works;
  const app = vault(files), forms: { heading: string; csl: any; save(c: any): Promise<any> }[] = [];
  const p = new Reader(app); p.data = {}; p.prefs = () => ({ colors: COLORS, dropRefs: true, noteSide: 'right', opens: 'reader', ...PLACES }); p.wire(); p.taken = true;
  app.views['literature-reader-which'] = (l: any) => p.whichView(l); app.onPdf = async (v: any) => { v.doc = await Doc.open(new ArrayBuffer(1)); v.state = ((p.data.files ??= {})[v.file.path] ??= {}); await p.opened(v); };
  p.adding.form = (heading: string, c: any, save: any) => forms.push({ heading, csl: c, save });
  const which = (): any => app.leaves.find((l: any) => l.view.type === 'literature-reader-which')?.view, note = (path: string): any => app.leaves.find((l: any) => l.view.type === 'markdown' && l.view.file.path === path)?.view;
  const text = (): string => which()?.contentEl.all().map((e: any) => e.text).filter(Boolean).join(' ') ?? '';
  return { app, p, forms, which, note, text, paths: () => [...app.all.keys()].sort() };
}

test('a DOI that fits: the note stands beside the PDF, you are asked nothing', async () => {
  lib.text = (n) => (n === 1 ? PAPER : 'text'); const s = start({ [DOI]: csl('A common anomaly across mouse models') });
  await s.p.adding.addPdf(file('s41593.pdf')); await rest(10);
  assert.deepEqual(s.paths(), ['files/papers/noel2025common/noel2025common.pdf', 'lit/@noel2025common.md']); assert.equal(s.which(), undefined);
  assert.ok(s.note('lit/@noel2025common.md')); assert.equal(s.app.active.view.type, 'literature-reader'); assert.deepEqual(sent, [DOI]);
  assert.equal(s.p.pairs.noteOf(s.app.file('files/papers/noel2025common/noel2025common.pdf')).path, 'lit/@noel2025common.md');
});
test('the search for a new PDF switched off: you are asked, and nothing is sent before you search', async () => {
  lib.text = (n) => (n === 1 ? PAPER : 'text'); const s = start({ [DOI]: csl('A common anomaly across mouse models') }), was = s.p.prefs; s.p.prefs = () => ({ ...was(), findRefs: false });
  await s.p.adding.addPdf(file('s41593.pdf')); await rest(10);
  assert.equal(sent.length, 0); assert.match(s.text(), /Which work is this\?.*Search for these words/); assert.deepEqual(s.paths(), ['files/papers/s41593.pdf']);
  s.which().contentEl.querySelector('input').fire('keydown', { key: 'Enter', preventDefault() {} }); await rest(10); assert.ok(sent.includes(DOI)); assert.match(s.text(), /A common anomaly across mouse models/);
});
test('a DOI whose title is not on the pages must not name the file: you are asked, with the words filled in', async () => {
  lib.text = (n) => (n === 1 ? PAPER : 'text'); const s = start({ [DOI]: csl('Something else entirely different') });
  shelf = [{ title: 'Conceptual Mathematics', author_name: ['F. William Lawvere'], first_publish_year: 1991, editions: { docs: [{ title: 'Conceptual Mathematics', publish_date: ['June 2009'], isbn: ['9780521894852'] }] } }];
  await s.p.adding.addPdf(file('Conceptual Mathematics - Lawvere (2009).pdf')); await rest(10);
  assert.match(s.text(), /Which work is this\?/); assert.equal(s.which().contentEl.querySelector('input').value, 'Conceptual Mathematics Lawvere');
  // The words of its title wait for your press; the number went out when you added it.
  assert.deepEqual(sent, [DOI]); assert.doesNotMatch(s.text(), /Lawvere, 2009/); s.which().contentEl.button(/^$/).fire('click'); await rest(10); assert.match(s.text(), /F\. William Lawvere, 2009/); assert.doesNotMatch(s.text(), /Search for these words/);
  assert.deepEqual(s.paths(), ['files/papers/Conceptual Mathematics - Lawvere (2009).pdf']);
  assert.equal(sent.length, 3); assert.ok(sent.every((u) => u === DOI || /^https:\/\/(openlibrary\.org\/search\.json\?q|api\.crossref\.org\/works\?query\.bibliographic)=Conceptual Mathematics Lawvere&/.test(u)));
});
test('Enter searches, and then takes the first: the note is made from it, the PDF moves to its name', async () => {
  shelf = [{ title: 'Conceptual Mathematics', author_name: ['F. William Lawvere'], first_publish_year: 1991, editions: { docs: [{ title: 'Conceptual Mathematics', publish_date: ['2009'], isbn: ['9780521894852'] }] } }];
  const s = start({ '9780521894852': { title: 'Conceptual Mathematics', authors: [{ name: 'F. William Lawvere' }], publish_date: '2009' } }); await s.p.adding.addPdf(file('Conceptual Mathematics - Lawvere.pdf')); await rest(10);
  s.which().contentEl.querySelector('input').fire('keydown', { key: 'Enter' }); await rest(10); assert.equal(s.paths().length, 1); s.which().contentEl.querySelector('input').fire('keydown', { key: 'Enter' }); await rest(10);
  assert.deepEqual(s.paths(), ['books/Conceptual Mathematics.md', 'covers/Conceptual Mathematics.webp', 'covers/lawvere2009conceptual/lawvere2009conceptual.pdf']); assert.equal(s.which(), undefined);
  assert.match(s.app.text('books/Conceptual Mathematics.md'), /\naliases:\n {2}- "@lawvere2009conceptual"\n[\s\S]*\ncover: covers\/Conceptual Mathematics\.webp\n/);
});
test('offline: the question, and Decide later makes a note with the title only', async () => {
  lib.text = () => PAPER; offline = true; const s = start({ [DOI]: csl('A common anomaly across mouse models') }); await s.p.adding.addPdf(file('The Order of Time - Rovelli.pdf')); await rest(10);
  s.which().contentEl.querySelector('input').fire('keydown', { key: 'Enter', preventDefault() {} }); await rest(10); assert.match(s.text(), /cannot be reached/); s.which().contentEl.button('Decide later').fire('click'); await rest(10);
  assert.equal(s.app.text('lit/The Order of Time.md'), '---\ntitle: "The Order of Time"\npdf: "[[The Order of Time - Rovelli.pdf]]"\n---\n\n# [[The Order of Time - Rovelli.pdf|PDF]]\n\n'); assert.equal(s.which(), undefined); assert.ok(s.note('lit/The Order of Time.md'));
});
test('a work that is in the vault: its note opens, nothing is made; a note without a PDF gets this one', async () => {
  lib.text = () => PAPER; const own = `---\ntitle: "A common anomaly across mouse models"\nDOI: "${DOI}"\n---\nHis words.\n`;
  const a = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'my/noel.md': own.replace('---\nHis', 'pdf: "[[old.pdf]]"\n---\nHis'), 'files/old.pdf': '' }); await a.p.adding.addPdf(file('x.pdf')); await rest(10);
  assert.deepEqual(a.paths(), ['files/old.pdf', 'my/noel.md']); assert.ok(a.note('my/noel.md')); assert.equal(a.app.leaves.find((l: any) => l.view.type === 'literature-reader').view.file.path, 'files/old.pdf'); assert.deepEqual(sent, []);
  const b = start({}, { 'my/noel.md': own }); await b.p.adding.addPdf(file('x.pdf')); await rest(10);
  assert.deepEqual(b.paths(), ['files/papers/x.pdf', 'my/noel.md']); assert.equal(b.app.text('my/noel.md'), own.replace('---\nHis', 'pdf: "[[x.pdf]]"\n---\nHis')); assert.ok(b.note('my/noel.md'));
});
test('two notes with the same DOI: the one that has the PDF', async () => {
  lib.text = () => PAPER; const own = (more: string): string => `---\ntitle: "A common anomaly across mouse models"\nDOI: "${DOI}"\n${more}---\n`;
  const s = start({}, { 'a/copy.md': own(''), 'lit/@noel.md': own('pdf: "[[old.pdf]]"\n'), 'files/old.pdf': '' }); await s.p.adding.addPdf(file('x.pdf')); await rest(10);
  assert.ok(s.note('lit/@noel.md')); assert.equal(s.app.text('a/copy.md'), own('')); assert.equal(s.paths().length, 3);
});
test('the same file twice opens the first', async () => {
  const s = start(); await s.p.adding.addPdf(file('a.pdf', '%PDF same')); await s.p.adding.addPdf(file('b.pdf', '%PDF same')); assert.deepEqual(s.paths(), ['files/papers/a.pdf']);
});
test('another file of the same name gets a name of its own, and so does another work with the same key', async () => {
  const s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'files/papers/paper.pdf': 'his', 'lit/@noel2025common.md': '---\ntitle: "Common ground"\n---\n' });
  lib.text = () => 'nothing'; await s.p.adding.addPdf(file('paper.pdf')); assert.deepEqual(s.paths().slice(0, 2), ['files/papers/paper 2.pdf', 'files/papers/paper.pdf']); assert.equal(s.app.text('files/papers/paper.pdf'), 'his');
  lib.text = () => PAPER; await s.p.adding.addPdf(file('other.pdf')); await rest(10); assert.ok(s.app.all.has('lit/@noel2025commonb.md') && s.app.all.has('files/papers/noel2025commonb/noel2025commonb.pdf')); assert.match(s.app.text('lit/@noel2025common.md'), /Common ground/);
});
test('damaged, locked, or no PDF: you are told which, and nothing is copied', async () => {
  const s = start(); await s.p.adding.addPdf(file('notes.pdf', 'PK zip')); lib.fail = 'InvalidPDFException'; await s.p.adding.addPdf(file('broken.pdf')); lib.fail = 'PasswordException'; await s.p.adding.addPdf(file('locked.pdf'));
  assert.match(notices[0], /notes\.pdf is not a PDF/); assert.match(notices[1], /broken\.pdf is damaged/); assert.match(notices[2], /locked\.pdf has a password/); assert.deepEqual(s.paths(), []); assert.equal(s.app.leaves.length, 0);
});
test('a PDF in the vault without a note asks once, sends nothing by itself, and choosing a note writes only its pdf', async () => {
  const s = start({}, { 'files/alon.pdf': '', 'my/Systems Biology.md': '---\ntitle: "Systems Biology"\n---\nText.\n' }); const l = s.app.workspace.getLeaf(); await l.openFile(s.app.file('files/alon.pdf'), {}); await rest(10);
  assert.match(s.text(), /Which work is this/); assert.deepEqual(sent, []);
  const f = s.which().contentEl.querySelector('input'); f.type('systems'); await rest(5); s.which().contentEl.button(/^$/).fire('click'); await rest(10);
  assert.equal(s.app.text('my/Systems Biology.md'), '---\ntitle: "Systems Biology"\npdf: "[[alon.pdf]]"\n---\nText.\n'); assert.ok(s.note('my/Systems Biology.md'));
  const t = start({}, { 'files/alon.pdf': '' }), k = t.app.workspace.getLeaf(); await k.openFile(t.app.file('files/alon.pdf'), {}); await rest(5); t.app.leaves.find((x: any) => x.view.type === 'literature-reader-which').detach(); await k.openFile(t.app.file('files/alon.pdf'), {}); await rest(5); assert.equal(t.which(), undefined);
});
test('by hand: the form has the title, and its answer makes the note', async () => {
  const s = start(); await s.p.adding.addPdf(file('Order of Time - Rovelli.pdf')); await rest(10); s.which().contentEl.button('Fill in by hand').fire('click'); const f = s.forms[0]; assert.deepEqual([f.csl.title, f.csl.type], ['Order of Time', 'article-journal']); assert.equal(s.paths().length, 1);
  await f.save({ type: 'book', title: 'The Order of Time', author: [{ given: 'Carlo', family: 'Rovelli' }], issued: { 'date-parts': [[2018]] } }); await rest(10); assert.equal(s.which(), undefined); assert.ok(s.note('books/The Order of Time.md'));
  const t = s.app.text('books/The Order of Time.md'); assert.match(t, /^---\ntitle: The Order of Time\n[\s\S]*\ntype:\n {2}- "\[\[books\]\]"\n/); assert.match(t, /\npdf: "\[\[rovelli2018order\.pdf\]\]"\n---\n\n# \[\[rovelli2018order\.pdf\|PDF\]\]\n\n$/);
});
test('Find the reference is there from the note as well as from the PDF', async () => {
  const s = start({}, { 'files/a.pdf': '', 'lit/@a.md': '---\npdf: "[[a.pdf]]"\n---\n', 'other.md': '' }), l = s.app.workspace.getLeaf(); await l.openFile(s.app.file('files/a.pdf'), {});
  s.app.workspace.getActiveViewOfType = () => null; s.app.workspace.getActiveFile = () => s.app.file('lit/@a.md'); assert.equal(s.p.reading(), l.view); s.app.workspace.getActiveFile = () => s.app.file('other.md'); assert.equal(s.p.reading(), null);
});
test('marks made while it is looking wait for the note; marks made at the question make the title note', async () => {
  lib.text = () => PAPER; let go!: () => void; const s = start({ [DOI]: csl('A common anomaly across mouse models') }); gate = new Promise<void>((r) => { go = r; });
  const adding = s.p.adding.addPdf(file('x.pdf')); await rest(20); assert.match(s.text(), /Finding the reference/); const pdf = s.app.file('files/papers/x.pdf'), note = s.p.adding.noteFor(pdf); go(); await adding; assert.equal((await note).path, 'lit/@noel2025common.md');
  lib.text = () => 'nothing'; await s.p.adding.addPdf(file('Order of Time - Rovelli.pdf')); await rest(10); assert.equal((await s.p.adding.noteFor(s.app.file('files/papers/Order of Time - Rovelli.pdf'))).path, 'lit/Order of Time.md');
});
test('Find the reference later: empty properties are filled, yours stay, note and PDF take the new name', async () => {
  const s = start({ [DOI]: csl('A common anomaly across mouse models') }); lib.text = () => 'nothing'; await s.p.adding.addPdf(file('Common anomaly - Noel.pdf')); await rest(10); s.which().contentEl.button('Decide later').fire('click'); await rest(10);
  const pdf = s.app.file('files/papers/Common anomaly - Noel.pdf'), n = s.app.file('lit/Common anomaly.md'); await s.app.fileManager.processFrontMatter(n, (o: any) => { o.year = '1999'; });
  lib.text = () => PAPER; const leaf = s.app.leaves.find((l: any) => l.view.type === 'literature-reader'); await s.p.adding.find({ file: pdf, leaf }); await rest(10);
  assert.deepEqual(s.paths(), ['files/papers/noel2025common/noel2025common.pdf', 'lit/@noel2025common.md']); const t = s.app.text('lit/@noel2025common.md');
  assert.match(t, /title: "A common anomaly across mouse models"/); assert.match(t, /year: "1999"/); assert.match(t, new RegExp(`DOI: "${DOI}"`)); assert.match(t, /pdf: "\[\[noel2025common\.pdf\]\]"/);
});
test('pdf goes into the properties of a note you have, and nothing else changes', () => {
  const put = (t: string): string | null => { const c = withPdf(t, 'x.pdf'); return c && t.slice(0, c.from) + c.insert + t.slice(c.to); };
  assert.equal(put("---\nauthor(s): ['[[A]]']\nyear:   1999\n---\nText\n"), "---\nauthor(s): ['[[A]]']\nyear:   1999\npdf: \"[[x.pdf]]\"\n---\nText\n"); assert.equal(put('---\r\npdf:\r\na: 1\r\n---\r\n'), '---\r\npdf: "[[x.pdf]]"\r\na: 1\r\n---\r\n');
  assert.equal(put('Text\n'), '---\npdf: "[[x.pdf]]"\n---\nText\n'); assert.equal(put('---\npdf: "[[old.pdf]]"\n---\n'), null);
  assert.equal(put('---\npdf:\n  - "[[gone.pdf]]"\n---\n'), null); assert.equal(put('---\npdf:\n\n- "[[gone.pdf]]"\n---\n'), null);
  for (const none of ['[]', 'null', '~', '[ ]']) assert.equal(put(`---\npdf: ${none}\n---\n`), '---\npdf: "[[x.pdf]]"\n---\n', none);
  for (const q of ['"', "'"]) { assert.equal(put(`---\n${q}pdf${q}: "[[old.pdf]]"\n---\n`), null); assert.equal(put(`---\n${q}pdf${q}:\na: 1\n---\n`), '---\npdf: "[[x.pdf]]"\na: 1\n---\n'); assert.equal(put(`---\n${q}epub${q}: "[[old.epub]]"\n---\n`), null); }
  const c = withPdf('', 'The "Order" of Time.pdf')!; assert.equal(c.insert, '---\npdf: "[[The \\"Order\\" of Time.pdf]]"\n---\n');
});
test('your notes for some words: name, title and authors; literature first; not one that shares a single word', () => {
  const n = (path: string, text = '', kinds: string[] = []) => ({ path, text, kinds }), all = [n('a/systems.md'), n('b/@alon2019.md', 'An Introduction to Systems Biology Uri Alon', ['books']), n('c/Biology.md')];
  assert.deepEqual(notesFor('Introduction to Systems Biology Alon', all).map((x) => x.path), ['b/@alon2019.md']); assert.deepEqual(notesFor('systems', all).map((x) => x.path), ['b/@alon2019.md', 'a/systems.md']); assert.deepEqual(notesFor('to', all), []);
  assert.deepEqual(notesFor('The Yoga of the Malinivijayottaratantra', [n('b/The Yoga Sutras of Patañjali.md', '', ['books'])]), []);
});
test('a title out of a file name', () => {
  assert.equal(titleOf({ file: 'Conceptual Mathematics - Lawvere, Schanuel (2009).pdf', firstPage: '' }), 'Conceptual Mathematics'); assert.equal(titleOf({ file: 'Lawvere, Schanuel - Conceptual Mathematics.pdf', firstPage: '' }), 'Conceptual Mathematics');
  assert.equal(titleOf({ file: 'Conceptual Mathematics - Lawvere (2009).pdf', firstPage: '' }), 'Conceptual Mathematics'); assert.equal(titleOf({ file: 'Uri Alon - An Introduction to Systems Biology.pdf', firstPage: '' }), 'An Introduction to Systems Biology');
  assert.equal(titleOf({ file: 's41593-025.pdf', title: 'A common anomaly', firstPage: '' }), 'A common anomaly'); assert.equal(titleOf({ file: 'scan0001.pdf', firstPage: '' }), 'scan0001');
});
test('a file with quotation marks in its name: the properties can still be read', async () => {
  const s = start({}, { 'files/The "Order" of Time.pdf': '' }), n = await s.p.adding.noteFor(s.app.file('files/The "Order" of Time.pdf')); assert.match(s.app.text(n.path), /\npdf: "\[\[The \\"Order\\" of Time\.pdf\]\]"\n/);
});
test('a canvas uses the PDF: it keeps its place and name, and the canvas is not touched', async () => {
  const c = '{"nodes":[{"type":"file","file":"files/papers/x.pdf"}]}', s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'files/papers/x.pdf': '', 'my.canvas': c }); lib.text = () => PAPER;
  const l = s.app.workspace.getLeaf(); await l.openFile(s.app.file('files/papers/x.pdf'), {}); await rest(10); await s.p.adding.find({ file: s.app.file('files/papers/x.pdf'), leaf: l }); await rest(10);
  assert.deepEqual(s.paths(), ['files/papers/x.pdf', 'lit/@noel2025common.md', 'my.canvas']); assert.match(notices.join(), /canvas/);
});
test('a canvas links to the note: it is filled in and keeps its name', async () => {
  const s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'my.canvas': '{"nodes":[{"type":"text","text":"see [[Common anomaly]]"}]}' }); lib.text = () => 'nothing'; await s.p.adding.addPdf(file('Common anomaly - Noel.pdf')); await rest(10); s.which().contentEl.button('Decide later').fire('click'); await rest(10);
  lib.text = () => PAPER; await s.p.adding.find({ file: s.app.file('files/papers/Common anomaly - Noel.pdf'), leaf: s.app.leaves.find((l: any) => l.view.type === 'literature-reader') }); await rest(10);
  assert.ok(s.app.all.has('lit/Common anomaly.md')); assert.match(s.app.text('lit/Common anomaly.md'), new RegExp(DOI)); assert.match(notices.join(), /canvas/);
});
test('a look-up ends while you work in another tab: you stay there', async () => {
  lib.text = () => PAPER; let go!: () => void; gate = new Promise<void>((r) => { go = r; }); const s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'other.md': 'x' }), other = s.app.show('other.md');
  const adding = s.p.adding.addPdf(file('x.pdf')); await rest(20); s.app.active = other.leaf; go(); await adding; await rest(10); assert.equal(s.app.active, other.leaf); assert.ok(s.note('lit/@noel2025common.md')); assert.equal(other.leaf.view.file.path, 'other.md');
});

// ---- without a PDF
const JPG = (() => { const a = new Uint8Array(5000); a.set([0xff, 0xd8, 0xff]); return a.buffer; })();
const BREATH = { title: 'Breath', author_name: ['James Nestor'], first_publish_year: 2020, cover_i: 7, key: '/works/OL1W' };
test('a book without a PDF: your book template, a cover, no heading; the same book again opens it', async () => {
  shelf = [BREATH]; covers = { '/b/id/7.jpg': JPG };
  const s = start({ editions: [{ title: 'Breath', publish_date: '2020', isbn_13: ['9780735213616'] }], '9780735213616': { title: 'Breath', subtitle: 'The New Science', authors: [{ name: 'James Nestor' }], publish_date: '2020', publishers: [{ name: 'Riverhead' }] } });
  const hits: any[] = []; await s.p.library.search('breath nestor', (w: any[]) => { hits.splice(0, 9, ...w); }); const n = await s.p.adding.addWork(hits[0]);
  assert.equal(n.path, 'books/Breath.md'); assert.deepEqual(s.paths(), ['books/Breath.md', 'covers/Breath The New Science.jpg']); assert.ok(s.note(n.path));
  assert.match(s.app.text(n.path), /^---\ntitle: "Breath: The New Science"\naliases:\n {2}- "@nestor2020breath"\n {2}- "Breath: The New Science"\nauthor\(s\):\n {2}- "\[\[James Nestor\]\]"\npublished: 2020\ntype:\n {2}- "\[\[books\]\]"\npublisher: Riverhead\nid: nestor2020breath\nISBN: "9780735213616"\ntags:\n {2}- literature\nrelated:\nlinks:\nrating:\nreading-status:\ncreated: \d{4}-\d\d-\d\d\ncover: covers\/Breath The New Science\.jpg\n---\n\n$/);
  assert.equal(await s.p.adding.addWork(hits[0]), n); assert.equal(s.paths().length, 2);
});
test('the cover is the one of this edition, not the Spanish one the catalogue shows for the work', async () => {
  const other = (n: number): ArrayBuffer => { const a = new Uint8Array(5000 + n); a.set([0xff, 0xd8, 0xff]); return a.buffer; };
  const w = (title: string): any => ({ key: 'k', type: 'book', title, authors: [], year: '2018', work: '/works/OL1W', picture: 'https://covers.openlibrary.org/b/id/7.jpg', csl: { type: 'book', title, ISBN: '9781683249122' } });
  const s = start({ editions: [{ title: 'El orden del tiempo', covers: [7], languages: [{ key: '/languages/spa' }] }, { title: 'The Order of Time', covers: [-1, 9], languages: [{ key: '/languages/eng' }] }] }), size = (p: string): number => s.app.file(p).stat.size;
  covers = { '/b/id/7.jpg': other(7), '/b/id/9.jpg': other(9), '/b/isbn/9781683249122': other(1) }; assert.equal(size(await s.p.library.cover(w('The Order of Time'))), 5001);
  delete covers['/b/isbn/9781683249122']; assert.equal(size(await s.p.library.cover(w('The Order'))), 5009); delete covers['/b/id/9.jpg']; assert.equal(size(await s.p.library.cover(w('The Order of'))), 5007);
});
test('a book you have from before, without ISBN or key: the catalogue\'s one is recognised by title and author', async () => {
  const s = start({ '9780735213616': { title: 'Breath', subtitle: 'The New Science', authors: [{ name: 'James Nestor' }], publish_date: '2020' } }, { 'books/Breath.md': '---\ntitle: "Breath"\nauthor(s): [ [[James Nestor]], [[X Y]] ]\npublished: 2020\n---\n', 'books/Yoga.md': '---\ntitle: "Yoga"\nauthor(s): [ [[B. K. S. Iyengar]], [[X Y]] ]\n---\n', 'Breath.md': '' });
  assert.equal((await s.p.adding.addWork({ key: '', type: 'book', title: 'Breath', authors: ['James Nestor'], year: '2020', id: '9780735213616', csl: null })).path, 'books/Breath.md'); assert.equal(s.paths().length, 3);
  assert.equal((await s.p.adding.addWork({ key: '', type: 'book', title: 'Yoga', authors: ['Mircea Eliade'], year: '1936', csl: null })).path, 'books/Yoga (Eliade).md');
});
test('a paper without a PDF: a literature note; two of the same key do not meet', async () => {
  papers = [{ DOI, title: ['A common anomaly across mouse models'], type: 'journal-article', author: [{ family: 'Noel' }], issued: { 'date-parts': [[2025]] } }, { DOI: '10.1/z', title: ['Something about lamps'] }];
  const s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'books/Other.md': '---\nid: noel2025common\ntitle: "Common ground"\n---\n' }), hits: any[] = []; await s.p.library.search('common anomaly mouse models', (w: any[]) => { hits.splice(0, 9, ...w); });
  assert.equal(hits.length, 1); assert.equal((await s.p.adding.addWork(hits[0])).path, 'lit/@noel2025commonb.md'); assert.doesNotMatch(s.app.text('lit/@noel2025commonb.md'), /PDF|pdf/);
});
// ---- a work and its PDF
const OWN = `---\ntitle: A common anomaly across mouse models\nid: noel2025common\nDOI: ${DOI}\n---\n\nHis words.\n`, AT = 'files/papers/noel2025common/noel2025common.pdf';
const shown = (s: any): any => s.app.leaves.find((l: any) => l.view.type === 'literature-reader')?.view.file.path;
/** A file that lies in the vault with these bytes. */
const lies = (s: any, path: string, bytes: string): void => { const b = new TextEncoder().encode(bytes); s.app.all.get(path).bytes = b.buffer; s.app.file(path).stat.size = b.length; };
const work = { key: '', type: 'article-journal', title: 'A common anomaly across mouse models', authors: [], year: '2025', id: DOI, csl: null };
test('a DOI and its PDF together: one note with the PDF under its key, side by side, and nothing is asked', async () => {
  lib.text = (n) => (n === 1 ? PAPER : 'text'); const s = start({ [DOI]: csl('A common anomaly across mouse models') });
  const n = await s.p.adding.addWork(work, await s.p.adding.ready(file('s41593.pdf'))); await rest(10);
  assert.deepEqual(s.paths(), [AT, 'lit/@noel2025common.md']); assert.match(s.app.text(n.path), /\npdf: "\[\[noel2025common\.pdf\]\]"\n[\s\S]*# \[\[noel2025common\.pdf\|PDF\]\]/);
  assert.ok(s.note(n.path)); assert.equal(shown(s), AT); assert.equal(s.which(), undefined); assert.equal(s.p.pairs.noteOf(s.app.file(AT)), n); assert.deepEqual(notices, []);
});
test('the PDF comes later: only the property is written, the file has the citekey, and it opens beside the note', async () => {
  lib.text = (n) => (n === 1 ? PAPER : 'text'); const s = start({}, { 'lit/@noel2025common.md': OWN }), n = s.app.file('lit/@noel2025common.md'); s.app.show(n.path);
  s.p.adding.fromDisk = (then: any) => then([file('download (3).pdf')]); s.p.adding.pickFor(n); await rest(20);
  assert.deepEqual(s.paths(), [AT, n.path]); assert.equal(s.note(n.path).editor.getValue(), OWN.replace('\n---\n\nHis', '\npdf: "[[noel2025common.pdf]]"\n---\n\nHis'));
  assert.equal(shown(s), AT); assert.equal(s.which(), undefined); assert.equal(sent.length, 0); assert.deepEqual(notices, []);
  s.app.all.get(n.path).text = s.note(n.path).editor.getValue(); // saved
  assert.equal(s.p.pairs.pdfOf(n), s.app.file(AT)); s.p.adding.pickFor(n); await rest(20); assert.deepEqual(s.paths(), [AT, n.path]); assert.match(notices.join(), /already has its PDF/);
});
test('a DOI you have a note for, and its PDF: the note gets it, no second note', async () => {
  lib.text = () => PAPER; const s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'lit/@noel2025common.md': OWN });
  await s.p.adding.addWork(work, await s.p.adding.ready(file('x.pdf'))); await rest(10); assert.deepEqual(s.paths(), [AT, 'lit/@noel2025common.md']); assert.match(s.app.text('lit/@noel2025common.md'), /pdf: "\[\[noel2025common\.pdf\]\]"[\s\S]*His words\./);
});
test('a PDF that does not name the work is added, and you are told; one without text is not judged', async () => {
  lib.text = () => 'Lamps and their history'; const s = start({}, { 'lit/@noel2025common.md': OWN }), n = s.app.file('lit/@noel2025common.md');
  await s.p.adding.attach(n, await s.p.adding.ready(file('lamps.pdf'))); assert.match(notices.join(), /lamps\.pdf was added, but its first pages do not name “A common anomaly/); assert.ok(s.p.pairs.pdfOf(n));
  notices.length = 0; lib.text = () => ''; const b = start({}, { 'lit/@noel2025common.md': OWN }); await b.p.adding.attach(b.app.file('lit/@noel2025common.md'), await b.p.adding.ready(file('scan.pdf'))); assert.deepEqual(notices, []);
});
test('nothing is copied or changed: no PDF, the PDF of another note, a note whose pdf leads nowhere', async () => {
  lib.text = () => PAPER; const other = '---\ntitle: Other\npdf: "[[o.pdf]]"\n---\n', lost = OWN.replace('id:', 'pdf: "[[gone.pdf]]"\nid:');
  const s = start({ [DOI]: csl('A common anomaly across mouse models') }, { 'lit/@a.md': OWN, 'lit/@o.md': other, 'files/papers/o.pdf': '%PDF-1.7 same', 'lit/@lost.md': lost }), all = s.paths(), a = s.app.file('lit/@a.md'); lies(s, 'files/papers/o.pdf', '%PDF-1.7 same');
  assert.equal(await s.p.adding.ready(file('a.pdf', 'text')), null); assert.match(notices.splice(0).join(), /is not a PDF/);
  await s.p.adding.attach(a, await s.p.adding.ready(file('again.pdf', '%PDF-1.7 same'))); assert.match(notices.splice(0).join(), /as the file of @o/);
  await s.p.adding.attach(s.app.file('lit/@lost.md'), await s.p.adding.ready(file('new.pdf'))); assert.match(notices.splice(0).join(), /pdf of @lost is not empty/);
  assert.deepEqual(s.paths(), all); assert.equal(s.app.text('lit/@a.md'), OWN); assert.equal(s.app.text('lit/@o.md'), other); assert.equal(s.app.text('lit/@lost.md'), lost);
});
test('the same file lies in the vault without a note: that one is used, not a copy; two presses attach once', async () => {
  lib.text = () => PAPER; const s = start({}, { 'lit/@noel2025common.md': OWN, 'inbox/x.pdf': '%PDF-1.7 same' }), n = s.app.file('lit/@noel2025common.md'); lies(s, 'inbox/x.pdf', '%PDF-1.7 same'); const r = await s.p.adding.ready(file('x.pdf', '%PDF-1.7 same'));
  await Promise.all([s.p.adding.attach(n, r), s.p.adding.attach(n, r)]); assert.deepEqual(s.paths(), ['inbox/x.pdf', n.path]); assert.equal(s.p.pairs.pdfOf(n), s.app.file('inbox/x.pdf'));
});
test('the papers answer first: they wait a little, or Enter takes a review of the book; what is on screen never moves', async () => {
  shelf = [BREATH]; papers = [{ DOI, title: ['Breath by Nestor, a review'], type: 'journal-article' }]; const s = start(), old = obsidian.requestUrl, slow = (ms: number): void => { obsidian.requestUrl = async (o: any) => { if (o.url.includes('openlibrary.org/search')) await rest(ms); return old(o); }; };
  const run = async (): Promise<string[][]> => { const got: string[][] = []; await s.p.library.search('breath nestor', (w: any[]) => got.push(w.map((x) => x.title))); return JSON.parse(JSON.stringify(got)); };
  slow(30); assert.deepEqual(await run(), [['Breath'], ['Breath', 'Breath by Nestor, a review']]);
  slow(400); s.p.library.wait = 10; assert.deepEqual(await run(), [['Breath by Nestor, a review'], ['Breath by Nestor, a review', 'Breath']]);
});
test('one catalogue is down: the other one still answers; both down: you are told', async () => {
  shelf = [BREATH]; const s = start(), old = obsidian.requestUrl, got: any[] = []; obsidian.requestUrl = async (o: any) => { if (o.url.includes('crossref')) throw new Error('net'); return old(o); };
  await s.p.library.search('breath', (w: any[]) => got.push(...w)); assert.equal(got[0].title, 'Breath'); offline = true; await assert.rejects(s.p.library.search('breath', () => {}));
});
test('a cover you have is used and stays; one that does not come costs nothing; a page of words is no cover while there is a better one', async () => {
  const s = start({}, { 'covers/Breath.png': 'his' }), w = { key: 'k', type: 'book', title: 'Breath: The New Science', authors: [], year: '', csl: { type: 'book', title: 'Breath: The New Science' }, picture: 'https://covers.openlibrary.org/b/id/7.jpg' };
  covers = { '/b/id/7.jpg': JPG }; assert.equal(await s.p.library.cover(w), 'covers/Breath.png'); assert.deepEqual(sent, []); assert.equal(s.app.text('covers/Breath.png'), 'his');
  const page = (cover: boolean) => async () => ({ data: new TextEncoder().encode('page').buffer, cover }), x = { ...w, title: 'Another' };
  assert.equal(await s.p.library.cover(x, page(false)), 'covers/Another.jpg'); covers = {}; assert.equal(await s.p.library.cover({ ...x, title: 'Third' }, page(false)), 'covers/Third.webp'); assert.equal(await s.p.library.cover({ ...x, title: 'Fourth' }, page(true)), 'covers/Fourth.webp'); assert.equal(await s.p.library.cover({ ...x, title: 'Fifth' }), null);
});
test('editing writes what was changed and nothing else; a stub gets what it lacks and keeps its key', async () => {
  const s = start({}, { 'lit/@a.md': '---\nid: a\ntitle: "Old"\npublisher: "P"\nrating: "5"\n---\nHis words.\n', 'lit/@stub.md': '---\nid: stub\ntype: article-journal\ntitle:\nreading-status: to-read\n---\n' });
  s.p.adding.edit(s.app.file('lit/@a.md')); await s.forms[0].save({ ...s.forms[0].csl, title: 'New' }); assert.equal(s.app.text('lit/@a.md'), '---\nid: "a"\ntitle: "New"\npublisher: "P"\nrating: "5"\n---\nHis words.\n');
  s.p.adding.edit(s.app.file('lit/@stub.md')); await s.forms[1].save({ type: 'thesis', title: 'Found', author: [{ family: 'Doe' }] }); assert.match(s.app.text('lit/@stub.md'), /id: "stub"\ntype: "thesis"\ntitle: "Found"\nreading-status: "to-read"/);
});
test('the bibliography: every note with a title and a key, a book of before with the key it would get, written once, not touched when nothing changed or nothing is read yet', async () => {
  const s = start({}, { 'lit/@b.md': '---\nid: b\ntitle: "B"\ntype: article-journal\nvolume: 28\n---\n', 'books/A.md': '---\nid: a\ntitle: "A"\n---\n', 'books/Breath.md': '---\ntitle: "Breath"\ntype: "[[books]]"\nauthor(s): "[[James Nestor]]"\npublished: 2020\n---\n', 'lit/stray.md': '---\ntitle: "No key"\n---\n', 'other/c.md': '---\nid: c\ntitle: "C"\n---\n' }), disk: Record<string, string> = {}, writes: string[] = [];
  Object.assign(s.app.vault.adapter, { exists: async (p: string) => p in disk || p === 'files', read: async (p: string) => disk[p], write: async (p: string, t: string) => { disk[p] = t; writes.push(p); } }); s.p.prefs = () => ({ ...PLACES, bibliography: 'files/b.json' });
  await s.p.bibliography.update(); await s.p.bibliography.update(); assert.deepEqual(writes, ['files/b.json']); assert.deepEqual(JSON.parse(disk['files/b.json']).map((e: any) => [e.id, e.type, e.obsidianPath]), [['a', 'document', 'books/A.md'], ['b', 'article-journal', 'lit/@b.md'], ['nestor2020breath', 'book', 'books/Breath.md']]);
  s.app.vault.getMarkdownFiles = () => []; await s.p.bibliography.update(); assert.equal(writes.length, 1);
});

/** Find it, for a key that is cited: what the window was given, and whether it is closed. */
function seek(s: any): any { const w: any = {}; s.p.adding.seek = (heading: string, o: any) => { Object.assign(w, o, { heading, shut: false }); return () => { w.shut = true; }; }; return w; }
test('a cited key with an empty note: the work you find is filled in, and the key stays', async () => {
  const s = start({ [DOI]: csl('A common anomaly') }, { 'lit/@noel2025x.md': '---\ntitle:\n---\nMine\n' }), w = seek(s); s.p.adding.cited('noel2025x', s.app.file('lit/@noel2025x.md'));
  s.p.library.search = async (_q: string, show: any) => show([{ title: 'B', year: '2024', authors: [] }, { title: 'A', year: '2025', authors: ['J. Noel'] }]); let order: string[] = []; await w.search('x', (l: any) => { order = l.map((x: any) => x.title); }); assert.deepEqual(order, ['A', 'B']);
  assert.equal(w.words, 'noel 2025'); assert.equal(w.now, true); w.onWork({ id: DOI, title: 'A common anomaly', authors: [], year: '2025', csl: null, key: 'noel2025common' }); await rest(10);
  const t = s.app.text('lit/@noel2025x.md'); assert.match(t, /id: "noel2025x"/); assert.match(t, /A common anomaly/); assert.match(t, /Mine/); assert.equal(w.shut, true); assert.deepEqual(s.paths(), ['lit/@noel2025x.md']);
});
test('a cited key without a note: one is made under that key; a work you have already is not made twice', async () => {
  const s = start({ [DOI]: csl('A common anomaly') }), w = seek(s), work = { id: DOI, title: 'A common anomaly', authors: [], year: '2025', csl: null, key: 'noel2025common' }; s.p.adding.cited('noel2025x', null); w.onWork(work); await rest(10);
  assert.deepEqual(s.paths(), ['lit/@noel2025x.md']); assert.match(s.app.text('lit/@noel2025x.md'), /noel2025x/); s.p.adding.cited('other', null); w.onWork(work); await rest(10); assert.deepEqual(s.paths(), ['lit/@noel2025x.md']); assert.match(notices.join(), /@noel2025x is the note of this work already/);
});
test('a cited key, filled in by hand', async () => {
  const s = start({}, { 'lit/@stub.md': '---\ntitle:\n---\n' }), w = seek(s); s.p.adding.cited('stub', s.app.file('lit/@stub.md')); w.onHand(); assert.equal(w.shut, true); assert.equal(s.forms[0].heading, 'Edit the reference');
  s.p.adding.cited('gone1999', null); w.onHand(); assert.equal(s.forms[1].heading, 'New reference'); await s.forms[1].save({ type: 'article-journal', title: 'By hand', author: [{ family: 'A', given: 'B' }] }); assert.ok(s.paths().includes('lit/@gone1999.md'));
});
