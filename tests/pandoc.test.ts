// Literature Reader: Pandoc and the style files. The files are real, in a temporary folder; the network and the printer are stand-ins.
// The last tests run the Pandoc of this Mac, and are left out where there is none.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapter, obsidian } from './adapter.ts';

const { Typesetter, pandoc } = adapter<any>('src/literature-reader/pandoc.ts');
const root = mkdtempSync(join(tmpdir(), 'pdfr-test-')); after(() => rmSync(root, { recursive: true, force: true }));
const csl = (title: string, parent = ''): string => `<?xml version="1.0"?><style xmlns="http://purl.org/net/xbiblio/csl"><info><title>${title}</title>${parent && `<link href="http://www.zotero.org/styles/${parent}" rel="independent-parent"/>`}</info></style>`;
/** The plugin runs in a world of its own: its lists are not ours. */
const own = (x: unknown): any => JSON.parse(JSON.stringify(x));
let n = 0;
function setter(files: Record<string, string> = {}, answer: (args: string[], input: string) => string = () => '') {
  const base = join(root, `v${n++}`), dir = join(base, '.pandoc'), asked: { args: string[]; input: string }[] = [], nets: string[] = [];
  mkdirSync(dir, { recursive: true }); for (const [k, v] of Object.entries(files)) writeFileSync(join(dir, k), v);
  const t = new Typesetter([dir]);
  t.find = async () => ({ run: async (args: string[], input = '') => { asked.push({ args, input }); const o = args[args.indexOf('-o') + 1]; if (args.includes('-o')) writeFileSync(o, `made ${args.at(-1)}`); return answer(args, input); } });
  const net = (all: Record<string, string>): void => { obsidian.requestUrl = async ({ url }: any) => { nets.push(url); const text = all[url]; if (text === undefined) return { status: 404, text: 'Not found', json: null }; if (text === 'off') throw new Error('net::ERR'); return { status: 200, text, get json() { return JSON.parse(text); } }; }; };
  return { t, dir, asked, nets, net };
}
const Z = 'https://www.zotero.org/styles';

test('the styles on this Mac: by their titles, Chicago is in Pandoc itself; one whose parent is missing cannot be used', async () => {
  const s = setter({ 'b.csl': csl('Beta'), 'a.csl': csl('Alpha &amp; Co', 'b'), 'c.csl': csl('Gamma', 'gone'), 'bad.csl': 'x', 'locales-en-GB.xml': csl('no') });
  assert.deepEqual(own((await s.t.styles()).map((x: any) => [x.id, x.title])), [['a', 'Alpha & Co'], ['b', 'Beta'], ['', 'Chicago Manual of Style (author-date)']]);
  await s.t.sheet('x', [], 'a', false); assert.equal(s.asked[0].args[s.asked[0].args.indexOf('--csl') + 1], join(s.dir, 'b.csl')); // Pandoc would look for the parent on the network
  await s.t.sheet('x', [], '', false); assert.ok(!s.asked[1].args.includes('--csl'));
});
test('a style is fetched with its parent, once, and only its name is sent', async () => {
  const s = setter(); s.net({ [`${Z}/brain`]: csl('Brain', 'ama'), [`${Z}/ama`]: csl('AMA') });
  await s.t.take({ id: 'brain', title: 'Brain' }); assert.deepEqual(s.nets, [`${Z}/brain`, `${Z}/ama`]); assert.deepEqual(readdirSync(s.dir).sort(), ['ama.csl', 'brain.csl']);
  await s.t.take({ id: 'brain', title: 'Brain' }); assert.equal(s.nets.length, 2); assert.deepEqual(own((await s.t.styles()).map((x: any) => x.id)), ['ama', 'brain', '']);
});
test('a style that does not come leaves nothing behind', async () => {
  const s = setter(); s.net({ [`${Z}/brain`]: csl('Brain', 'ama'), [`${Z}/page`]: '<html><title>Sign in</title></html>', [`${Z}/off`]: 'off' });
  for (const id of ['brain', 'page', 'off', 'none']) await assert.rejects(s.t.take({ id, title: id }), /could not be downloaded/);
  assert.deepEqual(readdirSync(s.dir), []);
});
test('the public list comes once; without a network it is asked for again', async () => {
  const s = setter(), url = 'https://www.zotero.org/styles-files/styles.json'; s.net({ [url]: 'off' }); await assert.rejects(s.t.list());
  s.net({ [url]: '[{"name":"cell","title":"Cell"}]' }); assert.deepEqual(JSON.parse(JSON.stringify(await s.t.list())), [{ id: 'cell', title: 'Cell' }]); await s.t.list(); assert.equal(s.nets.length, 2);
});
test('Word: the text, the references and the title go to Pandoc in files that are gone afterwards', async () => {
  let seen: any; const s = setter({}, (args) => { const f = (k: string): string => args[args.indexOf(k) + 1]; seen = { text: readFileSync(args.at(-1)!, 'utf8'), refs: JSON.parse(readFileSync(f('--bibliography'), 'utf8')), meta: JSON.parse(readFileSync(f('--metadata-file'), 'utf8')), dir: join(args.at(-1)!, '..') }; return ''; });
  const to = join(root, 'out.docx'); await s.t.write({ text: 'Hi [@a]', title: 'T: *x*', keys: ['a'], left: [] }, [{ id: 'a', title: 'A' }], '', true, 'docx', to);
  assert.equal(seen.text, 'Hi [@a]'); assert.deepEqual(seen.refs, [{ id: 'a', title: 'A' }]); assert.equal(seen.meta.title, 'T: *x*'); assert.match(readFileSync(to, 'utf8'), /^made/); assert.equal(existsSync(seen.dir), false);
  assert.match(s.asked[0].args.join(' '), /-f markdown[^ ]*\+hard_line_breaks/); assert.ok(s.asked[0].args.includes('--citeproc'));
});
test('PDF: Pandoc makes a page, Obsidian prints it; if that fails, nothing is left at the place you chose', async () => {
  const s = setter(), to = join(root, 'out.pdf'); let page = ''; s.t.print = async (html: string, pdf: string) => { page = readFileSync(html, 'utf8'); writeFileSync(pdf, '%PDF'); };
  const a = { text: 'Hi', title: null, keys: [], left: [] }; await s.t.write(a, [], '', false, 'pdf', to); assert.match(page, /^made/); assert.equal(readFileSync(to, 'utf8'), '%PDF');
  assert.ok(s.asked[0].args.includes('--mathml')); s.t.print = async () => { throw new Error('no printer'); }; const other = join(root, 'other.pdf'); await assert.rejects(s.t.write(a, [], '', false, 'pdf', other), /no printer/); assert.equal(existsSync(other), false);
});
test('pictures Word cannot show are drawn as PNG on the way', async () => {
  let text = ''; const s = setter({}, (args) => { text = readFileSync(args.at(-1)!, 'utf8'); for (const m of text.matchAll(/<([^>]+)>/g)) assert.ok(existsSync(m[1])); return ''; }), pic = join(root, 'a b.svg'), png = join(root, 'c.png'); writeFileSync(pic, '<svg/>'); writeFileSync(png, 'png');
  s.t.draw = async (path: string) => { assert.equal(path, pic); return new Uint8Array([1]).buffer; };
  await s.t.write({ text: `![x](<${pic}>)\n\n![](<${png}>)`, title: null, keys: [], left: [] }, [], '', false, 'docx', join(root, 'p.docx')); assert.match(text, /!\[x\]\(<[^>]+\.png>\)\n\n!\[\]\(<[^>]+c\.png>\)/); assert.ok(!text.includes(pic));
});
test('what a citation is printed as; a bare number says nothing', async () => {
  const s = setter({}, (_a, input) => (input.includes('kuhn') ? '(Kuhn, n.d.)\n\n(gone?)\n' : '[1]\n')); assert.deepEqual([...await s.t.says(['kuhn', 'gone'], [], '')], [['kuhn', '(Kuhn, n.d.)'], ['gone', '(gone?)']]); assert.deepEqual([...await s.t.says(['x'], [], '')], []); assert.deepEqual([...await setter({}, () => '^(gone?)\n').t.says(['gone'], [], '')], [['gone', '(gone?)']]); assert.deepEqual([...await s.t.says([], [], '')], []);
});
test('Pandoc is looked for again while there is none', async () => { const s = setter(); let there = false; s.t.find = async () => (there ? { run: async () => '' } : null); assert.equal(await s.t.pandoc(), null); await assert.rejects(s.t.sheet('x', [], '', false), /Pandoc/); there = true; assert.ok(await s.t.pandoc()); });

const has = ['/opt/homebrew/bin/pandoc', '/usr/local/bin/pandoc'].some((f) => existsSync(f)), real = { skip: has ? false : 'no Pandoc on this computer' };
const REFS = [{ id: 'noel2025common', type: 'article-journal', title: 'A common anomaly', author: [{ family: 'Noel', given: 'J' }], issued: { 'date-parts': [[2025]] }, 'container-title': 'Nature Neuroscience' }, { id: 'kuhn', type: 'book', title: 'The Structure', author: [{ family: 'Kuhn', given: 'T' }] }];
test('with the real Pandoc: the sheet, what is printed, Word, and the page for the PDF', real, async () => {
  const s = setter(); s.t.find = pandoc;
  const html = await s.t.sheet('One [@noel2025common, p. 3]. <script>x</script>', REFS, '', false); assert.match(html, /\(Noel 2025, 3\)/); assert.match(html, /csl-entry/); assert.ok(!html.includes('<script'));
  assert.deepEqual([...await s.t.says(['kuhn', 'gone'], REFS, '')], [['kuhn', '(Kuhn, n.d.)'], ['gone', '(gone?)']]);
  const a = { text: '~5 "x" $x^2$ [@noel2025common]\n\nA. Smith\n\n---\nkey: v\n---\n\n## References\n\n::: {#refs}\n:::\n', title: 'My *title*', keys: ['noel2025common'], left: [] }, to = join(root, 'real.docx');
  await s.t.write(a, REFS, '', false, 'docx', to); const xml = execFileSync('/usr/bin/unzip', ['-p', to, 'word/document.xml'], { encoding: 'utf8' });
  assert.match(xml, /w:val="Title"/); assert.match(xml, /<m:oMath>/); const said = xml.replace(/<[^>]+>/g, ''); for (const w of [/\(Noel 2025\)/, /~5 “x”/, /A\. Smith/, /Nature Neuroscience/, /key: v/]) assert.match(said, w);
  let page = ''; s.t.print = async (h: string, p: string) => { page = readFileSync(h, 'utf8'); writeFileSync(p, 'x'); }; await s.t.write(a, REFS, '', false, 'pdf', join(root, 'real.pdf')); const list = page.split('div.hanging-indent').pop()!; assert.match(list, /^ \{ margin-left: 0; text-indent: 0; \}/, 'our rule for the list has the last word');
  assert.match(page, /<h1 class="title">My <em>title<\/em><\/h1>/); assert.match(page, /Content-Security-Policy/); assert.match(page, /<math/); assert.ok(!page.includes('max-width: 36em')); assert.match(page, /font-family/);
});
test('with the real Pandoc: what it complains of is said', real, async () => { const s = setter({ 'bad.csl': csl('Bad') }); s.t.find = pandoc; await assert.rejects(s.t.sheet('x [@kuhn]', REFS, 'bad', false), (e: Error) => e.message.length > 8 && !/ended with/.test(e.message)); });
