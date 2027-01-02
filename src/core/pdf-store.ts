/** Where a highlight is kept in its literature note: under # Highlights, in the order of the book. */
import { findCallouts, findPassages, removeCallout, type Change, type IsPdf } from './pdf-callout.ts';
import { parseLink, type PdfLink } from './pdf-link.ts';
import { eolOf, fences, isBlank, linesOf, propertiesEnd, type Line } from './pdf-lines.ts';
import { inert } from './inert.ts';
import { targetsIn } from './note-props.ts';
import { sameName } from './note-make.ts';
import { endOfText, HEADING, insertAt, RULE, STORE, TOP } from './pdf-place.ts';

/** The line of the heading, or -1, and the line after the section's last. */
function section(lines: Line[]): { head: number; end: number } {
  const props = propertiesEnd(lines), closed = fences(lines, props + 1), free = (i: number): boolean => i > props && !closed.some(([a, b]) => i >= a && i <= b);
  const head = lines.findIndex((l, i) => STORE.test(l.text) && free(i)), next = lines.findIndex((l, i) => i > head && TOP.test(l.text) && free(i));
  return { head, end: head < 0 || next < 0 ? lines.length : next };
}

/** The line your highlights begin at, counted from 0; -1 without one. */
export const headLine = (note: string): number => section(linesOf(note)).head;

/** The section as places in the note, if highlights are kept there: the rule above its heading, the heading, what comes after it; and how many there are. */
export function keptIn(note: string): { rule: number | null; head: number; end: number; count: number } | null {
  if (!/^ {0,3}#\s+Highlights/im.test(note)) return null;
  const lines = linesOf(note), { head, end } = section(lines);
  if (head < 0) return null;
  const from = lines[head].from, to = lines[end]?.from ?? note.length, count = findPassages(note).filter((f) => f.from > from && f.from < to).length;
  let up = head - 1;
  while (up > 0 && isBlank(lines[up])) up--;
  return count ? { rule: up > propertiesEnd(lines) && RULE.test(lines[up].text) && isBlank(lines[up - 1]) ? lines[up].from : null, head: from, end: to, count } : null;
}

/** Below zero if `a` stands earlier in the book. A selection and a box on one page cannot be compared: those stay as they came. */
export function order(a: PdfLink, b: PdfLink): number {
  if (a.page !== b.page) return a.page - b.page;
  if (a.range && b.range) return a.range.from.item - b.range.from.item || a.range.from.offset - b.range.from.offset;
  // Boxes are measured from the bottom of the page.
  if (a.rect && b.rect) return Math.max(b.rect[1], b.rect[3]) - Math.max(a.rect[1], a.rect[3]) || a.rect[0] - b.rect[0];
  return 0;
}

/** `made`: the heading is new. What stands above the section is never touched. */
export function storeAt(note: string, isPdf: IsPdf, callout: string, at: PdfLink): { change: Change; made: boolean } {
  const lines = linesOf(note), eol = eolOf(note), text = callout.replace(/\n/g, eol), { head, end } = section(lines), put = (from: number, insert: string): Change => ({ from, to: from, insert });
  if (head < 0) return { change: put(note.length, opening(lines, eol) + text + eol), made: true };
  const stop = lines[end]?.from ?? note.length + 1, later = findCallouts(note, isPdf).find((f) => f.from > lines[head].to && f.from < stop && order(at, f.links[0]) < 0);
  // Directly before the one that comes later: what you wrote below the one before stays with that.
  if (later) return { change: put(later.from, (isBlank(lines[lines.findIndex((l) => l.from === later.from) - 1]) ? '' : eol) + text + eol + eol), made: false };
  let last = end - 1;
  const up = (): void => { while (last > head && isBlank(lines[last])) last--; };
  up();
  if (end < lines.length && last > head && RULE.test(lines[last].text) && isBlank(lines[last - 1])) { last--; up(); }
  return { change: put(lines[last].to, eol + eol + text + (isBlank(lines[last + 1]) ? '' : eol)), made: false };
}

function opening(lines: Line[], eol: string): string {
  const props = propertiesEnd(lines);
  let last = lines.length - 1;
  while (last >= 0 && isBlank(lines[last])) last--;
  const gap = last < 0 ? '' : lines.at(-1)!.text && last < lines.length - 1 ? eol : eol.repeat(Math.max(0, 2 - (lines.length - 1 - last)));
  // At the very top a rule would open the properties, and a second one below a rule says nothing.
  const rule = last > props && !(RULE.test(lines[last].text) && isBlank(lines[last - 1]));
  return `${gap}${rule ? `---${eol}${eol}` : ''}# Highlights${eol}${eol}`;
}

// ---- the index above it: second-level headings are chapters, those below them your notes

const LINK = /\[\[([^\][|]+)(?:\|([^\][]*))?\]\]/g;
const last = (path: string): string => path.split('#')[0].split('/').pop()!;
/** The headings of your text, by their words, and the line your text ends at. */
interface Heading { at: number; level: number; text: string; links: string[]; /** The same links with their folders. */ to: string[] }
export function headings(lines: Line[]): { all: Heading[]; end: number; props: number } {
  const props = propertiesEnd(lines), closed = fences(lines, props + 1), end = endOfText(lines, props, closed);
  const all = lines.flatMap((l, at) => {
    const m = at > props && at <= end && HEADING.test(l.text) && !closed.some(([a, b]) => at >= a && at <= b) ? /^ {0,3}(#{1,6})\s*(.*?)(?:\s+#+)?\s*$/.exec(l.text) : null;
    return m ? [{ at, level: m[1].length, text: m[2].replace(LINK, (_, to: string, says?: string) => says ?? last(to)).replace(/\s+/g, ' ').trim(), links: [...m[2].matchAll(LINK)].map((x) => last(x[1])), to: targetsIn(m[2]) }] : [];
  });
  return { all, end, props };
}
export const chapters = (note: string): string[] => [...new Set(headings(linesOf(note)).all.filter((h) => h.level === 2 && h.text).map((h) => h.text))];

const one = (s: string): string => inert(s.replace(/\s+/g, ' ').trim());
/** `### [[file|title]]` as the last under its chapter; without one, above the first. `later`: the chapters that come after it in the book. Null: a heading leads there already. */
export function addToIndex(note: string, chapter: string, file: string, title: string, later: string[] = []): Change | null {
  const { all } = headings(linesOf(note));
  if (all.some((h) => h.links.some((l) => sameName(l, last(file))))) return null;
  const says = one(title.replace(/[[\]|]/g, '')), line = `### [[${file}${says && says !== file ? `|${says}` : ''}]]`;
  return under(note, one(chapter), line, later, 2);
}
/** Your words about a passage: below the heading of its chapter, after what stands there and before the first note. '': before the first chapter. Null, none known: the last there is. */
export function addComment(note: string, chapter: string | null, later: string[], text: string): Change {
  const all = chapters(note), name = one(chapter ?? all.at(-1) ?? '');
  return name || all.length ? under(note, name, text.replace(/\n/g, eolOf(note)), later, 6) : insertAt(note, null, text).change;
}
const NUMBER = /^(?:(?:chapter|part|section|book|lecture)\s+)?(?:\d+(?:\.\d+)*|(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*[.:)–—•·|-]+\s*|\s+)/i;
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
/** Of these only a name before it or a sign behind it makes a number: *Two Cultures* and *I Am a Strange Loop* are titles, and so are *One-Dimensional Man* and *3-D Printing*. */
const LOOSE = /^(?:[ivxlc]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+|-)$/i;
/** The number a heading begins with, as it is written. `loose`: the rule from before 2027-01-02, by which those were numbers too. */
function lead(heading: string, loose = false): string { const m = NUMBER.exec(heading)?.[0] ?? ''; return !loose && (LOOSE.test(m) || (/^\d[\d.]*-$/.test(m) && /^\p{L}/u.test(heading.slice(m.length)))) ? '' : m; }
/** A heading without its number, and the number: 3 for `III • The Conquest`, `3. The Conquest` or `Chapter Three: The Conquest`. */
export function numberedAs(heading: string, loose = false): { number: string | number | null; title: string } {
  const m = lead(heading, loose), rest = m && heading.slice(m.length).trim();
  if (!rest) return { number: null, title: heading.trim() };
  const said = m.replace(/^(?:chapter|part|section|book|lecture)\s+/i, '').replace(/[\s.:)–—•·|-]+$/, '').toLowerCase(), word = WORDS.indexOf(said) + 1;
  if (word || /^\d+$/.test(said)) return { number: word || Number(said), title: rest };
  if (/^\d/.test(said)) return { number: said, title: rest };
  return { number: [...said].map((c) => ROMAN[c]).reduce((n, v, i, all) => n + (v < (all[i + 1] ?? 0) ? -v : v), 0), title: rest };
}
/** The heading of a chapter: of this name, else the only one that differs just in how its number is written, or where one of the two has none. What stood in the index by the loose rule is still found by it. */
function chapterOf(all: Heading[], name: string): Heading | undefined {
  const mine = all.filter((h) => h.level === 2), alike = (loose: boolean): Heading[] => {
    const bare = (s: string): string => s.slice(lead(s, loose).length).replace(/[\s.:]+$/, ''), number = (s: string): string | number | null => numberedAs(s, loose).number;
    return mine.filter((h) => (number(h.text) === null || number(name) === null || number(h.text) === number(name)) && sameName(bare(h.text), bare(name)));
  };
  const same = mine.find((h) => sameName(h.text, name)), now = same ? [same] : alike(false), one = now.length ? now : alike(true);
  return one.length === 1 ? one[0] : undefined;
}
/** The chapter whose heading links to the note of this name, by the headings of the note as they are written. Its title is what the link shows, or what the heading says. */
export function chapterLinked(heads: string[], file: string): { number: string | number | null; title: string } | null {
  for (const h of heads) {
    const m = [...h.matchAll(LINK)].find((l) => sameName(last(l[1]), last(file)));
    if (!m) continue;
    const all = numberedAs(h.replace(LINK, (_, to: string, says?: string) => says ?? last(to)).replace(/\s+/g, ' ').trim());
    return { number: all.number, title: all.title };
  }
  return null;
}
/** The heading of a chapter: the note it links to, if any. Null: there is no such heading. */
export function chapterHead(note: string, chapter: string): { text: string; link: string | null } | null {
  const h = chapterOf(headings(linesOf(note)).all, one(chapter));
  return h ? { text: h.text, link: h.links[0] ?? null } : null;
}
/** The heading of a chapter leads to its note; one that is not there yet comes where the chapter belongs. Null: it leads somewhere already. */
export function linkChapter(note: string, chapter: string, file: string, later: string[] = []): Change | null {
  const name = one(chapter), lines = linesOf(note), h = chapterOf(headings(lines).all, name), link = (text: string): string => {
    const { title } = numberedAs(text), says = one(title.replace(/[[\]|]/g, '')), before = text.slice(0, text.length - title.length);
    return `${before}[[${file}${says && says !== file ? `|${says}` : ''}]]`;
  };
  if (h?.links.length) return null;
  if (!h) { const c = under(note, name, '', later, 2); return { ...c, insert: c.insert.replace(`## ${name}`, () => `## ${link(name)}`) }; }
  const line = lines[h.at], m = /^( {0,3}#{1,6}\s+)(.*?)(\s+#+)?\s*$/.exec(line.text)!;
  return { from: line.from + m[1].length, to: line.from + m[1].length + m[2].length, insert: link(m[2]) };
}
/** `line` as the last of a chapter, above the next heading of this level or a higher one. A new chapter goes before the first that comes later in the book, else after the last. */
function under(note: string, name: string, line: string, later: string[], level: number): Change {
  const lines = linesOf(note), eol = eolOf(note), { all, end, props } = headings(lines), own = name ? chapterOf(all, name) : undefined;
  const after = own || !name ? [] : later.map((l) => chapterOf(all, one(l))), next = own ? all.find((h) => h.at > own.at && h.level <= level) : all.find((h) => h.level === 2 && (!name || after.includes(h)));
  let at = next ? next.at - 1 : end;
  const up = (): void => { while (at > Math.max(props, 0) && isBlank(lines[at])) at--; };
  up();
  // A rule of yours before the next chapter stays before it.
  if (next && RULE.test(lines[at].text) && at > props && isBlank(lines[at - 1])) { at--; up(); }
  const put = name && !own ? `## ${name}${line && `${eol}${eol}${line}`}` : line, first = isBlank(lines[at]) || at < 0;
  if (first) return { from: 0, to: 0, insert: put + eol + (note.trim() ? eol : '') };
  return { from: lines[at].to, to: lines[at].to, insert: eol + eol + put + (isBlank(lines[at + 1]) ? '' : eol) };
}

/** Where in the index something about a passage goes. `chapter` as in `addComment`; null: the PDF has no list, and the index says it by `page` (`chapterFor`). `later`: the chapters that come after it in the book. `used`: the one you used last. */
export interface Place { chapter: string | null; later: string[]; page?: number; used?: string }
/** Without a list in the PDF: the chapter whose comments and highlights lead to the pages around this one; after all of them, the heading below, which you have just written. If no chapter leads anywhere: the one used last, else the last. */
export function chapterFor(note: string, isPdf: IsPdf, { chapter, page = 0, used = '' }: Place): string | null {
  if (chapter !== null) return chapter;
  const lines = linesOf(note), { all, end } = headings(lines), mine = all.filter((h) => h.level === 2 && h.text);
  const parts = mine.map((h, i) => {
    const said = note.slice(lines[h.at].from, lines[(mine[i + 1]?.at ?? end + 1) - 1].to), pages = [...said.matchAll(LINK)].flatMap((m) => { const l = parseLink(m[1]); return l && isPdf(l.path) ? [l.page] : []; });
    return { name: h.text, from: Math.min(...pages), to: Math.max(...pages), known: pages.length > 0 };
  });
  const known = parts.filter((p) => p.known);
  if (!known.length) return (chapterOf(all, one(used)) ?? mine.at(-1))?.text ?? null;
  const at = known.filter((p) => p.from <= page).at(-1) ?? known[0], next = parts[parts.indexOf(at) + 1];
  return next && !next.known && page > at.to ? next.name : at.name;
}
/** A chapter with nothing in it, away again. Null: there is something, or no such chapter. */
export function emptyChapter(note: string, chapter: string): Change | null {
  const lines = linesOf(note), { all, end } = headings(lines), i = all.findIndex((h) => h.level === 2 && sameName(h.text, one(chapter))), at = all[i]?.at;
  return i < 0 || lines.slice(at + 1, all[i + 1]?.at ?? end + 1).some((l) => !isBlank(l)) || (all[i + 1]?.level ?? 0) > 2 ? null : removeCallout(note, lines[at]);
}
/** The chapters after this one in the PDF's own list. */
export function laterThan(outline: Parameters<typeof listed>[0], chapter: string): string[] {
  const all = listed(outline).map((o) => o.title.replace(/\s+/g, ' ').trim()), at = all.findIndex((t) => sameName(t, chapter));
  return at < 0 ? [] : all.slice(at + 1);
}

/** The chapter of the PDF's own list that a page is in. Where the whole book is one entry, its parts are the chapters. */
export function chapterAt(outline: { title: string; depth: number; page: number }[], page: number): string | null { return listed(outline).filter((o) => o.page <= page).at(-1)?.title.replace(/\s+/g, ' ').trim() || null; }
export function listed(outline: { title: string; depth: number; page: number }[]): { title: string; page: number }[] {
  const real = outline.filter((o) => o.title.trim() && !/^\s*(Fig|Extended Data|Table)/i.test(o.title)), top = real.filter((o) => o.depth === 0);
  return top.length === 1 && real.some((o) => o.depth === 1) ? real.filter((o) => o.depth === 1) : top;
}

/** Folds as Obsidian keeps them: lines counted from 0, and how many lines the note had. */
export interface Folds { folds: { from: number; to: number }[]; lines: number }

/** The folds of a note after a change: a new section is folded, a folded one covers what was added, one that was taken out is gone. Null: nothing to say. */
export function foldsAfter(was: Folds | null, before: string, after: string, r: { change: Change; made: boolean }): Folds | null {
  const old = linesOf(before), now = linesOf(after), more = now.length - old.length, folds = was?.lines === old.length ? was.folds : [];
  if (!folds.length && !r.made) return null;
  const s = section(now), whole = { from: s.head, to: s.end - 1 }, mine = r.made ? -1 : section(old).head, at = r.change.from;
  const gone = (l: { from: number; to: number }): boolean => l.from >= at && l.to <= r.change.to && r.change.to > at;
  const moved = folds.filter((f) => old[f.from] && !gone(old[f.from])).map((f) => (f.from === mine ? whole
    : { from: f.from + (old[f.from].from >= at && f.from ? more : 0), to: f.to + ((old[f.to]?.to ?? Infinity) > at ? more : 0) }));
  return { folds: r.made ? [...moved, whole] : moved, lines: now.length };
}
