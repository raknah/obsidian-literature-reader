/** Which languages can be suggested on this device, and their words. Nothing is fetched: what is not here is said to be not here. */
import { getLanguage, Platform } from 'obsidian';
import { BUILT, dictionary, dictionaryText, dictionaryWords, IAST, meant, nameOf, offered, readings, together, unpacked, usual, woven, type Tongue } from '../core/tongues.ts';
import { PACKED } from '../core/suggest-words.ts';
import { cannot } from '../core/devices.ts';
import { systemHere } from '../shared/device.ts';
import { environment, files, paths, system } from '../shared/node.ts';
import { Speller } from './speller.ts';

/** Spelling without completion: it knows whether a word is right and not how one goes on. Seen on macOS 26, 2027-01-02. */
const MUTE = new Set(['ga', 'lt', 'sl']);

export class Tongues {
  readonly speller = new Speller();
  private known: Promise<Tongue[]> | null = null;
  /** All there are here. `again`: you may have installed one meanwhile. */
  here(again = false): Promise<Tongue[]> {
    if (again) this.known = null;
    return this.known ??= (async () => {
      const { codes, his } = await this.speller.start(), built: Tongue[] = BUILT.map((id) => ({ id, name: nameOf(id), built: true }));
      if (Speller.here() && !codes.length) this.known = null; // it did not answer: asked again the next time
      const of = offered(codes, his).filter((x) => !MUTE.has(x.id)).map((x): Tongue => ({ ...x, name: nameOf(x.id) })), dics = dictionaries();
      // A dictionary only where the system has nothing: it has base forms alone, and no order.
      return together(built, of, offered(Object.keys(dics)).filter((x) => !meant(x.id, of)).map((x): Tongue => ({ id: x.id, name: nameOf(x.id), file: dics[x.code] })));
    })();
  }
  /** The ones to suggest from: yours, as far as they are here, or the usual one; and those that are not here. */
  async chosen(his: readonly string[] | null, recording: string): Promise<{ on: Tongue[]; missing: string[] }> {
    const here = await this.here(), ids = his ?? usual(recording, spoken(), here), on: Tongue[] = [], missing: string[] = [];
    for (const id of ids) { const t = id === IAST ? here.find((x) => x.id === id) : meant(id, here); if (!t) missing.push(id); else if (!on.includes(t)) on.push(t); }
    return { on, missing: his ? missing : ids.length ? [] : [recording || spoken()].filter(Boolean) };
  }
  /** The words of one that are there all at once; those of the system are asked for at every letter. */
  async words(t: Tongue): Promise<string[]> {
    const own = t.built ? await unpacked(PACKED[t.id]) : [];
    if (!t.file) return own;
    const dic = files().readFileSync(t.file); let aff: Uint8Array | null = null;
    try { aff = files().readFileSync(t.file.replace(/\.dic$/, '.aff')); } catch { /* without it */ }
    return [...own, ...dictionaryWords(dictionaryText(dic, aff))];
  }
  /** What macOS has for a beginning, in all these languages; null where none of them is asked there. */
  ask(typed: string, on: readonly Tongue[]): Promise<string[]> | null {
    const q = on.flatMap((t) => (t.code ? [[t.code, readings(typed, t.id)] as [string, string[]]] : []));
    return q.length ? this.speller.ask(q).then((a) => woven(a.map(woven))) : null;
  }
  end(): void { this.known = null; this.speller.end(); }
}
/** What Obsidian speaks. */
const spoken = (): string => { try { return getLanguage(); } catch { return ''; } };

/** Where its words come from, for the settings. */
export function origin(t: Tongue): string {
  const from = [...(t.code ? ['the spelling of macOS'] : []), ...(t.built ? ['a list that comes with the reader'] : []), ...(t.file ? [`the dictionary ${t.file} (base forms only)`] : [])];
  return `Words from ${from.join(' and ')}.`;
}
/** Why there are no more. */
export function limits(): string {
  const no = cannot('words', systemHere());
  return no ? `${no}${Platform.isDesktop ? ' Dictionaries of LibreOffice or Hunspell on this computer are used too.' : ''}` : 'The words are those of macOS, of dictionaries of LibreOffice or Hunspell on this Mac, and a few lists that come with the reader.';
}

/** Dictionaries of other programs on this computer, by the code in their name. */
export function dictionaries(roots: string[] = Platform.isDesktop ? places() : []): Record<string, string> {
  const out: Record<string, string> = {};
  const look = (dir: string, deep: number): void => {
    let all; try { all = files().readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of all.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const at = paths().join(dir, e.name);
      if (e.isDirectory()) { if (deep && (deep > 1 || /^dict-|^myspell|^dicts$/.test(e.name))) look(at, deep - 1); continue; }
      const id = dictionary(e.name);
      if (id && !out[id] && files().existsSync(at.replace(/\.dic$/, '.aff'))) out[id] = at;
    }
  };
  for (const r of roots) look(r, 1);
  return out;
}
function places(): string[] {
  const { join } = paths(), home = system().homedir(), office = (dir: string): string => join(dir, 'share', 'extensions');
  if (Platform.isMacOS) return ['/Library/Spelling', join(home, 'Library/Spelling'), '/Applications/LibreOffice.app/Contents/Resources/extensions'];
  if (Platform.isWin) return [environment('ProgramFiles'), environment('ProgramFiles(x86)')].filter(Boolean).map((p) => office(join(p, 'LibreOffice')));
  // The last two: where a program in a Flatpak or a Snap sees the system's own folder.
  const share = ['/usr/share', '/usr/local/share', join(home, '.local/share'), '/run/host/usr/share', '/var/lib/snapd/hostfs/usr/share'].flatMap((s) => [join(s, 'hunspell'), join(s, 'myspell'), join(s, 'myspell/dicts')]);
  return [...share, office('/usr/lib/libreoffice'), office('/usr/lib64/libreoffice')];
}
