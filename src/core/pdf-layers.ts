/** What the author says and what the author quotes: a quotation is smaller than the text of its page and set in (reading workflow, section 4). */
import { base, breaks, quote, type QuoteOptions, type Span, type TextItem } from './pdf-text.ts';

export interface Run { range: Span; quoted: boolean }
/** One page of a passage. */
export interface Part { items: TextItem[]; runs: Run[] }

const right = (t: TextItem): number => t.x + t.w;
/** Items much smaller than text of this size and clear of its columns: what a book prints in its margin. What goes on from a word of the text, as the end of a wider line or a raised number, is not. */
export function marginal(items: TextItem[], size: number): boolean[] {
  const text = items.filter((t) => t.str.trim() && t.h >= size - 0.3), x0 = Math.min(...text.map((t) => t.x)), x1 = Math.max(...text.map(right));
  const out = items.map((t) => t.h < size * 0.85 && (t.x >= x1 || right(t) <= x0)), words = items.map((_t, i) => i).filter((i) => items[i].str.trim());
  const joins = (a: TextItem, b: TextItem): boolean => Math.abs(base(a) - base(b)) < size * 0.6 && Math.max(a.x, b.x) - Math.min(right(a), right(b)) < size * 0.5;
  // From each word of the text to its neighbours, and on from those.
  for (const at = words.filter((i) => !out[i]); at.length;) { const i = at.pop()!; for (const k of words) if (out[k] && joins(items[i], items[k])) { out[k] = false; at.push(k); } }
  return out;
}

/** A printed line: its first and last item, and what of it is read. */
interface Line { from: number; to: number; of: TextItem[] }
function lines(items: TextItem[]): Line[] {
  const out: Line[] = [];
  let from = 0;
  for (let i = 0; i < items.length; i++) {
    if (i < items.length - 1 && !breaks(items, i)) continue;
    const of = items.slice(from, i + 1).filter((t) => t.str.trim());
    if (of.length) out.push({ from, to: i, of });
    from = i + 1;
  }
  return out;
}
/** The size most of its letters have. */
function sizeOf(of: TextItem[]): number {
  const n = new Map<number, number>();
  for (const t of of) n.set(t.h, (n.get(t.h) ?? 0) + t.str.replace(/\s/g, '').length);
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
}
const count = (of: TextItem[]): number => of.reduce((n, t) => n + t.str.replace(/\s/g, '').length, 0);
const LIST = /^(?:\d{1,3}[.)](?!\d)|•)/, NOTE = /^(?:\d{1,3}(?![.,]?\d)|[*†‡§])/, CAPTION = /^(?:fig(?:ure|\.)?|table|tab\.)\s*\d/i, HEAD = /^(?:\d+|[ivxlc]+)\s|\s(?:\d+|[ivxlc]+)$/;
/** Fewer words of three letters or more than this are a formula or a word of a figure. */
const WORDS = 4;

/** A page looked at: the size of its text, and which lines are quoted; null where a line is too short or all margin to say. */
interface Look { all: Line[]; kind: (boolean | null)[]; body: number; margin: boolean[] }
/** Null if the page has no text to compare with. While you select, a page is asked again with every move. */
function look(items: TextItem[]): Look | null {
  if (!seen.has(items)) seen.set(items, judge(items));
  return seen.get(items)!;
}
const seen = new WeakMap<TextItem[], Look | null>();
function judge(items: TextItem[]): Look | null {
  // On a scan the sizes are measured from the picture: too rough for this.
  if (items.some((t) => t.sure !== undefined)) return null;
  const all = lines(items), long = all.filter((l) => count(l.of) > 3);
  // Sizes less than 0.3 points apart are one.
  const sizes: number[] = [];
  for (const s of [...new Set(long.map((l) => sizeOf(l.of)))].sort((a, b) => b - a)) if (!sizes.length || sizes.at(-1)! - s >= 0.3) sizes.push(s);
  const rows = long.map((l) => {
    const h = sizeOf(l.of);
    return { l, size: sizes.filter((s) => s >= h).at(-1)!, width: Math.max(...l.of.map(right)) - Math.min(...l.of.map((t) => t.x)), y: base(l.of[0]) };
  });
  const of = (s: number): typeof rows => rows.filter((r) => r.size === s);
  const widest = Math.max(0, ...sizes.filter((s) => of(s).length > 2).flatMap((s) => of(s).map((r) => r.width)));
  // Text runs on: two headings larger than it, far apart, are not the body.
  const runsOn = (s: number): boolean => rows.some((r, i) => i > 0 && r.size === s && rows[i - 1].size === s && r.y > rows[i - 1].y && r.y - rows[i - 1].y < s * 2.2);
  const body = sizes.find((s) => runsOn(s) && of(s).some((r) => r.width > widest * 0.85));
  if (body === undefined) return null;
  const margin = marginal(items, body), out = new Set(items.filter((_t, i) => margin[i])), text = (l: Line): TextItem[] => l.of.filter((t) => !out.has(t));
  const left = Math.min(...of(body).flatMap((r) => text(r.l).slice(0, 1).map((t) => t.x)));
  const words = (l: Line): string => l.of.map((i) => i.str).join('').trim();
  const kind = all.map((l) => {
    const t = text(l);
    if (count(t) <= 3) return null;
    // A margin note is set smaller than its line. What stands out to the side in the line's own size belongs to it, as in a running foot.
    const h = sizeOf(t), whole = l.of.some((i) => out.has(i) && i.h >= h - 0.3) ? l.of : t;
    const size = sizes.filter((s) => s >= h).at(-1) ?? h, set = whole[0].x - left;
    return size < body * 0.97 && set > body * 0.7 && set < body * 6 && !LIST.test(whole.map((i) => i.str).join('').trim());
  });
  // Only what touches the text of the page: a footnote may set in its first line, or a quotation of its own.
  const long_ = all.map((_l, i) => i).filter((i) => kind[i] !== null), isText = (i: number | undefined): boolean => i !== undefined && !kind[i] && sizeOf(text(all[i])) >= body * 0.97;
  for (let a = 0; a < long_.length; a++) {
    if (!kind[long_[a]]) continue;
    let b = a;
    while (kind[long_[b + 1]]) b++;
    const first = words(all[long_[a]]), few = (long_.slice(a, b + 1).map((i) => words(all[i])).join(' ').match(/[\p{L}\p{M}]{3,}/gu) ?? []).length < WORDS, head = a === 0 && b === 0 && HEAD.test(first), note = NOTE.test(first) && !long_.slice(b + 1).some(isText);
    if (few || head || note || CAPTION.test(first) || !(isText(long_[a - 1]) || isText(long_[b + 1]))) for (let k = a; k <= b; k++) kind[long_[k]] = false;
    a = b;
  }
  return { all, kind, body, margin };
}

/** The text of a page with what it quotes, item by item, without margin, footnotes and heads; and the sizes both are set in. */
export interface Flow { body: number; sizes: number[]; text: boolean[] }
export function flow(items: TextItem[]): Flow | null {
  const p = look(items);
  if (!p) return null;
  const text = items.map((t, i) => Math.abs(t.h - p.body) < 0.4 && !p.margin[i]), sizes = [p.body];
  p.all.forEach((l, n) => {
    if (!p.kind[n]) return;
    for (let i = l.from; i <= l.to; i++) if (items[i].str.trim() && !p.margin[i]) text[i] = true;
    sizes.push(sizeOf(l.of.filter((t) => !p.margin[items.indexOf(t)])));
  });
  return { body: p.body, sizes: [...new Set(sizes)], text };
}

/** Letters of a note in the margin: fewer are a piece of a formula or figure, more a text of its own. */
const REFERENCE = [3, 80];
/** What stands in the margin between the words of a passage: a reference beside its line, not part of it. At either end you took it on purpose. */
export function noted(items: TextItem[], r: Span): Set<number> {
  const p = look(items), got = new Set<number>();
  if (!p) return got;
  let run: number[] = [], begun = false;
  for (let i = r.from.item; i <= r.to.item && i < items.length; i++) {
    if (!items[i].str.trim()) continue;
    if (p.margin[i]) { run.push(i); continue; }
    const n = count(run.map((k) => items[k]));
    if (begun && n >= REFERENCE[0] && n <= REFERENCE[1]) for (const k of run) got.add(k);
    run = []; begun = true;
  }
  return got;
}

/** The words of a passage that are coloured on the page: without what stands in the margin beside its lines. */
export function shownWords<W extends { item: number }>(items: TextItem[], words: W[], r: Span): W[] {
  const out = noted(items, r);
  return out.size ? words.filter((w) => !out.has(w.item)) : words;
}

/** The passage cut into stretches of whole lines of one kind; one stretch if the page does not say. */
export function runs(items: TextItem[], r: Span): Run[] {
  const p = look(items), out: Run[] = [];
  if (!p) return [{ range: r, quoted: false }];
  const { all, kind } = p;
  // A line that does not say goes with the one before it, at the start with the one after.
  let last = kind.find((k) => k !== null) ?? false;
  const filled = kind.map((k) => (last = k ?? last));
  all.forEach((l, i) => {
    if (l.to < r.from.item || l.from > r.to.item) return;
    const run = out.at(-1);
    if (run && run.quoted === filled[i]) return;
    if (run) run.range.to = { item: l.from - 1, offset: items[l.from - 1].str.length };
    out.push({ range: { from: run ? { item: l.from, offset: 0 } : r.from, to: r.to }, quoted: filled[i] });
  });
  return out.length ? out : [{ range: r, quoted: false }];
}

/** Which of its printed lines the author quotes, in words; null if none. */
export function whichLines(parts: Part[]): string | null {
  const said: boolean[] = [];
  for (const { items, runs: of } of parts) {
    if (!of.length) continue;
    const out = noted(items, { from: of[0].range.from, to: of.at(-1)!.range.to });
    for (const { range: r, quoted } of of) for (const l of lines(items)) {
      if (l.to >= r.from.item && l.from <= r.to.item && items.some((t, i) => i >= Math.max(l.from, r.from.item) && i <= Math.min(l.to, r.to.item) && t.str.trim() && !out.has(i))) said.push(quoted);
    }
  }
  if (!said.includes(true)) return null;
  if (!said.includes(false)) return 'all of it';
  const at: string[] = [];
  for (let a = 0; a < said.length; a++) if (said[a]) { let b = a; while (said[b + 1]) b++; at.push(a === b ? `${a + 1}` : `${a + 1} to ${b + 1}`); a = b; }
  return `${at.length === 1 && !at[0].includes(' ') ? 'line' : 'lines'} ${at.join(' and ')} of ${said.length}`;
}

/** The quote of a passage over its pages, and which of its paragraphs the author quotes. */
export function layered(parts: Part[], o: QuoteOptions): { quote: string; quoted: number[] } {
  const stretches: { text: string; quoted: boolean }[] = [];
  for (const { items, runs: of } of parts) {
    const out = of.length ? noted(items, { from: of[0].range.from, to: of.at(-1)!.range.to }) : new Set<number>(), left = out.size ? items.map((t, i) => (out.has(i) ? { ...t, str: '' } : t)) : items;
    for (const r of of) {
      const t = quote(left, r.range, o), p = stretches.at(-1);
      if (!t) continue;
      if (p && p.quoted === r.quoted) p.text = join(p.text, t, o.hyphenated);
      else stretches.push({ text: t, quoted: r.quoted });
    }
  }
  const quoted: number[] = [];
  let n = 0;
  for (const s of stretches) for (let i = s.text.split('\n\n').length; i; i--, n++) if (s.quoted) quoted.push(n);
  return { quote: stretches.map((s) => s.text).join('\n\n'), quoted };
}

/** A word divided at the page break is one word again. */
function join(s: string, t: string, hyphenated: (word: string) => boolean): string {
  const cut = /([\p{L}\p{M}'’-]*[\p{L}\p{M}])[-‐]$/u.exec(s), next = /^[\p{L}\p{M}\p{N}]+/u.exec(t);
  if (cut && next && /^\p{Ll}/u.test(t) && !hyphenated(`${cut[1]}-${next[0]}`)) return s.slice(0, -1) + t;
  return cut ? s + t : `${s} ${t}`;
}
