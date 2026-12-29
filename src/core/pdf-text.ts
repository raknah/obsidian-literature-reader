/** The text of a PDF page as PDF.js hands it out. */

/** One run of text; points, origin at the top left. An item's number is its place among all of them, empty ones counted. */
export interface TextItem { str: string; hasEOL: boolean; x: number; y: number; w: number; h: number; /** Its font; only good for telling two apart. */ f?: string; /** On a scan: how sure the word is, 0 to 100. */ sure?: number; /** In a book: counted, so that places hold, but not shown. */ unseen?: true }

/** What PDF.js calls an item, as far as it is used; its marked-content entries have no `str` and are not counted. */
export interface RawItem { str?: string; hasEOL?: boolean; transform?: number[]; width?: number; fontName?: string }

/** `view` is the transform of the page's viewport at scale 1, so that a rotated page comes out upright. */
export function toItems(raw: RawItem[], view: number[]): TextItem[] {
  const r = (v: number): number => Math.round(v * 100) / 100;
  return raw.filter((i) => i.str !== undefined).map((i) => {
    const [a, b, c, d, e, f] = i.transform ?? [0, 0, 0, 0, 0, 0], [A, B, C, D, E, F] = view;
    const h = Math.hypot(A * c + C * d, B * c + D * d), base = B * e + D * f + F;
    return { str: i.str!, hasEOL: !!i.hasEOL, x: r(A * e + C * f + E), y: r(base - h * 0.8), w: r((i.width ?? 0) * (a || b ? 1 : 0)), h: r(h), ...(i.fontName ? { f: i.fontName } : {}) };
  });
}

export interface Spot { item: number; offset: number }
/** From the first character to after the last. */
export interface Span { from: Spot; to: Spot }

const LETTER = /[\p{L}\p{M}\p{N}]/u;
/** Accents that a PDF holds as characters of their own, and what they are on a letter. */
const LOOSE: Record<string, string> = { '¯': '\u0304', '´': '\u0301', '˙': '\u0307', '¨': '\u0308', '`': '\u0300', 'ˆ': '\u0302', '˜': '\u0303', '˘': '\u0306', 'ˇ': '\u030c', '˚': '\u030a' };
export const ACCENT = Object.keys(LOOSE).join('');
/** Inside a word: letters, digits, loose accents, and an apostrophe or hyphen between letters. */
const inWord = (s: string, i: number): boolean => {
  const c = s[i];
  if (c === undefined) return false;
  if (LETTER.test(c) || ACCENT.includes(c)) return true;
  return /['’\-‐‑]/.test(c) && LETTER.test(s[i - 1] ?? '') && LETTER.test(s[i + 1] ?? '');
};

export const base = (t: TextItem): number => t.y + t.h * 0.8;
const near = (items: TextItem[], i: number, step: 1 | -1): number => { let k = i + step; while (items[k] && !items[k].str.trim()) k += step; return k; };
/** Does a new line start after this item? PDF.js also marks an end of line where a raised number ends. */
export function breaks(items: TextItem[], i: number): boolean {
  if (!items[i].hasEOL) return false;
  const a = items[i].str.trim() ? i : near(items, i, -1), b = near(items, i, 1);
  if (!items[a] || !items[b]) return true;
  return Math.abs(base(items[b]) - base(items[a])) > 0.6 * Math.max(items[a].h, items[b].h) || items[b].x < items[a].x;
}

const UNIT = /(?:^|[\d\s/·])(?:[munpckMGk]?m|[mµμnkp]?g|[mµμndc]?[lL]|[mµμn]?mol|m?s|min|h|Hz|sr)$/;
/** A raised, smaller number: +1 when it points to a reference, -1 when it belongs to a number, unit or symbol, 0 otherwise. */
export function raised(items: TextItem[], i: number): 1 | -1 | 0 {
  const t = items[i], s = t.str.trim();
  if (!/^[\d+−–,\s-]*\d[\d+−–,\s-]*$/.test(s)) return 0;
  const p = near(items, i, -1), n = near(items, i, 1);
  let prev = items[p];
  // A run like "19", ",", "24" is judged by the text in front of all of it.
  let k = p;
  while (prev && prev.h <= t.h * 1.05 && /^[\d,–\s-]+$/.test(prev.str) && Math.abs(base(prev) - base(t)) < t.h * 0.3) { k = near(items, k, -1); prev = items[k]; }
  const full = prev && prev.h > t.h ? prev : items[n];
  if (!full || t.h >= full.h * 0.82 || base(t) > base(full) - full.h * 0.12) return 0;
  if (!prev || full !== prev) return 0;
  const before = prev.str.trimEnd();
  if (/[−+]/.test(s) || /\d$/.test(before) || UNIT.test(before) || /(?:^|[^\p{L}\p{M}])\p{L}$/u.test(before)) return -1;
  return 1;
}
const UP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '−': '⁻' };

/** The span grown to whole words, over a hyphen at a line end too. */
export function snap(items: TextItem[], r: Span): Span {
  const from = { ...r.from }, to = { ...r.to };
  const str = (i: number): string => items[i]?.str ?? '';
  // Starting on the space in front of a word means the word.
  while (from.item < to.item || (from.item === to.item && from.offset < to.offset)) {
    if (from.offset < str(from.item).length && /\S/.test(str(from.item)[from.offset])) break;
    if (from.offset + 1 < str(from.item).length) from.offset++; else if (from.item < to.item) { from.item++; from.offset = 0; } else break;
  }
  while (to.item > from.item && !str(to.item).slice(0, to.offset).trim()) { to.item--; to.offset = str(to.item).length; }
  if (inWord(str(from.item), from.offset)) for (;;) {
    while (from.offset > 0 && inWord(str(from.item), from.offset - 1)) from.offset--;
    if (from.offset > 0) break;
    const p = items[from.item - 1] && !str(from.item - 1) ? from.item - 2 : from.item - 1, s = str(p);
    if (!s || raised(items, from.item) || raised(items, p)) break;
    const cut = breaks(items, p) || breaks(items, from.item - 1);
    if (cut ? !/\p{L}[-‐\u00ad]$/u.test(s) : !inWord(s, s.length - 1)) break;
    from.item = p; from.offset = cut ? s.length - 1 : s.length;
  }
  if (to.offset > 0 && inWord(str(to.item), to.offset - 1)) for (;;) {
    while (to.offset < str(to.item).length && inWord(str(to.item), to.offset)) to.offset++;
    const s = str(to.item), hyphen = /\p{L}[-‐\u00ad]$/u.test(s) && to.offset >= s.length - 1;
    if (to.offset < s.length && !hyphen) break;
    const n = str(to.item + 1) ? to.item + 1 : to.item + 2;
    if (!str(n)) break;
    const cut = breaks(items, to.item) || breaks(items, n - 1);
    if (raised(items, n) || raised(items, to.item) || (cut ? !hyphen : hyphen) || !inWord(str(n), 0)) break;
    to.item = n; to.offset = 1;
  }
  return { from, to };
}

export interface QuoteOptions { dropRefs: boolean; hyphenated: (word: string) => boolean; /** Whether two halves at a line end, without a hyphen between them, are one word. */ divided?: (a: string, b: string) => boolean; /** The spaces of lines that were set tight. */ spaces?: { within(word: string): string | null; between(a: string, b: string): boolean } }

/** What you would have typed: whole words, accents on their letters, no line breaks. Paragraphs are an empty line. */
export function quote(items: TextItem[], r: Span, o: QuoteOptions): string {
  let out = '', dropped = false;
  let lineX = 0, last: TextItem | null = null; // where the present line starts, and the item before
  let level = 0; // the line the letters stand on: a dot below, and what the file writes on after it, lie lower
  for (let i = r.from.item; i <= r.to.item && i < items.length; i++) {
    const t = items[i], a = i === r.from.item ? r.from.offset : 0, b = i === r.to.item ? r.to.offset : t.str.length;
    let s = t.str.slice(a, b);
    if (s.trim()) {
      const up = raised(items, i);
      if (up === 1 && o.dropRefs) { out = out.replace(/[ \t]+$/, ''); dropped = true; continue; }
      if (up) { out = out.replace(/[ \t]+$/, ''); s = s.trim().replace(/[\d+−]/g, (c) => UP[c] ?? c); }
      // TeX draws the dot below a letter as a full stop, moved back and down.
      const dot = last && s.startsWith('.') && t.x < last.x + last.w - t.h * 0.15 && base(t) > level + t.h * 0.1 && base(t) < level + t.h * 0.6 && /\p{L}$/u.test(out);
      if (dot) s = '\u0323' + s.slice(1).replace(/^ +/, ''); else level = base(t);
      if (dropped && /^[\p{L}\p{N}([“"‘]/u.test(s)) out += ' ';
      dropped = false;
      // On one line, with less between than PDF.js takes for a space.
      if (last && !dot && !up && o.spaces && /\S$/.test(out) && t.x - last.x - last.w >= t.h * 0.07 && Math.abs(base(t) - base(last)) < t.h * 0.1 && o.spaces.between(out, s)) out += ' ';
      if (out.endsWith('\n') || !last) {
        const p = near(items, i, -1), indent = last && t.x > lineX + t.h * 0.7 && t.x < lineX + t.h * 4 && t.y > last.y && base(t) - base(last) < t.h * 3;
        if (indent && i > r.from.item && items[p] && /[.?!:)”"’\]]\s*$/.test(out)) out = out.replace(/\s*$/, '\n\n');
        lineX = t.x;
      }
      last = t;
    }
    out += s;
    if (i < r.to.item && breaks(items, i) && !out.endsWith('\n')) out += '\n';
    else if (i < r.to.item && t.hasEOL && !breaks(items, i)) { const n = items[near(items, i, 1)]; if (n && last && n.x > last.x + last.w + n.h * 0.2) out += ' '; }
  }
  return tidy(out, o);
}

function tidy(raw: string, { hyphenated, divided, spaces }: QuoteOptions): string {
  let s = accents(raw).replace(/[ﬀ-ﬆ]/g, (c) => c.normalize('NFKD')).replace(/[^\t\n -~\u0080-\u{10ffff}]/gu, '');
  s = s.replace(/\u00ad[ \t]*\n[ \t]*/g, '').replace(/\u00ad/g, '');
  s = s.replace(/([\p{L}\p{M}\p{N}'’-]*[\p{L}\p{M}])[-‐][ \t]*\n[ \t]*([\p{L}\p{M}\p{N}]+)/gu, (_m, a: string, b: string) =>
    /^[\p{Lu}\p{N}]/u.test(b) || [...a.split(/[-'’]/).pop()!].length === 1 || hyphenated(`${a}-${b}`) ? `${a}-${b}` : a + b);
  // Some files have a space after every hyphen; before "and" it is meant: pre- and postsynaptic.
  s = s.replace(/([\p{L}[(])([-‐]) +(?!(?:and|or|nor|to|und|oder|bis|et|ou|og|och|e|o|y|και|ή)(?![\p{L}\p{M}]))(?=\p{L})/gu, '$1$2');
  // Some scans were given their text without the hyphens at the line ends.
  if (divided) s = s.replace(/([\p{L}\p{M}]+)[ \t]*\n[ \t]*(\p{Ll}[\p{L}\p{M}]*)/gu, (m, a: string, b: string) => (divided(a, b) ? a + b : m));
  s = s.replace(/([\d\p{L}])([–—-])[ \t]*\n[ \t]*/gu, '$1$2');
  if (spaces) s = s.replace(/[\p{L}\p{M}\p{N}]\S*[\p{L}\p{M}\p{N}]/gu, (w) => spaces.within(w) ?? w);
  return s.split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').replace(/([’”"'\p{L}\p{N}]) \)/gu, '$1)').trim()).filter(Boolean).join('\n\n');
}

/** Loose accents put back on the letter that follows them. */
export function accents(s: string): string {
  return s.replace(new RegExp(`([${ACCENT}])[ \\n]*([\\p{L}ı])`, 'gu'), (m, a: string, l: string) => {
    const c = ((l === 'ı' ? 'i' : l) + LOOSE[a]).normalize('NFC');
    return [...c].length === 1 ? c : m;
  }).normalize('NFC');
}

const SYMBOL = /[^\t-\u{10ffff}]|[\u00a1-\u00a9\u00ab-\u00b4\u00b6-\u00b9\u00bb-\u00bf\u02b0-\u02ff\u2020-\u2022\u2030\u20a0-\u20bf\u2200-\u22ff\ue000-\uf8ff\ufffd]/u;
/**
 * Whether a font's letters come out as letters. Fewer than 15 words in 100 may have a symbol between their letters:
 * established on the five PDFs, where ordinary pages reach 6.6 and the Devanagari ones 28 and more.
 */
export function readable(text: string): boolean {
  const words = accents(text).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return /[\p{L}\p{N}]/u.test(text);
  return words.filter((w) => SYMBOL.test(w) && /\p{L}.*\p{L}/u.test(w)).length / words.length < 0.15;
}

/** The words of a document, counted where they stand whole: inside a line. */
export class Vocabulary {
  private n = new Map<string, number>();
  add(items: TextItem[]): void {
    let line: string[] = [], text = '';
    const end = (): void => {
      line = text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
      for (const w of line.slice(1, -1)) this.n.set(w, (this.n.get(w) ?? 0) + 1);
      text = '';
    };
    items.forEach((t, i) => { text += t.str; if (breaks(items, i)) end(); else if (t.hasEOL) text += ' '; });
    end();
  }
  /** Whether a line ended inside a word: written whole elsewhere, while one of the halves is no word here. */
  divided = (a: string, b: string): boolean => {
    const has = (w: string): number => this.n.get(w.toLowerCase()) ?? 0;
    return has(a + b) >= 2 && !(has(a) && has(b));
  };
  /** Whether two words stand without a space between them: the document has both, and the two together not more often; or one of them is common, and the other long and new. */
  apart(a: string, b: string): boolean {
    const has = (w: string): number => this.n.get(w.toLowerCase()) ?? 0, least = Math.min(has(a), has(b));
    if (least > 0) return has(a + b) <= least;
    const [rare, often] = has(a) ? [b, a] : [a, b];
    return !has(a + b) && has(often) >= 20 && often.length > 1 && [...rare].length >= 4;
  }
  /**
   * Whether a line of a scan's own text is no text at all, as when a verse in Devanagari was read as Latin: hardly a word
   * of it stands anywhere else, and capitals stand where no word has them. Only for pages whose text lies unseen over a scan, once the
   * whole document has been counted: a line of gene names in a paper looks the same.
   */
  nonsense(line: string): boolean {
    const words = line.normalize('NFC').match(/[\p{L}\p{M}]{2,}/gu) ?? [];
    if (words.length < 2 || words.filter((w) => (this.n.get(w.toLowerCase()) ?? 0) >= 2).length / words.length >= 0.4) return false;
    const names = new Set(Array.from(line.matchAll(/(\p{Lu}{2,})(?:-\p{Lu}+)*[,.]|^(\p{Lu}{2,}):/gu), (m) => m[1] ?? m[2])), caps = words.filter((w) => /^\p{Lu}{2,}$/u.test(w));
    return words.some((w) => /\p{Ll}\p{Lu}|^\p{Lu}{2,}\p{Ll}/u.test(w) && !/^(?:Mc|Mac|De|La|Le|Van)\p{Lu}\p{Ll}/u.test(w)) || (caps.some((w) => !names.has(w)) && caps.length < words.length);
  }
}

/** The lines a passage touches, each whole. */
export function linesIn(items: TextItem[], r: Span): string[] {
  const out: string[] = [];
  let text = '', touched = false;
  items.forEach((t, i) => {
    text += t.str; touched ||= i >= r.from.item && i <= r.to.item;
    if (!t.hasEOL && !breaks(items, i) && i < items.length - 1) return;
    if (touched && text.trim()) out.push(text.trim());
    text = ''; touched = false;
  });
  return out;
}
