// Literature Reader: your comments copied into another note, and the passage a page number stands for.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findCallouts } from '../src/core/pdf-callout.ts';
import { adapter, doc, notices, type El } from './adapter.ts';
import { COLORS, reset, rest } from './literature-reader.ts';
import { HIS_KINDS, vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default, { quoteInto } = adapter<any>('src/literature-reader/foot.ts');
beforeEach(async () => { await reset(); notices.length = 0; doc.body.empty(); });

const A = '[[y.pdf#page=3&selection=1,0,1,9|p 3]]', B = '[[y.pdf#page=4&selection=2,0,2,9|p 4]]', BARE = '[[y.pdf#page=9&selection=5,0,5,9|p 9]]';
const hl = (page: number, sel: string, quote: string, tags = '') => `> [!hl|idea] \`p ${page}\` ${tags}[[y.pdf#page=${page}&selection=${sel}&color=idea|↗]]\n> ${quote}\n`;
const LIT = `---\ntitle: Yoga\nauthor(s): "[[V|Vasu]]"\nyear: 2004\npdf: "[[y.pdf]]"\n---\n\n## One\n\nFirst thought. ${A}\n\nSecond thought. ${B}\n\nNo highlight. ${BARE}\n\n## Two\n\n---\n\n# Highlights\n\n${hl(3, '1,0,1,9', 'The verse.\n>\n> And more. #spaced', '[[tag]] ')}\n${hl(4, '2,0,2,9', 'Four.')}`;
function start(files: Record<string, string> = {}) {
  const app = vault({ 'f/y.pdf': '', 'lit/@y.md': LIT, 'c/there.md': '---\na: b\n---\nHis text.\n\n---\n\n# References\n', 'c/tag.md': '', ...files }), p = new Reader(app);
  p.register = () => {}; p.prefs = () => ({ colors: COLORS, noteSide: 'right', opens: 'reader', head: false, passages: false, bottom: true, folder: 'lit', books: 'books', kinds: HIS_KINDS.map((k: any) => ({ ...k, template: '' })) }); p.saveData = async () => {}; p.loadData = async () => null; p.wire();
  const v = app.show('lit/@y.md');
  return { app, p, v, mark: (a: string, b = a) => { v.editor.from = LIT.indexOf(a); v.editor.at = LIT.indexOf(b) + b.length; }, t: () => v.editor.text as string };
}

test('comments go to the end of your text in a note there is, with their page numbers, and stay where they are', async () => {
  const s = start(); s.mark('First', B); const w = s.p.comments.copy(s.v), c = w.choose('there'); await rest(10); assert.equal(c.note.path, 'c/there.md');
  assert.equal(s.app.text('c/there.md'), `---\na: b\n---\nHis text.\n\nFirst thought. ${A}\n\nSecond thought. ${B}\n\n---\n\n# References\n`); assert.equal(s.t(), LIT); assert.match(notices[0], /at the end of there/);
});
test('a new note has its properties from the literature note, begins with the comments and stands in the index under their chapter', async () => {
  const s = start(); s.mark('First', A); s.p.comments.copy(s.v).choose('The First Thing'); await rest(20);
  const f = [...s.app.all.keys()].find((k: string) => k.endsWith('the-first-thing.md'))!; assert.ok(f); const t = s.app.text(f);
  assert.match(t, /title: The First Thing/); assert.match(t, /Vasu/); assert.match(t, /year: 2004/); assert.match(t, /source: .*@y/); assert.ok(t.trimEnd().endsWith(`First thought. ${A}`));
  assert.match(s.t(), /p 9\]\]\n\n### \[\[the-first-thing\|The First Thing\]\]\n\n## Two/); assert.ok(s.t().includes(`First thought. ${A}`));
});
test('a name that is there makes no second note; the note you are in is not offered; with nothing typed, the notes it leads to', () => {
  const s = start(); s.mark('First', A); const w = s.p.comments.copy(s.v), says = (q: string) => [...w.getSuggestions(q).map((c: any) => c.make ?? c.note.path)];
  assert.deepEqual(says('there'), ['c/there.md']); assert.deepEqual(says('@y'), ['@y'].filter(() => !s.p.maker.exists('@y'))); assert.deepEqual(says(''), ['c/tag.md']); assert.deepEqual(says('ther'), ['c/there.md', 'ther']);
});
test('a note with hyphens in its file name is found by its title, shown by it, and not made again', async () => {
  const s = start({ 'c/the-first-things-name.md': "---\ntitle: The First Thing's Name\n---\n", 'c/other.md': '---\ntitle: Something Else\n---\n' }); s.mark('First', A); const w = s.p.comments.copy(s.v), says = (q: string) => [...w.getSuggestions(q).map((c: any) => c.make ? `new ${c.make}` : c.text)];
  assert.deepEqual(says('the first th'), ["The First Thing's Name", 'new the first th']); assert.deepEqual(says("first thing's n"), ["The First Thing's Name", "new first thing's n"]); assert.deepEqual(says("The First Thing's Name"), ["The First Thing's Name"]);
  assert.deepEqual(says('something'), ['other', 'new something'], 'a title that is another name stands beside the name of the file'); assert.equal(w.getSuggestions('something')[0].small, 'Something Else');
  w.choose("The First Thing's Name"); await rest(20); assert.match(s.app.text('c/the-first-things-name.md'), /First thought/); assert.match(notices[0], /at the end of The First Thing's Name/);
});
test('nothing marked and no comment at the cursor: you are told, nothing opens', () => { const s = start(); s.v.editor.at = LIT.indexOf('## One') + 2; assert.equal(s.p.comments.copy(s.v), null); assert.match(notices[0], /Mark the comments/); });

test('the highlight above a comment: with its tags, once, and the one in # Highlights is still the only one of the PDF', async () => {
  const s = start(); s.v.editor.at = LIT.indexOf('First'); await s.p.comments.quoteHere(s.v);
  assert.match(s.t(), /## One\n\n> \[!hl\|idea\] `p 3` \[\[[^\]]+\]\] \[\[y\.pdf[^\n]*\n> The verse\.\n>\n> And more\.\n\nFirst thought/); assert.ok(s.t().endsWith(LIT.slice(LIT.indexOf('# Highlights'))));
  s.v.editor.at = s.t().indexOf('First'); await s.p.comments.quoteHere(s.v); assert.match(notices[0], /already/); assert.equal(s.t().split('The verse.').length, 3);
  const all = await s.p.marks.found(s.app.file('f/y.pdf'), s.app.file('lit/@y.md')); assert.deepEqual([...all].map((m: any) => [m.found.label, m.found.concepts.length]), [['p 3', 1], ['p 4', 0]]);
});
test('your own marks in a highlight are copied as they stand, and the copy is the same passage', async () => {
  const body = '> The **main** point of ==it== is \\_x  \n> and a_b [[c]].\n>\n> > \\*quoted\\*', lit = LIT.replace('> Four.', `${body} #spaced`), s = start(); s.v.editor.text = lit; await s.v.save?.();
  s.app.files?.set?.('lit/@y.md', lit); s.v.editor.at = lit.indexOf('Second'); await s.p.comments.quoteHere(s.v); assert.deepEqual(notices, []);
  assert.ok(s.t().includes(`color=idea|↗]]\n${body}\n\nSecond thought.`), s.t()); const [a, b] = findCallouts(s.t(), () => true).filter((f) => f.label === 'p 4'); assert.equal(`${a.quote} #spaced`, b.quote); assert.equal(a.quote, 'The **main** point of ==it== is _x\nand a_b [[c]].\n\n*quoted*');
});
test('verse is shown line by line, and so is a comment of several lines; one line stays one', () => {
  const css = readFileSync('styles.css', 'utf8'), rule = (s: string): string => css.split('\n').find((l) => l.startsWith(`${s} {`)) ?? '';
  for (const s of ['.pdfr-quote > div', '.pdfr-mine span', '.pdfr-his span']) assert.match(rule(s), /white-space: pre-line/, s);
  const at = doc.body.createDiv(), f = findCallouts(hl(3, '1,0,1,9', 'The lamp is low,  \n> and dark the stair.\n>\n> After   it he slept.'), () => true)[0]; quoteInto({} as any, at as any, f, {} as any);
  assert.deepEqual(at.children.map((c: El) => c.textContent), ['The lamp is low,\nand dark the stair.', 'After   it he slept.']);
});
test('no page number, or one without a highlight: you are told', async () => {
  const s = start(); s.v.editor.at = LIT.indexOf('No highlight'); await s.p.comments.quoteHere(s.v); s.v.editor.at = LIT.indexOf('## Two'); await s.p.comments.quoteHere(s.v); assert.match(notices[0], /no highlight at p 9/); assert.match(notices[1], /no page number/); assert.equal(s.t(), LIT);
});

/** The page number as it stands in the open note, drawn as a link. */
const pointer = (s: ReturnType<typeof start>, link: string) => {
  const el: El = s.v.contentEl.createEl('p', { text: LIT.slice(LIT.lastIndexOf('\n', LIT.indexOf(link)) + 1, LIT.indexOf(link)) }).createEl('a', { cls: 'internal-link pdfr-ref', text: 'p', attr: { 'data-href': link.slice(2, -2).split('|')[0] } }); (el as any).closest = (q: string) => (q === '.pdfr-ref' || q === 'a[data-href]' ? el : q.startsWith('p,') ? el.parent : null);
  let stopped = 0; const ev = (target: any, more = {}) => ({ target, stopPropagation() { stopped++; }, ...more }); return { el, ev, stopped: () => stopped, card: (): El | null => doc.body.querySelector('.pdfr-peek') };
};
test('the pointer on a page number shows only the passage, without its tags, and Obsidian does not show the page', async () => {
  doc.documentElement = { clientWidth: 900, clientHeight: 700 }; const s = start(), h = pointer(s, A); s.p.peek.over(h.ev(h.el)); assert.equal(h.stopped(), 1); assert.equal(h.card(), null); await rest(300);
  const card = h.card()!; assert.ok(card); assert.deepEqual(card.all().map((e) => e.text).filter(Boolean), ['3', 'The verse.', 'And more.', 'Insert above the comment']); assert.match((card.querySelector('.pdfr-passage') as any).style.borderColor, /spaced/);
  card.button('Insert above the comment').fire('click'); await rest(5); assert.equal(h.card(), null); assert.match(s.t(), /And more\.\n\nFirst thought/);
});
test('it stays while the pointer is on it, goes a moment after, and at once with a key', async () => {
  const s = start(), h = pointer(s, B), away = s.v.contentEl.createDiv(); s.p.peek.over(h.ev(h.el)); await rest(300); s.p.peek.over(h.ev(away)); s.p.peek.over(h.ev(h.card())); await rest(260); assert.ok(h.card()); s.p.peek.over(h.ev(away)); await rest(260); assert.equal(h.card(), null);
  s.p.peek.over(h.ev(h.el)); s.p.peek.over(h.ev(away)); await rest(300); assert.equal(h.card(), null, 'only passed over'); s.p.peek.over(h.ev(h.el)); await rest(300); s.p.peek.other({ target: away }); assert.equal(h.card(), null);
});
test('with Cmd, and where there is no highlight, it is Obsidian\'s preview', async () => {
  const s = start(), h = pointer(s, BARE), asked: any[] = []; s.app.workspace.trigger = (...a: any[]) => asked.push(a); s.p.peek.over(h.ev(h.el, { metaKey: true })); assert.equal(h.stopped(), 0);
  s.p.peek.over(h.ev(h.el)); await rest(300); assert.equal(h.card(), null); assert.equal(asked[0][0], 'hover-link'); assert.equal(asked[0][1].linktext, BARE.slice(2, -2).split('|')[0]);
});
