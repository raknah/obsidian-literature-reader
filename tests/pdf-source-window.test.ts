// Literature Reader: the window Source, a note of its own from a passage quoted in a book (reading workflow, section 7).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, doc } from './adapter.ts';

const { SourceWindow } = adapter<any>('src/literature-reader/source.ts');
const tick = () => new Promise((r) => setTimeout(r, 0));
/** Out of the window's own realm, so that two records can be compared. */
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));
const later = () => { let yes!: (v: string | null) => void, no!: (e: Error) => void; const p = new Promise<string | null>((a, b) => { yes = a; no = b; }); return { p, yes, no }; };
const TITLES: Record<string, string> = { KubMaTa: 'Kubjikāmatatantra', SvaTa: 'Svacchandatantra' };
const KUB = 'KubMaTa 1.71–80';

function start(o: any = {}) {
  doc.activeElement = null;
  const saved: any[] = [], asked: string[] = [];
  const w = new SourceWindow({}, {
    reference: KUB, translation: 'Somadeva Vasudeva',
    spell: async (s: string) => { asked.push(s); return TITLES[s] ?? null; },
    book: () => null,
    note: (title: string, r: any) => ({ file: `${title.toLowerCase()}-${r.chapter}-${r.from}${r.to ? `-${r.to}` : ''}`, there: false }),
    save: async (v: any) => { saved.push(plain(v)); },
    ...o,
  });
  let heading = ''; w.setTitle = (t: string) => { heading = t; }; w.open();
  const all = w.contentEl.all(), f = (label: string) => all.find((e: any) => e.attrs['aria-label'] === label);
  const says = () => w.contentEl.all().map((e: any) => e.text).filter(Boolean).join(' | ');
  const hint = (label: string) => f(label).parent.querySelector('.pdfr-src-hint').text;
  const main = w.contentEl.querySelector('button.mod-cta'), wrong = w.contentEl.querySelector('.pdfr-wrong'), there = w.contentEl.querySelector('.pdfr-there');
  const enter = async (label = 'Reference', e: any = {}) => { f(label).fire('keydown', { key: 'Enter', ...e }); await tick(); };
  const values = () => ['Reference', 'Text', 'Chapter', 'Verses', 'Translation'].map((n) => f(n).value);
  return { w, f, says, hint, main, wrong, there, enter, values, saved, asked, heading: () => heading };
}

test('the fields are filled from the margin, in order, and the line Note shows the file', async () => {
  const s = start(); await tick();
  assert.equal(s.heading(), 'Source');
  assert.deepEqual(plain(s.w.contentEl.all().map((e: any) => e.attrs['aria-label']).filter(Boolean)), ['Reference', 'Text', 'Chapter', 'Verses', 'Translation', 'Note']);
  assert.deepEqual(s.values(), [KUB, 'Kubjikāmatatantra', '1', '71–80', 'Somadeva Vasudeva']);
  assert.equal(s.f('Note').text, 'kubjikāmatatantra-1-71-80'); assert.equal(s.f('Note').tag, 'span');
  assert.equal(s.hint('Reference'), 'read from the page'); assert.equal(s.hint('Text'), 'no note yet: will be made'); assert.equal(s.hint('Translation'), 'the author’s? check');
  assert.equal(s.main.text, 'Make the note'); assert.equal(s.there.text, ''); assert.deepEqual(plain(s.w.contentEl.querySelectorAll('button').map((b: any) => b.text)), ['Cancel', 'Make the note']);
  assert.deepEqual(s.saved, []);
});
test('the hints go when you touche what they speak of; a note for the text there needs none', async () => {
  const s = start({ book: () => 'Kubjikāmatatantra' }); await tick();
  assert.equal(s.hint('Text'), '');
  s.f('Reference').type('KubMaTa 1.71'); s.f('Reference').type(KUB); assert.equal(s.hint('Reference'), '');
  s.f('Translation').type('Another'); assert.equal(s.hint('Translation'), ''); s.f('Translation').type('Somadeva Vasudeva'); assert.notEqual(s.hint('Translation'), '');
  const e = start({ reference: '', translation: '' }); assert.equal(e.hint('Reference'), ''); assert.equal(e.hint('Translation'), ''); assert.equal(e.hint('Text'), '');
  assert.deepEqual(e.values(), ['', '', '', '', '']); assert.equal(e.f('Note').text, ''); assert.deepEqual(e.asked, []);
});
test('a title that is being looked for, or is not in the book, says so', async () => {
  const a = later(), s = start({ spell: () => a.p });
  assert.equal(s.hint('Text'), 'looking in this book…'); assert.equal(s.f('Text').value, '');
  a.yes(null); await tick(); assert.equal(s.hint('Text'), 'not in this book: type it once'); assert.equal(s.f('Text').value, '');
  s.f('Text').type('Tantrasadbhāva'); assert.equal(s.hint('Text'), 'no note yet: will be made'); assert.equal(s.f('Note').text, 'tantrasadbhāva-1-71-80');
  const b = start({ spell: async () => { throw new Error('pdf'); } }); await tick(); assert.equal(b.hint('Text'), 'not in this book: type it once');
});
test('the fields follow the reference, except one you have edited; emptied, it follows again', async () => {
  const s = start(); await tick();
  s.f('Reference').type('SvaTa 7.295c–299b'); await tick(); assert.deepEqual(s.values().slice(1, 4), ['Svacchandatantra', '7', '295c–299b']);
  s.f('Verses').type('1–2'); s.f('Text').type('Mine'); s.f('Reference').type(KUB); await tick(); assert.deepEqual(s.values().slice(1, 4), ['Mine', '1', '1–2']);
  s.f('Verses').type(''); s.f('Text').type(''); s.f('Reference').type('SvaTa 3.4'); await tick(); assert.deepEqual(s.values().slice(1, 4), ['Svacchandatantra', '3', '4']);
  s.f('Chapter').type('9'); s.f('Reference').type('nothing'); assert.deepEqual(s.values().slice(1, 4), ['', '9', '']); assert.equal(s.hint('Text'), '');
});
test('the book is asked once for an abbreviation, however the verses change', async () => {
  const s = start(); await tick(); s.f('Reference').type('KubMaTa 1.72'); s.f('Reference').type('KubMaTa 1.73'); await tick();
  assert.deepEqual(s.asked, ['KubMaTa']); assert.equal(s.f('Text').value, 'Kubjikāmatatantra');
});
test('an answer for an abbreviation that has gone, or after the window closed, is ignored', async () => {
  const answers: Record<string, ReturnType<typeof later>> = {}, s = start({ spell: (x: string) => (answers[x] = later()).p });
  s.f('Reference').type('SvaTa 7.1'); answers.SvaTa.yes('Svacchandatantra'); answers.KubMaTa.yes('Kubjikāmatatantra'); await tick(); assert.equal(s.f('Text').value, 'Svacchandatantra');
  s.f('Reference').type('TaĀl 1.1'); s.f('Reference').type('nothing'); answers['TaĀl'].yes('Tantrāloka'); await tick(); assert.equal(s.f('Text').value, '');
  const a = later(), c = start({ spell: () => a.p }), text = c.f('Text'); c.w.close(); a.yes('Kubjikāmatatantra'); await tick(); assert.equal(text.value, '');
});
test('a note there already is said, and the button opens it', async () => {
  const s = start({ note: (_t: string, r: any) => ({ file: 'kubjikāmatatantra-I-71-80', there: r.from === '71' }) }); await tick();
  assert.equal(s.there.text, 'There is a note already: kubjikāmatatantra-I-71-80. It opens.'); assert.equal(s.main.text, 'Open');
  s.f('Verses').type('72'); assert.equal(s.there.text, ''); assert.equal(s.main.text, 'Make the note');
});
test('Enter, or the button, saves what stands in the fields and closes', async () => {
  const s = start(); await tick(); await s.enter('Translation');
  assert.deepEqual(s.saved, [{ title: 'Kubjikāmatatantra', ref: { short: 'KubMaTa', chapter: 1, from: '71', to: '80' }, translation: 'Somadeva Vasudeva' }]); assert.equal(s.w.shut, true);
  const b = start(); await tick(); b.f('Text').type('  Another   Title '); b.f('Verses').type('295c-299b'); b.f('Translation').type(' '); b.main.fire('click'); await tick();
  assert.deepEqual(b.saved, [{ title: 'Another Title', ref: { short: 'KubMaTa', chapter: 1, from: '295c', to: '299b' }, translation: '' }]); assert.equal(b.w.shut, true);
});
test('a reference that cannot be read: chapter and verses by hand, and the title stands for the short one', async () => {
  const s = start({ reference: 'ibid.' }); assert.deepEqual(s.asked, []);
  s.f('Text').type('Mālinī'); s.f('Chapter').type('3'); s.f('Verses').type('7'); assert.equal(s.f('Note').text, 'mālinī-3-7'); await s.enter('Verses');
  assert.deepEqual(s.saved, [{ title: 'Mālinī', ref: { short: 'Mālinī', chapter: 3, from: '7' }, translation: 'Somadeva Vasudeva' }]);
});
test('a missing value is named, its field has the cursor, and nothing is saved; where it is may be given in any form', async () => {
  const s = start({ reference: '' }), no = async (label: string, why: string) => { await s.enter(); assert.equal(s.wrong.text, why); assert.equal(doc.activeElement, s.f(label)); assert.equal(s.w.shut, false); };
  await no('Text', 'The text needs a title.'); s.f('Text').type('Mālinī'); assert.equal(s.wrong.text, ''); assert.equal(s.f('Note').text, '');
  await no('Chapter', 'Where in the text? A chapter, or verses, or both.'); assert.deepEqual(s.saved, []);
  const ref = async (chapter: string, verses: string): Promise<any> => { const x = start({ reference: '' }); x.f('Text').type('T'); x.f('Chapter').type(chapter); x.f('Verses').type(verses); await x.enter(); return x.saved[0].ref; };
  assert.deepEqual(await ref('III', '7'), { short: 'T', chapter: 3, from: '7' }); assert.deepEqual(await ref('', '514a–515c'), { short: 'T', chapter: '', from: '514a', to: '515c' }); assert.deepEqual(await ref('23', ''), { short: 'T', chapter: 23, from: '' });
  assert.deepEqual(await ref('1.5', '14'), { short: 'T', chapter: '1.5', from: '14' }); assert.deepEqual(await ref('Prologue', 'the second hymn'), { short: 'T', chapter: 'Prologue', from: 'the second hymn' });
});
test('composing, a key that is not Enter, and a second press while it saves do nothing', async () => {
  const a = later(); let n = 0; const s = start({ save: () => { n++; return a.p; } }); await tick();
  await s.enter('Text', { isComposing: true }); s.f('Text').fire('keydown', { key: 'a' }); assert.equal(n, 0);
  await s.enter(); await s.enter(); s.main.fire('click'); assert.equal(n, 1); assert.equal(s.w.shut, false); a.yes(null); await tick(); assert.equal(s.w.shut, true);
});
test('an error from save is shown, the window stays with what you typed, and you can try again', async () => {
  let fail = true; const s = start({ save: async () => { if (fail) throw new Error('The disk is full.'); } }); await tick(); s.f('Text').type('Mine'); await s.enter();
  assert.equal(s.wrong.text, 'The disk is full.'); assert.equal(s.w.shut, false); assert.equal(s.f('Text').value, 'Mine'); fail = false; await s.enter(); assert.equal(s.w.shut, true);
});
test('the cursor: in an empty reference; else in Text once the book has no title; else where it was', async () => {
  const e = start({ reference: '' }); assert.equal(doc.activeElement, e.f('Reference'));
  const found = start(); assert.equal(doc.activeElement, found.f('Reference')); await tick(); assert.equal(doc.activeElement, found.f('Reference'));
  const a = later(), none = start({ spell: () => a.p }); assert.equal(doc.activeElement, none.f('Reference')); a.yes(null); await tick(); assert.equal(doc.activeElement, none.f('Text'));
  const b = later(), moved = start({ spell: () => b.p }); moved.f('Translation').focus(); b.yes(null); await tick(); assert.equal(doc.activeElement, moved.f('Translation'));
  const c = later(), typing = start({ spell: () => c.p }); typing.f('Reference').type('KubMaTa 1.72'); c.yes(null); await tick(); assert.equal(doc.activeElement, typing.f('Reference'));
});
