// Literature Reader: Export article: what is gathered from the vault, the window, looking for a cited work, and suggestions while you write.
// Everything behind the window is a stand-in; Pandoc itself is in tests/pandoc.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, type El } from './adapter.ts';
import { vault } from './pdf-vault.ts';

const { ExportWindow, gather, said } = adapter<any>('src/literature-reader/export.ts'), { CiteSuggest } = adapter<any>('src/literature-reader/cite.ts');
const rest = (ms = 3): Promise<void> => new Promise((r) => setTimeout(r, ms)), own = (x: unknown): any => JSON.parse(JSON.stringify(x));

const HERE = [{ id: 'apa', title: 'American Psychological Association 7th edition' }, { id: '', title: 'Chicago Manual of Style (author-date)' }, { id: 'imp', title: 'Imperial College London - Harvard' }];
const NET = [{ id: 'nature', title: 'Nature' }, { id: 'apa', title: 'American Psychological Association 7th edition' }, { id: 'cell', title: 'Cell' }];
const art = (o: any = {}): any => ({ article: { text: 'One [@a].', title: null, keys: ['a', 'b'], left: [], ...o }, refs: [], problems: o.problems ?? [], sample: o.sample ?? 'One [@a].', noteOf: () => null });
async function open(o: any = {}) {
  const did: any[] = [], set: any = {
    pandoc: async () => (o.none?.() ? null : {}), styles: async () => HERE, list: async () => { if (o.offline) throw new Error('off'); return NET; }, says: async (keys: string[]) => new Map(keys.map((k) => [k, `(${k}?)`])),
    take: async (s: any) => { did.push(['take', s.id]); if (o.fails) throw new Error(`${s.title} could not be downloaded: Answer 404`); }, sheet: async (_t: string, _r: any, id: string) => { did.push(['sheet', id]); if (o.bad === id) throw new Error('broken style'); return `<p>${id || 'chicago'}</p>`; },
    write: async (...a: any[]) => { did.push(['write', a[2], a[4], a[5]]); if (o.stuck) throw new Error('disk full'); },
  };
  let now = o.article ?? art(), tell = (): void => {};
  let scope: any = null; const app = { keymap: { pushScope: (x: any) => { scope = x; }, popScope: () => { scope = null; } } };
  const w = new ExportWindow(app, { name: 'Priors', set, breaks: false, saved: o.saved ?? {}, read: async () => now, keep: (k: any) => did.push(['keep', own(k)]), fix: (p: any) => did.push(['fix', p.key]), watch: (f: () => void) => { tell = f; return () => did.push(['unwatch']); }, ask: async (name: string, kind: string, folder: any) => { did.push(['ask', name, kind, folder ?? null]); return o.cancel ? null : `/Docs/x.${kind}`; }, done: (path: string, left: string[]) => did.push(['done', path, left]) }) as any;
  w.open(); await rest();
  const el = w.contentEl as El, text = (): string => el.textContent, sheet = (): El => el.querySelector('.pdfr-sample')!, field = (): El => el.querySelector('input')!, rows = (): string[] => el.querySelectorAll('.pdfr-styles button').map((b) => b.textContent);
  const press = async (b: string | RegExp): Promise<void> => { el.button(b).fire('click'); await rest(); }, key = async (k: string): Promise<void> => { if (k === 'Escape') { assert.ok(scope, 'Esc would close the window'); scope.keys.find((x: any) => x.key === 'Escape').fn(); } else field().fire('keydown', { key: k }); await rest(); };
  const style = async (): Promise<void> => { el.querySelector('.pdfr-style')!.fire('click'); await rest(); };
  return { w, el, did, text, sheet, field, rows, press, key, style, become: async (a: any) => { now = a; tell(); await rest(); }, shut: () => w.shut };
}

test('the window: the sheet in your last style, how many are cited, and Export where you say', async () => {
  const s = await open({ saved: { style: 'imp', file: 'pdf', folder: '/Docs' } }); assert.equal(s.sheet().textContent, '<p>imp</p>'); assert.match(s.text(), /Imperial College London - Harvard/); assert.match(s.text(), /2 cited, all complete/);
  await s.press('Export'); assert.deepEqual(s.did.slice(1), [['ask', 'Priors', 'pdf', '/Docs'], ['write', 'imp', 'pdf', '/Docs/x.pdf'], ['keep', { style: 'imp', file: 'pdf', folder: '/Docs' }], ['unwatch'], ['done', '/Docs/x.pdf', []]]); assert.equal(s.shut(), true);
});
test('the first time: APA if it is here, and Word; a style that has gone is not kept', async () => { let s = await open(); assert.equal(s.sheet().textContent, '<p>apa</p>'); await s.press('Export'); assert.deepEqual(s.did.find((d) => d[0] === 'write').slice(1, 3), ['apa', 'docx']); s = await open({ saved: { style: 'gone' } }); assert.equal(s.sheet().textContent, '<p>apa</p>'); });
test('Word or PDF', async () => { const s = await open(); await s.press('PDF'); assert.equal(s.el.button('PDF').attrs['aria-checked'], 'true'); assert.equal(s.el.button('Word').attrs['aria-checked'], 'false'); await s.press('Export'); assert.equal(s.did.find((d) => d[0] === 'write')[2], 'pdf'); });
test('you close the Mac\'s window: nothing is made, and this one stays', async () => { const s = await open({ cancel: true }); await s.press('Export'); assert.equal(s.did.some((d) => d[0] === 'write'), false); assert.equal(s.shut(), false); assert.equal(s.el.button('Export').disabled, false); });
test('it cannot be made: the window stays and says why', async () => { const s = await open({ stuck: true }); await s.press('Export'); assert.match(s.text(), /could not be exported: disk full/); assert.equal(s.shut(), false); assert.equal(s.el.button('Export').disabled, false); assert.equal(s.did.some((d) => d[0] === 'done'), false); });
test('pressed twice, made once', async () => { const s = await open(); s.el.button('Export').fire('click'); s.el.button('Export').fire('click'); await rest(); assert.equal(s.did.filter((d) => d[0] === 'ask').length, 1); });

test('choosing a style: those here first, arrows show each, Enter takes it, Esc goes back', async () => {
  const s = await open(); await s.style(); assert.deepEqual(s.rows(), [HERE[0].title, HERE[1].title, HERE[2].title, 'NatureDownloads', 'CellDownloads']); assert.ok(s.el.querySelectorAll('.pdfr-styles button')[0].hasClass('is-at'));
  await s.key('ArrowDown'); await rest(200); assert.equal(s.sheet().textContent, '<p>chicago</p>'); await s.key('Escape'); await rest(200); assert.equal(s.sheet().textContent, '<p>apa</p>'); assert.match(s.text(), /American Psych/);
  await s.style(); s.field().type('imper'); await rest(); assert.deepEqual(s.rows(), [HERE[2].title]); await s.key('Enter'); await rest(200); assert.equal(s.sheet().textContent, '<p>imp</p>'); assert.match(s.text(), /Imperial/); assert.equal(s.did.some((d) => d[0] === 'take'), false);
});
test('one that is not here is fetched when you take it, not before', async () => {
  const s = await open(); await s.style(); s.field().type('nat'); await rest(200); assert.deepEqual(s.did.filter((d) => d[0] !== 'sheet'), []); assert.ok(s.sheet().hasClass('is-waiting')); await s.key('Enter'); await rest(200); assert.deepEqual(s.did.filter((d) => d[0] === 'take'), [['take', 'nature']]); assert.equal(s.sheet().textContent, '<p>nature</p>'); assert.match(s.text(), /Style.*Nature/);
});
test('it does not come: you are told, and the style before stays', async () => { const s = await open({ fails: true }); await s.style(); s.field().type('cell'); await rest(); await s.key('Enter'); assert.match(s.text(), /Cell could not be downloaded/); await s.key('Escape'); await s.press('Export'); assert.equal(s.did.find((d) => d[0] === 'write')[1], 'apa'); });
test('no such style, and no network', async () => { let s = await open(); await s.style(); s.field().type('zzz'); await rest(); assert.match(s.text(), /No style has this name/); await s.key('Enter'); assert.equal(s.did.some((d) => d[0] === 'take'), false); s = await open({ offline: true }); await s.style(); assert.deepEqual(s.rows(), HERE.map((h) => h.title)); assert.match(s.text(), /cannot be reached/); });
test('a style Pandoc cannot use says so on the sheet', async () => { const s = await open({ bad: 'apa' }); assert.match(s.sheet().textContent, /cannot be shown in this style: broken style/); });

const BAD = [{ key: 'gone', title: 'gone', why: 'It has no note.', find: true, shows: true }, { key: 'noel', title: 'A common', why: '“Cristina Savin” is all family name.', find: false, shows: false }];
test('references to check: what each is printed as, a way to mend it, and the count goes down', async () => {
  const s = await open({ article: art({ problems: BAD }) }); assert.match(s.text(), /2 cited, 2 to check/); assert.equal(s.el.querySelector('.pdfr-check'), null);
  s.el.querySelector('.pdfr-refs-row')!.fire('click'); await rest(); assert.ok(s.sheet().hasClass('is-short')); const checks = s.el.querySelectorAll('.pdfr-check').map((c) => c.textContent);
  assert.deepEqual(checks, ['goneIt has no note. Prints as (gone?).Find it', 'A common“Cristina Savin” is all family name.Edit']); await s.press('Find it'); await s.press('Edit'); assert.deepEqual(s.did.filter((d) => d[0] === 'fix'), [['fix', 'gone'], ['fix', 'noel']]);
  await s.become(art({ problems: [BAD[1]] })); assert.match(s.text(), /2 cited, 1 to check/); assert.equal(s.el.querySelectorAll('.pdfr-check').length, 1); await s.become(art()); assert.match(s.text(), /all complete/); assert.ok(!s.sheet().hasClass('is-short'));
});
test('nothing is cited; the note is empty', async () => { let s = await open({ article: art({ keys: [] }) }); assert.match(s.text(), /None cited/); s = await open({ article: art({ text: '\n', keys: [], sample: '' }) }); assert.match(s.sheet().textContent, /no text yet/); });
test('without Pandoc: what to install, and Look again', async () => { let none = true; const s = await open({ none: () => none }); assert.match(s.text(), /not on this Mac yet/); assert.match(s.text(), /brew install pandoc/); await s.press('Look again'); assert.match(s.text(), /brew install/); none = false; await s.press('Look again'); assert.equal(s.sheet().textContent, '<p>apa</p>'); });
test('closed while it is still being set', async () => { const s = await open(); await s.style(); s.w.close(); await rest(200); assert.ok(s.did.some((d) => d[0] === 'unwatch')); });

const NOEL = '---\nid: noel2025common\ntitle: "A common anomaly"\nauthor: Noel, J.\nyear: 2025\npdf: "[[noel2025common.pdf]]"\ntype: article-journal\n---\n';
test('from the vault: links to literature notes and their PDFs are citations, pictures by where they lie, and what is missing', () => {
  const app: any = vault({ '01 library/literature/@noel2025common.md': NOEL, '01 library/literature/@stub2020.md': '---\ntitle:\n---\n', 'files/papers/noel2025common/noel2025common.pdf': '', 'files/a b.png': '', '03 ideas/Self.md': 'x', 'essay.md': '' });
  app.vault.adapter.getFullPath = (p: string) => `/vault/${p}`;
  const files = (p: string): any => app.vault.getFileByPath(p), holds = (p: string): boolean => p.startsWith('01 library/literature/');
  const from: any = { app, holds, noteOf: (f: any) => (f.path.endsWith('noel2025common.pdf') ? files('01 library/literature/@noel2025common.md') : null), entries: () => [{ id: 'noel2025common', title: 'A common anomaly', author: [{ family: 'Noel', given: 'J.' }], issued: { 'date-parts': [[2025]] }, obsidianPath: '01 library/literature/@noel2025common.md' }] };
  const g = gather(from, files('essay.md'), 'A [[@noel2025common]] [[noel2025common.pdf#page=1|p 3]] [[@stub2020]] [[@gone1999x]] [[Self]] ![[a b.png]] ![[Self]]');
  assert.equal(g.article.text.split('\n')[0], 'A [@noel2025common; @noel2025common, p. 3; @stub2020; @gone1999x] Self ![](</vault/files/a b.png>) '.trimEnd()); assert.deepEqual(own(g.article.left), ['Self']);
  assert.deepEqual(own(g.problems.map((p: any) => [p.key, p.why])), [['stub2020', 'Its note has no title.'], ['gone1999x', 'It has no note.']]); assert.ok(!('obsidianPath' in g.refs[0])); assert.match(g.sample, /^A \[@noel2025common[^]*#### References\n\n::: \{#refs\}/); assert.equal(gather(from, files('essay.md'), 'Plain.').sample, 'Plain.');
  // Written for Pandoc, a stub that the bibliography leaves out is still yours note.
  const st = gather(from, files('essay.md'), 'A [@stub2020, p. 4].'); assert.deepEqual(own(st.problems.map((p: any) => [p.key, p.why])), [['stub2020', 'Its note has no title.']]); assert.equal(st.noteOf('stub2020')?.basename, '@stub2020');
});
test('afterwards: where it is, and what was left out', () => { const f = said('/Users/x/Documents/Priors.docx', ['board.canvas', 'Self'], () => {}, () => {}); assert.match(f.textContent, /Exported.*Priors\.docx, in Documents/); assert.match(f.textContent, /Left out: board\.canvas, Self/); assert.ok(f.button('Open') && f.button('Show in Finder')); assert.ok(!said('/a/b.pdf', [], () => {}, () => {}).textContent.includes('Left out')); });

test('suggestions: after [@ and a letter; Enter puts in your own form of link', () => {
  const refs = [{ id: 'eliade1936yoga', title: 'Yoga', author: [{ family: 'Eliade' }], obsidianPath: 'lit/@eliade1936yoga.md' }, { id: 'boyd2017', title: 'Travellers', obsidianPath: 'books/Travellers.md' }];
  let on = true; const c = new CiteSuggest({ metadataCache: { fileToLinktext: (f: any) => f.basename }, vault: { getFileByPath: (p: string) => ({ basename: p.split('/').pop()!.replace('.md', '') }) } }, () => refs, () => on) as any;
  const at = (line: string): any => c.onTrigger({ line: 0, ch: line.replace('¦', '').length - (line.split('¦')[1] ?? '').length }, { getLine: () => line.replace('¦', '') }, {});
  assert.deepEqual(own(at('Text [@yog¦]')), { start: { line: 0, ch: 5 }, end: { line: 0, ch: 10 }, query: 'yog' }); assert.equal(at('Text [[@yog'), null); assert.equal(at('Text [@'), null); assert.equal(at('a@yog'), null); assert.equal(at('[@a] yog'), null); on = false; assert.equal(at('Text [@yog'), null); on = true;
  const put = (key: string, line: string, start: number, end: number): any => { const out: any[] = []; c.context = { start: { line: 0, ch: start }, end: { line: 0, ch: end }, file: { path: 'e.md' }, editor: { getLine: () => line, replaceRange: (...a: any[]) => out.push(...a), setCursor: (p: any) => out.push(p) } }; c.selectSuggestion(c.getSuggestions({ query: key })[0]); return own(out); };
  assert.deepEqual(put('yoga', 'Text [@yog]', 5, 10), ['[[@eliade1936yoga]]', { line: 0, ch: 5 }, { line: 0, ch: 11 }, { line: 0, ch: 24 }]); assert.equal(put('trav', '[@trav', 0, 6)[0], '[[Travellers|@boyd2017]]');
});
