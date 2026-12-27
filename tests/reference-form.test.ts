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
  assert.deepEqual(rows(), ['Choose a PDF']); f.type('yoga'); assert.deepEqual(rows(), []); f.fire('keydown', { key: 'Enter' }); tell([w('A'), w('B')]); f.fire('keydown', { key: 'ArrowDown' }); tell([w('A'), w('B'), w('C')]); end(); await rest(2); assert.deepEqual(rows(), ['A', 'B', 'C']);
  f.fire('keydown', { key: 'Enter' }); assert.deepEqual(did, ['B']); assert.match(a.contentEl.all().map((e: any) => e.text).join(), /Finding the reference/); assert.equal(closed, 0); await rest(6); assert.equal(closed, 1);
  const b = new AddWindow({}, { notes: () => [], search: async () => {}, onPdf: () => did.push('pdf'), onDrop() {}, onWork() {}, onNote() {} }) as any; b.open(); b.contentEl.querySelector('input').fire('keydown', { key: 'Enter' }); assert.deepEqual(did, ['B', 'pdf']);
});
