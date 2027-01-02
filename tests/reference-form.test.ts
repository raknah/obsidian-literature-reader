// Literature Reader: the form for a reference, and the window of the ribbon button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, obsidian } from './adapter.ts';

const { ReferenceForm } = adapter<any>('src/literature-reader/form.ts'), { AddWindow } = adapter<any>('src/literature-reader/window.ts');
const rest = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
function form(csl: any) {
  const saved = [] as any, f = new ReferenceForm({}, 'Edit', csl, async (c: any) => { if (saved.fail) throw new Error('disk'); saved.push(c); }) as any; let open = true; f.close = () => { open = false; }; f.open();
  const field = (k: string): any => f.contentEl.all().find((e: any) => e.dataset.field === k), put = (k: string, v: string): void => { field(k).value = v; field(k).fire('input'); };
  return { f, saved, field, put, open: () => open, save: async () => { f.contentEl.button('Save').fire('click'); await rest(2); }, says: () => f.contentEl.querySelector('.pdfr-wrong').text, kind: (k: string) => { const s = f.contentEl.querySelector('select'); s.value = k; s.fire('change'); } };
}
const YOGA = { id: 'e', type: 'book', title: 'Yoga', author: [{ given: 'Mircea', family: 'Eliade' }], issued: { 'date-parts': [[2009, 5]] }, ISBN: '9780691142036' };

test('nothing changed: the same record comes back, month and all', async () => { const s = form(YOGA); await s.save(); assert.deepEqual(JSON.parse(JSON.stringify(s.saved[0])), YOGA); assert.equal(s.open(), false); });
test('what you change, also over a change of kind; a DOI may be pasted as a link', async () => {
  const s = form(YOGA); s.put('author', 'Eliade, Mircea\nWillard Trask'); s.put('year', '2010'); s.kind('article-journal'); assert.equal(s.field('ISBN'), undefined); assert.equal(s.field('year').value, '2010'); s.put('volume', '12'); s.put('issue', 'S1'); s.put('DOI', 'https://doi.org/10.1/x'); await s.save();
  assert.deepEqual(JSON.parse(JSON.stringify(s.saved[0])), { ...YOGA, type: 'article-journal', author: [{ given: 'Mircea', family: 'Eliade' }, { given: 'Willard', family: 'Trask' }], issued: { 'date-parts': [[2010]] }, volume: 12, issue: 'S1', DOI: '10.1/x' });
});
test('no title, a year that is none, a wrong ISBN: it says which, and nothing is saved', async () => {
  const s = form({ type: 'book', title: '', author: [] }); await s.save(); assert.match(s.says(), /needs a title/); s.put('title', 'T'); s.put('year', 'soon'); await s.save(); assert.match(s.says(), /year is a number/); s.put('year', ''); s.put('ISBN', '9780691142037'); await s.save(); assert.match(s.says(), /digit wrong/); assert.equal(s.saved.length, 0);
  s.put('ISBN', '978-0-691-14203-6'); s.saved.fail = true; await s.save(); assert.match(s.says(), /could not be saved: disk/); assert.equal(s.open(), true); s.saved.fail = false; await s.save(); assert.equal(s.saved[0].ISBN, '9780691142036'); assert.equal(s.open(), false);
});
test('the window: Enter chooses a PDF; words search, results come below each other and the place in the list stays', async () => {
  void obsidian; const did: string[] = []; let tell!: (w: any[]) => void, end!: () => void; const w = (title: string): any => ({ title, authors: [], year: '' });
  const a = new AddWindow({}, { notes: () => [], search: (_q: string, show: any) => { tell = show; return new Promise<void>((r) => { end = r; }); }, onPdf: () => did.push('pdf'), onDrop: (f: any) => did.push(f.name), onWork: async (x: any) => { did.push(x.title); await rest(3); }, onNote() {}, onHand: () => did.push('hand') }) as any; let closed = 0; a.close = () => { closed++; }; a.open();
  const f = a.contentEl.querySelector('input'), rows = (): string[] => a.contentEl.querySelectorAll('.pdfr-found button b').map((e: any) => e.text);
  assert.deepEqual(rows(), ['Choose a PDF, EPUB or recording']); f.type('yoga'); assert.deepEqual(rows(), []); f.fire('keydown', { key: 'Enter' }); tell([w('A'), w('B')]); f.fire('keydown', { key: 'ArrowDown' }); tell([w('A'), w('B'), w('C')]); end(); await rest(2); assert.deepEqual(rows(), ['A', 'B', 'C']);
  f.fire('keydown', { key: 'Enter' }); assert.deepEqual(did, ['B']); assert.match(a.contentEl.all().map((e: any) => e.text).join(), /Finding the reference/); assert.equal(closed, 0); await rest(6); assert.equal(closed, 1);
  const b = new AddWindow({}, { notes: () => [], search: async () => {}, onPdf: () => did.push('pdf'), onDrop() {}, onWork() {}, onNote() {} }) as any; b.open(); b.contentEl.querySelector('input').fire('keydown', { key: 'Enter' }); assert.deepEqual(did, ['B', 'pdf']);
});
test('the window with a PDF: it goes with the work, the note or the reference you choose, even while it is still read; Remove and a bad file leave it out', async () => {
  const did: any[] = [], files: ((f: any) => void)[] = []; let give!: (r: any) => void;
  const open = (): any => { const a = new AddWindow({}, { notes: (q: string) => (q === 'mine' ? [{ path: 'lit/@a.md', name: '@a' }] : []), search: async (_q: string, show: any) => show([{ title: 'A', authors: [], year: '' }]), onPdf: () => did.push('pdf'), onDrop: () => did.push('drop'), onWork: async (w: any, p: any) => { did.push([w.title, p?.name]); }, onNote: (n: string, p: any) => did.push([n, p?.name]), onHand: (p: any) => did.push(['hand', p?.name]), fromDisk: (then: any) => files.push(then), ready: () => new Promise((r) => { give = r; }) }) as any; a.open(); return a; };
  const says = (a: any): string => a.contentEl.querySelector('.pdfr-with').textContent, type = (a: any, t: string): any => { const f = a.contentEl.querySelector('input'); f.type(t); return f; };
  let a = open(); assert.equal(says(a), ''); let f = type(a, '10.1/x'); assert.equal(says(a), 'Add its file too'); f.type(''); assert.equal(says(a), ''); f.type('10.1/x');
  a.contentEl.button('Add its file too').fire('click'); files.pop()!({ name: 'p.pdf' }); assert.match(says(a), /^p\.pdf goes with the one you choose/);
  f.fire('keydown', { key: 'Enter' }); await rest(2); f.fire('keydown', { key: 'Enter' }); await rest(2); assert.deepEqual(did, []); give({ name: 'p.pdf' }); await rest(2); assert.deepEqual(did.splice(0), [['A', 'p.pdf']]);
  a = open(); f = type(a, 'mine'); a.modalEl.fire('drop', { dataTransfer: { files: [{ name: 'q.pdf' }] } }); give({ name: 'q.pdf' }); await rest(2); a.contentEl.querySelector('.pdfr-found button').fire('click'); await rest(2); assert.deepEqual(did.splice(0), [['lit/@a.md', 'q.pdf']]);
  a = open(); f = type(a, 'mine'); a.modalEl.fire('drop', { dataTransfer: { files: [{ name: 'q.pdf' }] } }); give({ name: 'q.pdf' }); await rest(2); a.contentEl.button('Remove').fire('click'); assert.equal(says(a), 'Add its file too'); a.contentEl.button('Fill in by hand').fire('click'); assert.deepEqual(did.splice(0), [['hand', undefined]]);
  a = open(); f = type(a, 'mine'); a.modalEl.fire('drop', { dataTransfer: { files: [{ name: 'q.txt' }] } }); give(null); await rest(2); assert.equal(says(a), 'Add its file too');
  a = open(); a.modalEl.fire('drop', { dataTransfer: { files: [{ name: 'q.pdf' }] } }); assert.deepEqual(did, ['drop']);
});
test('the window knows the address of a video and asks no catalogue', async () => {
  const did: any[] = [], a = new AddWindow({}, { notes: () => [], search: async () => { did.push('search'); }, onVideo: (v: any) => did.push(v.id), onPdf() {}, onDrop: (f: any[]) => did.push(f.length), onWork() {}, onNote() {} }) as any; let closed = 0; a.close = () => { closed++; }; a.open();
  a.contentEl.querySelector('input').type('https://youtu.be/aB3_d-FgH1k?si=x'); await rest(500); assert.deepEqual([did, closed], [['aB3_d-FgH1k'], 1]);
  const b = new AddWindow({}, { notes: () => [], search: async () => {}, onDrop: (f: any[]) => did.push(f.length), onPdf() {}, onWork() {}, onNote() {} }) as any; b.open(); b.modalEl.fire('drop', { dataTransfer: { files: [{ name: '1.mp3' }, { name: '2.mp3' }] } }); assert.equal(did.at(-1), 2);
});
