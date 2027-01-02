/**
 * The languages that words are suggested from: which there are here, which one is meant when nobody has chosen, and what
 * plain letters may stand for. Every language has the name that the web gives it, such as *fr*, *pt-BR*, *sa-Latn*. Pure: no Obsidian.
 */
import { fold } from './suggest.ts';

/** Where its words are: in the plugin; in the spelling of macOS, under `code`; in a dictionary of another program, the file `file`. */
export interface Tongue { id: string; name: string; built?: true; code?: string; file?: string }

/** Comes with the plugin: no system has it. */
export const IAST = 'sa-Latn';
export const BUILT = ['en', 'de', IAST] as const;
const lang = (id: string): string => id.split('-')[0];
/** *pt_BR* and *pt-br* are *pt-BR*; null for what names no language. */
export function idOf(code: string): string | null { try { return Intl.getCanonicalLocales(code.trim().replaceAll('_', '-'))[0] ?? null; } catch { return null; } }
export function nameOf(id: string): string {
  if (id === IAST) return 'Sanskrit in Latin letters (IAST)';
  // macOS has it, and Obsidian's browser no name for it.
  if (id === 'ars') return 'Najdi Arabic';
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(id) ?? id; } catch { return id; }
}

/**
 * Codes as a system gives them, each language once: of *en, en_GB, en_AU* only *en*, in the spelling you use; of *pt_BR, pt_PT* both, since
 * there is no *pt* that would be neither. `yours`: the codes you have chosen in your system, the first before the others.
 */
export function offered(codes: readonly string[], his: readonly string[] = []): { id: string; code: string }[] {
  const all = codes.flatMap((code) => { const id = idOf(code); return id ? [{ id, code }] : []; }), own = his.flatMap((c) => idOf(c) ?? []);
  const plain = new Set(all.filter((x) => !x.id.includes('-')).map((x) => x.id)), out: { id: string; code: string }[] = [];
  for (const x of all) {
    if (!plain.has(lang(x.id))) { out.push(x); continue; }
    if (x.id.includes('-')) continue;
    const mine = own.find((o) => lang(o) === x.id && all.some((a) => a.id === o));
    out.push({ id: x.id, code: all.find((a) => a.id === mine)?.code ?? x.code });
  }
  return out;
}
/** Everything there is here, by name. */
export function together(...kinds: Tongue[][]): Tongue[] {
  const all = new Map<string, Tongue>();
  for (const t of kinds.flat()) all.set(t.id, { ...t, ...all.get(t.id) });
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
/** The one that is meant by a language, as *en* by *en-US*, and the other way round; Sanskrit in Latin letters only by its own name. */
export function meant<T extends { id: string }>(id: string, here: readonly T[]): T | null {
  const is = idOf(id);
  if (!is) return null;
  const near = here.filter((t) => t.id !== IAST || is === IAST);
  return near.find((t) => t.id === is) ?? near.find((t) => t.id === lang(is)) ?? near.find((t) => lang(t.id) === lang(is)) ?? null;
}
/** Nobody has chosen: the language of the recording, if there are words for it here; else the one Obsidian speaks; else none. */
export function usual(recording: string, app: string, here: readonly Tongue[]): string[] { const t = (recording && meant(recording, here)) || (app && meant(app, here)); return t ? [t.id] : []; }

/**
 * Letters that are letters of their own in a language, so that its spelling does not find them by the plain one, and how they are typed
 * without it. What macOS 26 finds by itself (é by e, ñ by n, ż by z, ş by s) is not here; seen with each of these, 2027-01-02.
 */
const OWN: Record<string, [string, string][]> = {
  de: [['ae', 'ä'], ['oe', 'ö'], ['ue', 'ü'], ['a', 'ä'], ['o', 'ö'], ['u', 'ü']],
  sv: [['a', 'ä'], ['a', 'å'], ['o', 'ö'], ['ae', 'ä'], ['oe', 'ö'], ['aa', 'å']], fi: [['a', 'ä'], ['o', 'ö'], ['ae', 'ä'], ['oe', 'ö']],
  da: [['o', 'ø'], ['ae', 'æ'], ['a', 'å'], ['oe', 'ø'], ['aa', 'å']], is: [['th', 'þ'], ['d', 'ð'], ['ae', 'æ'], ['o', 'ö']],
  pl: [['l', 'ł']], tr: [['i', 'ı']], fr: [['oe', 'œ']],
};
OWN.nb = OWN.nn = OWN.no = OWN.da;
/** So many questions for one word. */
const MANY = 14;
/** What you may mean by what you have typed in a language: that itself first, then with one letter of its own, then with two, and so on. */
export function readings(typed: string, id: string): string[] {
  const out = [typed.toLowerCase()], own = OWN[lang(id)] ?? [];
  for (let i = 0, from = [0]; i < out.length && out.length < MANY; i++) for (const [plain, letter] of own) for (let at = out[i].indexOf(plain, from[i]); at >= 0 && out.length < MANY; at = out[i].indexOf(plain, at + 1)) {
    const w = out[i].slice(0, at) + letter + out[i].slice(at + plain.length);
    if (!out.includes(w)) { out.push(w); from[out.length - 1] = at + 1; }
  }
  // Every *i* of a Turkish word at once: it has all of one kind more often than not.
  if (lang(id) === 'tr') { const w = out[0].replaceAll('i', 'ı'); if (!out.includes(w)) out.push(w); }
  // A name is known only with its capital.
  if (/^\p{Lu}/u.test(typed)) out.push(typed);
  return out;
}
/** Several answers as one: the first of each, then the second of each. */
export function woven(all: readonly (readonly string[])[]): string[] {
  const out = new Set<string>();
  for (let i = 0; i < Math.max(0, ...all.map((a) => a.length)); i++) for (const a of all) if (a[i]) out.add(a[i]);
  return [...out];
}

/** The language of a dictionary as LibreOffice and Hunspell name them: *fr.dic*, *pt_BR.dic*, *de_DE_frami.dic*. Null for other files, as those that divide words. */
export function dictionary(path: string): string | null {
  const m = /^([a-z]{2,3})(?:[_-]([A-Z][a-z]{3}))?(?:[_-]([A-Z]{2}))?(?:[_-].*)?\.dic$/.exec(path.split(/[\\/]/).pop()!);
  return m && idOf([m[1], m[2], m[3]].filter(Boolean).join('-'));
}
/** The bytes of a dictionary as text. Its `.aff` names the letters; without one they are those of Unicode, or else the old ones of western Europe. */
export function dictionaryText(dic: ArrayBuffer | Uint8Array, aff?: ArrayBuffer | Uint8Array | null): string {
  const set = aff && /^\s*SET\s+(\S+)/m.exec(new TextDecoder('latin1').decode(aff))?.[1], name = set?.replace(/^ISO8859-/i, 'iso-8859-').replace(/^microsoft-cp/i, 'windows-');
  for (const as of [name, 'utf-8']) if (as) try { return new TextDecoder(as, { fatal: as === 'utf-8' }).decode(dic); } catch { /* not these */ }
  return new TextDecoder('windows-1252').decode(dic);
}
/** Its words in their base forms, without the rules behind the slash. They are in the order of the alphabet: the short ones are likelier. */
export function dictionaryWords(text: string): string[] {
  const all = new Set<string>();
  for (const l of text.replace(/^\uFEFF?\d+[^\n]*\n/, '').split('\n')) { const w = l.replaceAll('\\/', '\0').split(/[\t\r/]| (?=[a-z]{2}:)/)[0].replaceAll('\0', '/').trim(); if (w && !/^[#\d]/.test(w) && /\p{L}/u.test(w)) all.add(w.normalize('NFC')); }
  return [...all].sort((a, b) => a.length - b.length);
}
/** Whether a word has letters that plain typing does not have. */
export const hasSigns = (w: string): boolean => fold(w) !== w.normalize('NFC').toLowerCase();

/** A list as it lies in the plugin: packed, and each word without the letters it shares with the one before. */
export async function unpacked(packed: string): Promise<string[]> {
  const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)), text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  let was = '';
  return text.split(' ').map((w) => (was = was.slice(0, Number(w[0])) + w.slice(1)));
}
