/** A text quoted in a book: the reference beside it, its title from the list of abbreviations, its note (reading workflow, section 7). */
import { inert } from './inert.ts';
import { fill } from './note-make.ts';
import { linesOf, propertiesEnd } from './pdf-lines.ts';
import { yaml, type Props } from './reference.ts';
import { marginal } from './pdf-layers.ts';
import { ACCENT, accents, base, quote, type Span, type TextItem } from './pdf-text.ts';

/**
 * A place in a text. `chapter` is a number, or as printed where it is none (1.5), or '' where the text has none; `from` and
 * `to` are verses with their letters (295c), or whatever stands for them (514a, § 12); `from` is '' for a whole chapter.
 */
export interface Reference { short: string; chapter: number | string; from: string; to?: string; /** What stands between chapter and verse, if it is no full stop. */ sep?: string }

/** What stands before a number without being a text. */
const NONE = new Set(('p pp page pages s seite f ff fig figs figure abb table tab tabelle eq eqs equation ch chap chapter kap kapitel sec sect section no nos nr vol vols volume note notes n fn step version ver v part example box appendix '
  + 'theorem lemma proposition corollary definition remark study experiment model session lecture unit exercise question problem day week at am pm from to by on in the ca approx about until and or of et al '
  + 'jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december').split(' '));
/** Exodus has a chapter and a verse, an example has a number. */
const COLON_ONLY = new Set(['ex', 'app', 'prop', 'def']);
const TITLE = "((?:[1-4] ?)?\\p{L}[\\p{L}\\p{M}.'’ ]*?\\p{L}[\\p{M}.]*)", TO = '\\s*[–—-]\\s*';
const VERSE = new RegExp(`^\\s*${TITLE}(?:\\s*(\\d{1,3}(?:\\.\\d{1,3})?)|\\s+([IVXLC]+))([.:,])(\\d{1,4}[a-z]{0,4})(?![\\da-z]|[.:,]\\d)(?:${TO}((?:\\d{1,3}[.:,]){0,2}\\d{1,4}[a-z]{0,4}))?`, 'u');
/** The pages of the first printed Plato and Aristotle, which every edition gives. */
const PAGE = new RegExp(`^\\s*${TITLE}\\s+(\\d{1,4}[a-e]\\d{0,2})(?![\\p{L}\\d])(?:${TO}(\\d{0,4}[a-e]\\d{0,2}|\\d{1,2})(?![\\p{L}\\d]))?`, 'u');
const SIGN = /^\s*(\p{L}.{1,60}?),?\s+(§{1,2}\s*\d+[a-z]{0,2}(?:\s*[–—-]\s*\d+)?|(?:fols?|ff?)\.\s*\d+[rv](?:\s*[–—-]\s*\d*[rv])?)(?![\p{L}\d])/u;
const WHOLE = new RegExp(`^\\s*${TITLE}\\s+(\\d{1,3})\\s*$`, 'u');

function unroman(s: string): number {
  const n = [...s].map((c) => ({ I: 1, V: 5, X: 10, L: 50, C: 100 })[c]!).reduce((sum, v, i, all) => sum + (v < (all[i + 1] ?? 0) ? -v : v), 0);
  return roman(n) === s ? n : 0;
}
/** A PDF may put a space into an abbreviation: Ta Āl. */
const shortOf = (title: string): string => { const t = title.trim().replace(/\s+/g, ' '); return / /.test(t) && t.split(' ').every((w) => /^\p{L}[\p{L}\p{M}]{0,2}$/u.test(w)) ? t.replace(/ /g, '') : t; };
const isText = (title: string, sep = ''): boolean => { const w = title.trim().split(/\s+/).pop()!.replace(/\./g, '').toLowerCase(); return !NONE.has(w) && (sep === ':' || !COLON_ONLY.has(w)); };

/**
 * A text and a place in it, at the beginning of what is printed: KubMaTa 1.71–80, Rom 8:31–39, ĪPVV 1.5.14, Aeneid VI.126,
 * Republic 514a, BGB § 242. Null for pages, figures, years and times, and for everything it does not know: then you type.
 * `typed`: you say that it is a reference, so a single number will do: Ps 23.
 */
export function readReference(s: string, how: 'printed' | 'typed' = 'printed'): Reference | null {
  const t = s.normalize('NFC'), v = VERSE.exec(t);
  if (v) {
    const [, title, digits, letters, sep, from, last] = v, n = letters ? unroman(letters) : Number(digits), chapter = Number.isNaN(n) || digits?.includes('.') ? digits : n, head = `${digits ?? letters}${sep}`;
    if (!chapter || !isText(title, sep)) return null;
    const to = last?.startsWith(head) ? last.slice(head.length) : last;
    return { short: shortOf(title), chapter, from, ...(to ? { to } : {}), ...(sep === '.' ? {} : { sep }) };
  }
  const p = PAGE.exec(t);
  // 1994a is a year.
  if (p && isText(p[1]) && parseInt(p[2]) < 1463 && (p[3] || /^\d\d/.test(p[2]))) return { short: shortOf(p[1]), chapter: '', from: p[2], ...(p[3] ? { to: p[3] } : {}) };
  const g = SIGN.exec(t);
  if (g) return { short: shortOf(g[1]), chapter: '', from: g[2] };
  const w = how === 'typed' ? WHOLE.exec(t) : null;
  return w && isText(w[1]) ? { short: shortOf(w[1]), chapter: Number(w[2]), from: '' } : null;
}
/** A chapter as you typed it: a number, also a Roman one, or your words. */
export const chapterOf = (s: string): number | string => (/^0*[1-9]\d*$/.test(s) ? Number(s) : (/^[IVXLC]+$/.test(s) && unroman(s)) || s);
/** The place as it is written: 1.71–80. */
export const placeOf = (r: Reference): string => [String(r.chapter), r.to ? `${r.from}–${r.to}` : r.from].filter(Boolean).join(r.sep ?? '.');

/** In running text a number after a word is mostly no reference: only what can hardly be anything else. */
function certain(s: string): boolean {
  const r = readReference(s);
  if (!r || !/^(?:[1-4] ?)?\p{Lu}/u.test(r.short) || !/^(?:$|[,;])/.test(s.slice(end(s)).trimStart())) return false;
  if (r.chapter === '') return !/^\d/.test(r.from) || !!r.to || /^\d{3}/.test(r.from);
  if (r.sep) return Number(r.chapter) <= 150 && parseInt(r.from) < 300;
  return /\p{Ll}\p{M}*\p{Lu}|\.|\p{L}{5}/u.test(r.short);
}
/** Where the reference at the beginning ends. */
const end = (s: string): number => { const t = s.normalize('NFC'); return (VERSE.exec(t) ?? PAGE.exec(t) ?? SIGN.exec(t))?.[0].length ?? 0; };

/** A reference in brackets, at the end of the passage or right after it; '' if there is none. */
export function cited(items: TextItem[], r: Span): string {
  const spots: Span['from'][] = [];
  let text = '', stop = 0;
  for (let i = r.from.item; i < items.length && text.length < stop + 200; i++) {
    const s = items[i].str;
    if (i === r.to.item) stop = text.length + r.to.offset;
    else if (i < r.to.item) stop = text.length + s.length;
    text += s + (items[i].hasEOL ? ' ' : '');
    for (let offset = 0; spots.length < text.length; offset++) spots.push({ item: i, offset });
  }
  for (const m of text.matchAll(/[([]([^()[\]]{3,70})[)\]]/g)) {
    const from = m.index, to = from + m[0].length, between = from >= stop ? text.slice(stop, from) : to <= stop ? text.slice(to, stop) : '';
    if (!/^[\s\p{P}\d]{0,6}$/u.test(between)) continue;
    // As a quotation has it: an accent on its letter, a dot below it.
    const s = quote(items, { from: spots[from + 1], to: spots[to - 1] }, { dropRefs: false, hyphenated: () => false }).replace(/\s+/g, ' ').replace(/^\s*(?:cf\.?|see|e\.g\.,?|vgl\.?|siehe|voir)\s+/iu, '').trim();
    if (certain(s)) return s;
  }
  return '';
}

/** What the margin says beside the first line of the passage, and on the lines directly below it there. */
export function beside(items: TextItem[], r: Span): string {
  const first = items[r.from.item];
  if (!first) return '';
  const margin = marginal(items, first.h), down = items.filter((t, i) => margin[i] && t.str.trim()).sort((a, b) => base(a) - base(b));
  const chosen = new Set<TextItem>();
  let at = base(first), reach = first.h * 0.5;
  for (const t of down) {
    const d = base(t) - at;
    if (chosen.size ? d > t.h * 1.6 : Math.abs(d) > reach) continue;
    chosen.add(t); at = base(t); reach = t.h * 0.5;
  }
  // Read in the file's order, which keeps a dot below a letter after that letter. Each line ends where the next begins.
  // The space some files have before a loose accent is none within an abbreviation: TaĀlViv.
  const got = items.filter((t) => chosen.has(t)).map((t) => ({ ...t, hasEOL: false, str: t.str.replace(new RegExp(`(\\p{L}) (?=[${ACCENT}])`, 'gu'), '$1') }));
  for (let i = 1; i < got.length; i++) {
    const p = got[i - 1], t = got[i];
    if (Math.abs(base(t) - base(p)) > t.h * 0.6) p.hasEOL = true;
    else if (t.x > p.x + p.w + 1) t.str = ` ${t.str}`;
  }
  return got.length ? quote(got, { from: { item: 0, offset: 0 }, to: { item: got.length - 1, offset: got.at(-1)!.str.length } }, { dropRefs: false, hyphenated: () => false }).replace(/\s+/g, ' ') : '';
}

export function roman(n: number): string {
  let s = '';
  for (const [r, v] of [['M', 1000], ['CM', 900], ['D', 500], ['CD', 400], ['C', 100], ['XC', 90], ['L', 50], ['XL', 40], ['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]] as const) while (n >= v) { s += r; n -= v; }
  return s;
}

/** Letters without their accents. */
const plain = (s: string): string => s.normalize('NFD').replace(/[^\p{L}]/gu, '').replace(/ı/g, 'i');

/**
 * The titles that lists of abbreviations in these texts give for a short one, the shortest first: the abbreviation, then a
 * word with a capital and six letters or more that holds its letters in their order. A `u` may stand for an `o`. Capitals
 * only may be the first letters of as many words: NE, Nicomachean Ethics. What is no abbreviation is its own title.
 */
export function spellOut(short: string, pages: string[]): string[] {
  const letters = [...plain(short)], nth = /^[1-4](?= ?\p{L})/u.exec(short)?.[0] ?? '', first = nth ? `${nth} ` : '';
  if (!letters.length) return [];
  const abbreviation = new RegExp(`${letters.map((c) => (c === 'i' ? '[iı]' : /\p{Ll}/u.test(c) && !/\p{Lu}/u.test(short) ? `[${c}${c.toUpperCase()}]` : c)).join('\\p{M}*\\s*')}\\p{M}*\\.?\\s+${nth && `(?:${nth}\\s*)?`}(?=(\\p{Lu}[\\p{L}\\p{M}'’-]*))`, 'gu');
  const has = new RegExp(letters.map((c) => (/u/i.test(c) ? '[uo]' : c)).join('.*'), 'iu');
  const found = new Set<string>(), whole = new Set<string>(), initials = letters.length > 1 && letters.length < 6 && letters.every((c) => /\p{Lu}/u.test(c));
  for (const page of pages) {
    // A title broken at a line end is one word; TeX draws the dot below a letter as a full stop after it.
    const text = accents(page.replace(/(\p{L})-[ \t]*\n\s*(?=\p{Ll})/gu, '$1')).replace(/(\p{L})\.(?=\p{L})/gu, '$1\u0323').normalize('NFD');
    for (let m: RegExpExecArray | null; (m = abbreviation.exec(text));) {
      // Not inside a word: looked at here, for iOS below 16.4 cannot look behind.
      if (/[\p{L}\p{M}]/u.test([...text.slice(Math.max(0, m.index - 2), m.index)].pop() ?? '')) { abbreviation.lastIndex = m.index + (text.codePointAt(m.index)! > 0xffff ? 2 : 1); continue; }
      const word = m[1].replace(/[-'’]+$/, '');
      if (initials) { const t = byInitials(text.slice(m.index + m[0].length, m.index + 200), letters); if (t) whole.add(t.normalize('NFC')); }
      if (plain(word).length >= 6 && has.test(plain(word))) found.add(word.normalize('NFC'));
    }
  }
  if (whole.size || found.size) return [...whole, ...[...found].sort((a, b) => a.length - b.length)].map((t) => first + t);
  const words = short.slice(nth.length).trim().split(' ');
  return words.every((w) => /^(?:\p{Ll}[\p{Ll}\p{M}]*|\p{Lu}[\p{Ll}\p{M}\p{Lm}'’-]+)$/u.test(w)) && words.some((w) => plain(w).length > 4) ? [short] : [];
}

/** The words that begin with these letters, and the small ones between them. */
function byInitials(text: string, letters: string[]): string {
  const out: string[] = [];
  let k = 0;
  for (const w of text.match(/[\p{L}\p{M}'’-]+|[^\p{L}\p{M}\s'’-]/gu) ?? []) {
    if (plain(w)[0] === letters[k]) k++;
    else if (!k || !/^\p{Ll}{1,4}$/u.test(w)) return '';
    out.push(w);
    if (k === letters.length) return k === 1 ? '' : out.join(' ');
  }
  return '';
}

/** In a file name: what a text's place is called there. */
const slug = (s: string): string => s.replace(/:/g, '.').replace(/(?:[^\p{L}\p{M}\p{N}.§]|\.(?!\d))+/gu, '-').replace(/^-|-$/g, '');

/**
 * The note of a quoted passage: its file name without `.md`, and its text. The properties are those of your template, filled with
 * what is known; what you ask for there and is not known stays empty. Without a template, or if it holds a command, they are
 * those that are known. The ones that find the note again are always there.
 */
export function sourceNote(o: { title: string; book: string; ref: Reference; source: string; translation?: string; date: string }, callout: string, template?: string | null): { file: string; text: string } {
  const { chapter, from, to, short } = o.ref, verses = to ? `${from}-${to}` : from, place = placeOf(o.ref);
  const file = [o.title.toLowerCase(), typeof chapter === 'number' ? roman(chapter) : slug(chapter), slug(verses)].filter(Boolean).join('-').normalize('NFC').replace(/[\\/:*?"<>|#^[\]]/g, '').trim().replace(/\s+/g, '-');
  const names = [...new Set([`${o.title} ${place}`, `${short} ${place}`])];
  const known: Props = {
    title: names[0], created: o.date, aliases: names, book: `[[${o.book}]]`, ...(chapter === '' ? {} : { chapter }), ...(verses ? { verses } : {}), ...(o.translation ? { translation: o.translation } : {}), source: `[[${o.source}]]`,
  };
  const text = (template?.trim() ? fill(template, o.date, known, ['title', 'created', 'book', 'chapter', 'verses', 'source']) : null) ?? `---\n${yaml(known)}---\n`;
  const lines = linesOf(text), at = lines[propertiesEnd(lines) + 1]?.from ?? text.length, rest = text.slice(at).trim();
  return { file, text: `${text.slice(0, at).trimEnd()}\n${inert(callout)}\n${rest ? `\n${rest}\n` : ''}` };
}
