/**
 * Words to suggest while you correct a transcript. Plain letters find a word with signs, in every language: *ecole*
 * finds *école*, *uber* and *ueber* *über*, *lodz* *łódź*, *sakti* and *shakti* *śakti*. What you have written yourself comes first, then the words of this recording, the names
 * of your notes, and the lists of the languages you have chosen. Pure: no Obsidian.
 */

/** Where a word comes from; the smaller, the sooner it is suggested. */
export const MINE = 0, SAID = 1, NOTES = 2, LISTS = 3;

const IAST = /[āīūṛṝḷḹṃṁḥṅñṭḍṇśṣ]/i;
/** Letters that are no plain one with a sign on it, and what is typed for them. */
const LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ŧ: 't', ŋ: 'n', ĸ: 'k', ς: 'σ', '’': "'" }, LETTERS_ = new RegExp(`[${Object.keys(LETTERS).join('')}]`, 'g');
/** The other way to type some letters, in whichever language they stand: *ueber*, *Aarhus*, *Koebenhavn*. */
const PAIRS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', å: 'aa', ø: 'oe' };
/** Without signs and capitals, in every script. Only signs on a letter go: the vowels of Devanagari are marks too, and are the word. */
export const fold = (s: string): string => s.toLowerCase().replace(LETTERS_, (c) => LETTERS[c]).normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05c7\u064b-\u065f\u0670]+/g, '').normalize('NFC');
/** Sanskrit as people spell it without signs, made alike: *shakti*, *chakra*, *Krishna*, *swadhisthana*, *sanskara*, *pooja*. Only for comparing. */
export const loose = (s: string): string => fold(s).replace(/sh|ś/g, 's').replace(/([bcdgjkpt])h/g, '$1').replace(/w/g, 'v').replace(/m/g, 'n').replace(/(^|[^aeiou])ri/g, '$1r').replace(/oo/g, 'u').replace(/ee/g, 'i').replace(/(.)\1/g, '$1');
/** What is typed to find a word, besides the plain letters. */
function others(w: string, sanskrit: boolean): string[] {
  const out: string[] = [], l = w.normalize('NFC').toLowerCase();
  if (/[äöüåø]/.test(l)) out.push(fold(l.replace(/[äöüåø]/g, (c) => PAIRS[c])));
  if (sanskrit || IAST.test(l)) out.push(`~${loose(l)}`);
  return out;
}

interface Entry { word: string; key: string; tier: number; order: number }
export interface Suggestion { /** What it stands in place of, in the letters of the field. */ from: number; to: number; word: string }

const LETTER = /[\p{L}\p{M}\p{N}'’·\u200c\u200d-]/u, NAME = /^[\p{L}\p{M}\p{N}'’·\u200c\u200d. -]+$/u;
/** As long as the lists of the plugin: a shorter one has its words spread over this length, so that none pushes another aside. */
const SPREAD = 6000;
/** Letters you have typed, before anything is suggested. */
export const LEAST = 2;

export class Suggester {
  /** By the first two letters of a key. */
  private at = new Map<string, { key: string; e: Entry }[]>();
  private has = new Map<string, Entry>();
  get size(): number { return this.has.size; }

  /** Words of one kind, the likeliest first. A word that is there already stays where it is likelier. `sanskrit`: found as people spell it, also where it has no sign. */
  add(words: readonly string[], tier: number, sanskrit = false): void {
    const wide = tier === LISTS ? Math.max(1, SPREAD / Math.max(1, words.length)) : 1;
    for (let i = 0; i < words.length; i++) this.one(words[i], tier, i * wide, sanskrit);
  }
  /** Of a long list a part, from a place in it. */
  some(words: readonly string[], from: number, to: number, sanskrit = false): void {
    const wide = Math.max(1, SPREAD / Math.max(1, words.length));
    for (let i = from; i < Math.min(to, words.length); i++) this.one(words[i], LISTS, i * wide, sanskrit);
  }
  /** What you have just written is likeliest of all. */
  mine(words: readonly string[]): void { for (const w of words) this.one(w, MINE, -(++this.turn)); }
  private turn = 0;
  private one(raw: string, tier: number, order: number, sanskrit = false): void {
    const word = raw.normalize('NFC').trim();
    if (word.length < LEAST || word.length > 60 || !NAME.test(word)) return;
    const was = this.has.get(word);
    if (was) { if (tier < was.tier || (tier === was.tier && order < was.order)) { was.tier = tier; was.order = order; } return; }
    const key = fold(word), e: Entry = { word, key, tier, order };
    this.has.set(word, e);
    for (const k of new Set([key, ...others(word, sanskrit)])) { const b = k.slice(0, k[0] === '~' ? 3 : 2), list = this.at.get(b); if (list) list.push({ key: k, e }); else this.at.set(b, [{ key: k, e }]); }
  }

  /**
   * For the word the caret is at the end of. A name of several words is found from the first of them on. `given`: words another
   * source has for it, the likeliest first; they stand with those of the lists, and are not kept.
   */
  find(text: string, caret: number, most = 5, given: readonly string[] = []): Suggestion[] {
    const from = begins(text, caret);
    if (from === null) return [];
    const out: Suggestion[] = [], starts = [from], cut = after(text, from, caret);
    for (let k = from, n = 0; n < 3; n++) { const m = /[\p{L}\p{M}\p{N}'’.-]+ $/u.exec(text.slice(0, k)); if (!m) break; k = m.index; starts.unshift(k); }
    // *l'âme* is not in a list, *âme* is.
    if (cut !== null) starts.push(cut);
    const extra = given.flatMap((w, order): Entry[] => { const word = w.normalize('NFC'); return NAME.test(word) && !word.includes(' ') ? [{ word, key: fold(word), tier: LISTS, order }] : []; });
    for (const s of starts) for (const word of this.look(text.slice(s, caret), s < from, extra)) { const o = { from: s, to: caret, word: capital(text.slice(s, caret), word) }; if (out.length < most && text.slice(s, caret).normalize('NFC') !== o.word && !out.some((x) => x.word === o.word)) out.push(o); }
    return out;
  }
  /** `names`: only what has several words. */
  private look(raw: string, names: boolean, extra: readonly Entry[]): string[] {
    const typed = raw.normalize('NFC'), key = fold(typed), like = key.length > 2 && !names ? `~${loose(typed)}` : '', signs = key !== typed.toLowerCase();
    const sets = new Map<string, { best: number[]; all: Entry[] }>();
    const take = (k: string, near: boolean): void => {
      if (k.length < LEAST + (near ? 1 : 0)) return;
      for (const { key: full, e } of near ? this.at.get(k.slice(0, 3)) ?? [] : [...this.at.get(k.slice(0, 2)) ?? [], ...extra.flatMap((e) => [e.key, ...others(e.word, false)].map((key) => ({ key, e })))]) {
        if (!full.startsWith(k) || e.word === typed || names !== e.word.includes(' ') && names) continue;
        // You have typed a sign yourself: then only what has it too.
        if (signs && !e.word.toLowerCase().startsWith(typed.toLowerCase())) continue;
        const whole = full === k && e.word.toLowerCase() !== typed.toLowerCase(), worth = [whole ? 0 : 1, near ? 1 : 0, e.tier, e.order], s = sets.get(e.key);
        if (!s) { sets.set(e.key, { best: worth, all: [e] }); continue; }
        if (less(worth, s.best)) s.best = worth;
        // *Psychology* is only the title of a note: the word as it is written in a sentence does for both.
        const same = s.all.findIndex((x) => x.word === e.word || (x.tier === NOTES || e.tier === NOTES) && x.word.toLowerCase() === e.word.toLowerCase());
        if (same < 0) s.all.push(e); else if (s.all[same].tier === NOTES && e.tier !== NOTES) s.all[same] = e;
      }
    };
    take(key, false);
    if (like) take(like, true);
    // What differs only in its signs stands together, the one with signs first: the other you can type.
    const rich = (e: Entry): number => (e.word.toLowerCase() === e.key ? 1 : 0);
    const found = [...sets.values()].sort((a, b) => (less(a.best, b.best) ? -1 : 1)).flatMap((s) => s.all.sort((a, b) => a.tier === MINE || b.tier === MINE ? a.tier - b.tier || a.order - b.order : rich(a) - rich(b) || a.tier - b.tier || a.order - b.order).slice(0, ALIKE));
    // Titles of several words may not take the whole list: more letters bring them.
    let long = 0;
    const late = found.filter((e) => !names && e.word.includes(' ') && ++long > TITLES);
    return [...found.filter((e) => !late.includes(e)), ...late].slice(0, 8).map((e) => e.word);
  }
}
/** So many words that differ only in their signs: Vietnamese has more of them than that. */
const ALIKE = 3;
/** So many names of several words before the single words of the languages. */
const TITLES = 2;
/** Where the word begins that the caret is at the end of. Inside a word you mend a letter, and nothing is laid over that: null. */
function begins(text: string, caret: number): number | null {
  if (LETTER.test(text.charAt(caret))) return null;
  let from = caret;
  while (from > 0 && LETTER.test(text[from - 1])) from--;
  while (from < caret && /['’-]/.test(text[from])) from++;
  return caret === from ? null : from;
}
/** What follows a short word with an apostrophe, as in *l'âme* and *dell'anima*. */
function after(text: string, from: number, caret: number): number | null { const m = /^\p{L}{1,6}['’](?=[\p{L}\p{M}]{2})/u.exec(text.slice(from, caret)); return m && from + m[0].length; }
/** What you type just now, to ask another source for: null if nothing is to be suggested. */
export function asked(text: string, caret: number): string | null {
  const from = begins(text, caret), w = from === null ? '' : text.slice(after(text, from, caret) ?? from, caret).normalize('NFC');
  return w.length >= LEAST && /^[\p{L}\p{M}]/u.test(w) ? w : null;
}
function less(a: number[], b: number[]): boolean { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; }
/** You have begun with a capital: so does the word. One that has its own keeps it. */
const capital = (typed: string, word: string): string => (/^\p{Lu}/u.test(typed) ? word.charAt(0).toUpperCase() + word.slice(1) : word);

/** The words of a recording, the commonest first; in small letters, unless it is never said so within a sentence. */
export function wordsOf(said: readonly string[]): string[] {
  const all = new Map<string, { n: number; small: boolean; mid: string }>();
  let begins = true;
  for (const raw of said) {
    const w = raw.trim().normalize('NFC').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
    if (w.length >= LEAST && /\p{L}/u.test(w)) {
      const k = w.toLowerCase(), e = all.get(k) ?? { n: 0, small: false, mid: '' };
      e.n++; if (w === k) e.small = true; else if (!begins) e.mid = w; all.set(k, e);
    }
    begins = /[.?!…]["'”’)\]]*$/.test(raw.trim());
  }
  return [...all].sort((a, b) => b[1].n - a[1].n).map(([k, e]) => (e.small ? k : e.mid || k.charAt(0).toUpperCase() + k.slice(1)));
}
/** What the names of your notes give: each whole, and of its words those that are names or have signs. */
export function namesOf(titles: readonly string[]): string[] {
  const whole = new Set<string>(), parts = new Set<string>();
  for (const t of titles) {
    const n = t.normalize('NFC').replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!NAME.test(n) || n.length > 50 || /^[\d. -]+$/.test(n)) continue;
    const w = n.split(' ');
    if (w.length <= 4) whole.add(n);
    if (w.length > 1) for (const x of w) { const c = x.replace(/^['’.-]+|['’.-]+$/g, ''); if (c.length > 2 && (/^\p{Lu}\p{Ll}/u.test(c) || fold(c) !== c.toLowerCase())) parts.add(c); }
  }
  return [...new Set([...whole, ...parts])];
}
/** Words of a text of yours that have signs or are not in Latin letters, in whichever language: the ones that are hard to type. */
export const signed = (text: string): string[] => (/[^\x00-\x7f]/.test(text) ? [...new Set(text.normalize('NFC').match(/\p{L}[\p{L}\p{M}\u200c\u200d'’-]*[\p{L}\p{M}]/gu) ?? [])].filter((w) => fold(w) !== w.toLowerCase() || /[^\p{Script=Latin}\p{M}'’-]/u.test(w)) : []);
/** A list of yours: a word a line; what follows a tab is not read, and neither is a line with #. */
export const listed = (text: string): string[] => text.replace(/^\uFEFF/, '').split(/\r?\n/).flatMap((l) => { const w = l.split('\t')[0].replace(/^\s*[-*]\s+/, '').trim(); return /\p{L}/u.test(w) && !w.startsWith('#') ? [w] : []; });
