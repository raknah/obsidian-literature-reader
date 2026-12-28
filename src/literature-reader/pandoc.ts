/**
 * Pandoc on this Mac makes the file: it sets the citations and the list of references in a style, and writes Word, or a
 * page that Obsidian prints as a PDF. The styles are CSL files. Only the name of a style you take is sent, to the public
 * collection at zotero.org.
 */
import { Platform, requestUrl } from 'obsidian';
import { at, type Article } from '../core/article.ts';
import { listed, parentOf, titleOf, type Style } from '../core/csl.ts';
import type { Csl } from '../core/reference.ts';

interface Page { loadFile(path: string): Promise<void>; destroy(): void; webContents: { printToPDF(o: object): Promise<Uint8Array> } }
interface Electron { remote: { BrowserWindow: new (o: object) => Page } }
declare const require: { (n: 'fs'): typeof import('fs'); (n: 'os'): typeof import('os'); (n: 'path'): typeof import('path'); (n: 'child_process'): typeof import('child_process'); (n: 'electron'): Electron };

export interface Pandoc { run(args: string[], input?: string): Promise<string> }
export type Kind = 'docx' | 'pdf';

const PATIENCE = 60_000, COLLECTION = 'https://www.zotero.org/styles';
/** Pandoc has this one in itself. */
export const CHICAGO: Style = { id: '', title: 'Chicago Manual of Style (author-date)' };
/** Markdown as Obsidian reads it: what Pandoc would take for more than text is off. */
const READS = 'markdown-yaml_metadata_block-pandoc_title_block-raw_tex-fancy_lists-example_lists-subscript-superscript-definition_lists-line_blocks-simple_tables-multiline_tables-blank_before_header-blank_before_blockquote+lists_without_preceding_blankline';

const run = (file: string, args: string[], input = ''): Promise<string> => new Promise((done, fail) => {
  const p = require('child_process').spawn(file, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout: PATIENCE, env: { PATH: '/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin', HOME: require('os').homedir(), LANG: 'en_US.UTF-8' } });
  let out = '', said = '';
  p.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; }); p.stderr.setEncoding('utf8').on('data', (d: string) => { said += d; });
  p.on('error', fail);
  p.on('close', (code: number | null) => (code === 0 ? done(out) : fail(new Error(said.replace(/^\[WARNING\].*$/gm, '').replace(/\s+/g, ' ').trim().slice(0, 240) || `Pandoc ended with ${code ?? 'no answer in time'}`))));
  p.stdin.on('error', () => undefined);
  p.stdin.end(input);
});
/** The one installed on this Mac, or null. */
export async function pandoc(): Promise<Pandoc | null> {
  if (Platform.isMobile) return null;
  for (const file of ['/opt/homebrew/bin/pandoc', '/usr/local/bin/pandoc', '/opt/local/bin/pandoc', '/usr/bin/pandoc']) {
    try { if (require('fs').existsSync(file)) { await run(file, ['--version']); return { run: (args, input) => run(file, args, input) }; } } catch (e) { console.error('Literature Reader', e); }
  }
  return null;
}
/** Where styles may lie: in the vault first, where new ones go; then Pandoc's own folders and Zotero's. */
export function stylePlaces(vault: string): string[] {
  const { join } = require('path'), home = require('os').homedir();
  return [join(vault, '.pandoc'), join(home, '.local/share/pandoc/csl'), join(home, '.pandoc/csl'), join(home, 'Zotero/styles')];
}

/** The page that is printed. Nothing in it may run, whatever stands in the note. */
const HEAD = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file: https: data:; style-src 'unsafe-inline'">
<style>
body { margin: 0; font: 11.5pt/1.5 "Times New Roman", Times, serif; font-family: "Times New Roman", Times, serif; color: #000; overflow-wrap: break-word; }
h1, h2, h3, h4, h5, h6 { margin: 1.5em 0 .5em; font-size: 1em; line-height: 1.3; break-after: avoid; } h1 { font-size: 1.4em; } h2 { font-size: 1.2em; }
#title-block-header h1.title { margin: 0 0 1em; font-size: 1.7em; }
p { margin: 0 0 .8em; orphans: 2; widows: 2; } blockquote { margin: 0 0 .8em 2em; }
figure { margin: 1em 0; break-inside: avoid; text-align: center; } figcaption { margin-top: .5em; font-size: .9em; } img { max-width: 100%; height: auto; }
table { margin: 1em auto; border-collapse: collapse; } th, td { padding: .25em .7em; border-bottom: .5pt solid #999; text-align: left; } tr { break-inside: avoid; }
pre, code { font: .88em Menlo, monospace; } pre { white-space: pre-wrap; } a { color: inherit; text-decoration: none; }
div.csl-entry { break-inside: avoid; margin-bottom: .5em; }
/* Pandoc's page indents the list once more than the style does. */
div.hanging-indent { margin-left: 0; text-indent: 0; }
</style>`;
const NUMBER = '<div style="width:100%;text-align:center;font:9px Times,serif"><span class="pageNumber"></span></div>';

/** A window nobody sees loads the page and prints it: A4, an inch around (DEFAULT), the number at the foot. */
async function print(html: string, pdf: string): Promise<void> {
  const w = new (require('electron').remote.BrowserWindow)({ show: false, width: 794, height: 1123, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true } });
  let late = 0;
  try {
    const inches = { top: 1, bottom: 1, left: 1, right: 1 }, made = w.loadFile(html).then(() => w.webContents.printToPDF({ pageSize: 'A4', margins: inches, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: NUMBER, generateDocumentOutline: true, generateTaggedPDF: true }));
    const data = await Promise.race([made, new Promise<never>((_, no) => { late = window.setTimeout(() => no(new Error('The page took too long to print')), PATIENCE); })]);
    require('fs').writeFileSync(pdf, new Uint8Array(data));
  } finally { window.clearTimeout(late); w.destroy(); }
}
/** A picture as PNG, twice as fine as it is shown. */
async function draw(path: string): Promise<ArrayBuffer> {
  const url = URL.createObjectURL(new Blob([new Uint8Array(require('fs').readFileSync(path))], path.endsWith('.svg') ? { type: 'image/svg+xml' } : {}));
  try {
    const i = new Image(); i.src = url; await i.decode();
    const c = activeDocument.createElement('canvas'), wide = i.naturalWidth || 800, by = Math.min(2, 4000 / wide);
    c.width = wide * by; c.height = (i.naturalHeight || 600) * by;
    c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/png'));
    if (!b) throw new Error(`${path} could not be drawn`);
    return await b.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}

export class Typesetter {
  private places: string[];
  find: () => Promise<Pandoc | null> = pandoc;
  print = print;
  draw = draw;
  private found: Promise<Pandoc | null> | null = null;
  private all: Promise<Style[]> | null = null;
  constructor(places: string[]) { this.places = places; }

  /** Looked for once, and again as long as there is none. */
  async pandoc(): Promise<Pandoc | null> { const p = await (this.found ??= this.find()); if (!p) this.found = null; return p; }
  private async run(args: string[], input?: string): Promise<string> { const p = await this.pandoc(); if (!p) throw new Error('Pandoc is not on this Mac'); return p.run(args, input); }

  // ---- styles

  private text(id: string): { path: string; xml: string } | null {
    const fs = require('fs'), { join } = require('path');
    for (const p of this.places) { const path = join(p, `${id}.csl`); try { if (fs.existsSync(path)) return { path, xml: fs.readFileSync(path, 'utf8') }; } catch (e) { console.error('Literature Reader', e); } }
    return null;
  }
  /** The file Pandoc is given: for a style that is only a name for another one, that other one. Null: it is not here. */
  private fileOf(id: string): string | null {
    const s = this.text(id), parent = s && parentOf(s.xml);
    return parent ? this.text(parent)?.path ?? null : s && titleOf(s.xml) ? s.path : null;
  }
  /** Those on this Mac that can be used, by their titles. */
  async styles(): Promise<Style[]> {
    const fs = require('fs'), ids = new Set<string>();
    for (const p of this.places) try { for (const f of fs.readdirSync(p)) if (/^[\w.-]+\.csl$/i.test(f)) ids.add(f.slice(0, -4)); } catch { /* there is no such folder */ }
    const here = [...ids].flatMap((id) => { const title = this.fileOf(id) && titleOf(this.text(id)!.xml); return title ? [{ id, title }] : []; });
    return [...here, CHICAGO].sort((a, b) => a.title.localeCompare(b.title));
  }
  /** The titles of the public collection, about ten thousand. Asked for when you look for a style, once. */
  list(): Promise<Style[]> { this.all ??= requestUrl({ url: `${COLLECTION}-files/styles.json`, throw: false }).then((r) => { const all = r.status === 200 ? listed(r.json) : []; if (!all.length) throw new Error('No list'); return all; }).catch((e: unknown) => { this.all = null; throw e; }); return this.all; }
  /** So that a style is on this Mac, with the one it stands for. Written only when all of it has come. */
  async take(s: Style): Promise<void> {
    if (!s.id || this.fileOf(s.id)) return;
    const fetched = async (id: string): Promise<string> => { const r = await requestUrl({ url: `${COLLECTION}/${id}`, throw: false }); if (r.status !== 200 || !/<style[\s>]/.test(r.text) || !titleOf(r.text)) throw new Error(`Answer ${r.status}`); return r.text; };
    const write: [string, string][] = [];
    try {
      const own = this.text(s.id)?.xml ?? await fetched(s.id), parent = parentOf(own);
      if (parent && !this.text(parent)) write.push([parent, await fetched(parent)]);
      if (!this.text(s.id)) write.push([s.id, own]);
    } catch (e) { throw new Error(`${s.title} could not be downloaded: ${(e as Error).message}`); }
    const fs = require('fs'), { join } = require('path');
    fs.mkdirSync(this.places[0], { recursive: true });
    for (const [id, xml] of write) fs.writeFileSync(join(this.places[0], `${id}.csl`), xml);
  }

  // ---- setting

  /** What every call needs: the references in a file that is gone afterwards. */
  private async within<T>(refs: Csl[], style: string, breaks: boolean, job: (dir: string, args: string[]) => Promise<T>): Promise<T> {
    const fs = require('fs'), { join } = require('path'), csl = style ? this.fileOf(style) : null;
    if (style && !csl) throw new Error('This style is not on this Mac');
    const dir = fs.mkdtempSync(join(require('os').tmpdir(), 'pdfr-'));
    try {
      fs.writeFileSync(join(dir, 'refs.json'), JSON.stringify(refs));
      return await job(dir, ['-f', READS + (breaks ? '+hard_line_breaks' : ''), '--citeproc', '--bibliography', join(dir, 'refs.json'), ...(csl ? ['--csl', csl] : [])]);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  /** A piece of the article as HTML, its references below. */
  sheet(text: string, refs: Csl[], style: string, breaks: boolean): Promise<string> { return this.within(refs, style, breaks, (_d, args) => this.run([args[0], `${args[1]}-raw_html`, ...args.slice(2), '-t', 'html', '--mathml', '--wrap=none'], text)); }
  /** What a citation of each is printed as. A style that numbers says nothing about them, and those are left out. */
  async says(keys: string[], refs: Csl[], style: string): Promise<Map<string, string>> {
    if (!keys.length) return new Map();
    const out = await this.within(refs, style, false, (_d, args) => this.run([...args, '-M', 'suppress-bibliography=true', '-t', 'plain', '--wrap=none'], keys.map((k) => `[${at(k)}]`).join('\n\n')));
    const all = out.trim().split(/\n{2,}/).map((x) => x.replace(/^\^(?=\()/, '')); // so plain text writes what stands high
    return new Map(keys.flatMap((k, i): [string, string][] => (/\p{L}/u.test(all[i] ?? '') ? [[k, all[i].trim()]] : [])));
  }
  /** Made beside the place you chose first, so that nothing half done lies there. */
  write(a: Article, refs: Csl[], style: string, breaks: boolean, kind: Kind, to: string): Promise<void> {
    return this.within(refs, style, breaks, async (dir, args) => {
      const fs = require('fs'), { join } = require('path'), file = (n: string): string => join(dir, n), out = file(`out.${kind}`);
      let text = a.text, n = 0;
      if (kind === 'docx') for (const path of new Set([...text.matchAll(/\]\(<([^>\n]+\.(?:svg|webp|avif))>\)/gi)].map((m) => m[1]))) {
        // Word shows neither, or only in new versions. One that cannot be drawn goes in as it is.
        try { const png = file(`${n++}.png`); fs.writeFileSync(png, new Uint8Array(await this.draw(path))); text = text.replaceAll(`(<${path}>)`, `(<${png}>)`); } catch (e) { console.error('Literature Reader', e); }
      }
      fs.writeFileSync(file('in.md'), text); fs.writeFileSync(file('head.html'), HEAD);
      fs.writeFileSync(file('meta.json'), JSON.stringify({ 'document-css': false, ...(a.title ? { title: a.title } : { pagetitle: ' ' }) }));
      const all = [...args, '-s', '--metadata-file', file('meta.json')];
      if (kind === 'docx') await this.run([...all, '-t', 'docx', '-o', out, file('in.md')]);
      else { await this.run([...all, '-t', 'html', '--mathml', '-H', file('head.html'), '-o', file('page.html'), file('in.md')]); await this.print(file('page.html'), out); }
      fs.copyFileSync(out, to);
    });
  }
}
