/** The words the field of a transcript suggests: of this recording, of your notes, and of the languages you have chosen. Nothing is read before you first correct something. */
import { TFolder, type App, type TFile } from 'obsidian';
import { listed, namesOf, NOTES, SAID, signed, Suggester, wordsOf } from '../core/suggest.ts';
import { dictionaryText, dictionaryWords, IAST, type Tongue } from '../core/tongues.ts';
import type { Tongues } from './tongues.ts';

/** So many words, then whatever else waits has its turn. */
const SLICE = 4000;
const turn = (): Promise<void> => new Promise((done) => { window.setTimeout(done, 0); });

/** `on`: the languages; `own`: a folder with lists of yours. `gone`: the recording was closed. */
export async function suggesting(into: Suggester, app: App, tongues: Tongues, o: { said: string[]; on(): Promise<Tongue[]>; own: string; gone(): boolean }): Promise<void> {
  const some = async (words: string[], sanskrit = false): Promise<void> => { for (let i = 0; i < words.length && !o.gone(); i += SLICE) { into.some(words, i, i + SLICE, sanskrit); await turn(); } };
  into.add(wordsOf(o.said), SAID); await turn();
  into.add(namesOf(names(app)), NOTES); await turn();
  for (const t of await o.on()) await some(await tongues.words(t), t.id === IAST);
  for (const f of lists(app, o.own)) await some(await read(app, f));
}
/** Your lists: text files and notes, and dictionaries as LibreOffice and Firefox have them. */
export function lists(app: App, own: string): TFile[] {
  const folder = own ? app.vault.getAbstractFileByPath(own) : null;
  return folder instanceof TFolder ? folder.children.flatMap((f) => (/\.(?:txt|md|tsv)$/i.test(f.path) || (/\.dic$/i.test(f.path) && !/^hyph_/i.test(f.name)) ? app.vault.getFileByPath(f.path) ?? [] : [])) : [];
}
async function read(app: App, f: TFile): Promise<string[]> {
  if (!/\.dic$/i.test(f.path)) return listed(await app.vault.cachedRead(f));
  const aff = app.vault.getFileByPath(f.path.replace(/\.dic$/i, '.aff'));
  return dictionaryWords(dictionaryText(await app.vault.readBinary(f), aff && await app.vault.readBinary(aff)));
}
/** Notes, their other names, what you link to, and words with signs in headings: all of it Obsidian knows without reading a file. */
function names(app: App): string[] {
  const out = new Set<string>(), cache = app.metadataCache;
  for (const f of app.vault.getMarkdownFiles()) {
    out.add(f.basename);
    const c = cache.getFileCache(f), also = (c?.frontmatter as { aliases?: unknown } | undefined)?.aliases;
    for (const a of Array.isArray(also) ? also : typeof also === 'string' ? also.split(',') : []) if (typeof a === 'string') out.add(a.trim());
    for (const h of c?.headings ?? []) for (const w of signed(h.heading)) out.add(w);
  }
  for (const all of Object.values(cache.unresolvedLinks ?? {})) for (const l of Object.keys(all)) out.add(l.split('/').pop()!);
  return [...out];
}
