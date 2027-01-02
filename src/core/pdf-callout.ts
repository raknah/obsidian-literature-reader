/** A highlight in a note: the callout, in the form PDF++ writes. Everything here gives changes; nothing is written. */
import { formatLink, parseLink, type PdfLink } from './pdf-link.ts';
import { eolOf, fences, isBlank, linesOf, propertiesEnd } from './pdf-lines.ts';

export interface Capture {
  color: string; label: string; concepts: string[]; links: PdfLink[]; quote: string; picture?: string;
  /** Paragraphs of `quote`, counted from 0, that the author quotes: they stand one step further in. */
  quoted?: number[];
  /** Of one that stands in a note: its lines there without the rule, your own marks in them too. A copy is made of these, as long as they say what the rest here does. */
  body?: string;
}
/** One found in a note, from its first to after its last character. */
export interface Found extends Capture { from: number; to: number }
export interface Change { from: number; to: number; insert: string }
/** Whether a link's path leads to the PDF in question; Obsidian decides that. */
export type IsPdf = (linkpath: string) => boolean;

export function writeCallout(c: Capture): string {
  const head = [`> [!hl${c.color ? `|${c.color}` : ''}] \`${c.label}\``, ...c.concepts.map((x) => `[[${x}]]`), ...c.links.map((l) => `[[${formatLink(l)}|↗]]`)].join(' ');
  if (c.body && same(c, bodyOf(c.body))) return [head, ...c.body.split('\n').map((l) => (l.trim() ? `> ${l}` : '>'))].join('\n');
  // A line of verse ends in two spaces: Markdown shows the next one below it, whatever Obsidian is set to do with line ends.
  const body = c.picture ? [`> ![[${c.picture}]]`] : c.quote.split(/\n{2,}/).map((p, i) => p.split('\n').map((l) => `${c.quoted?.includes(i) ? '> > ' : '> '}${escape(l)}`).join('  \n'));
  return [head, body.join('\n>\n')].join('\n');
}

/** One line. Nothing in a quote may be read as formatting, a link, a tag or a formula. */
function escape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/[*`$]/g, '\\$&').replace(/~~|==|%%/g, '\\$&').replace(/\[\[/g, '\\[\\[').replace(/\](?=\()/g, '\\]')
    .replace(/_/g, (u, i: number, all: string) => (/[\p{L}\p{N}_]/u.test([...all.slice(Math.max(0, i - 2), i)].pop() ?? '') && /^[\p{L}\p{N}_]/u.test(all.slice(i + 1, i + 3)) ? u : '\\_')).replace(/<(?=[A-Za-z/!])/g, '\\<').replace(/(^|\s)#(?=[^\s#\d]|\d+[^\s\d.,;:)])/g, '$1\\#').replace(/ \^(?=[\w-]+$)/, ' \\^')
    .replace(/^(\d+)([.)])(?= |$)/, '$1\\$2').replace(/^([-+>]|#+(?= )|=(?=\s*$))/, '\\$1');
}

const HEAD = /^( {0,3}> ?)\[!hl(?:\|([^\]]*))?\]([+-]?)/i;
const LINK = /!?\[\[([^\][]+?)\]\]/g;
/** Links in a title that lead to no PDF: your tags. */
const tagsIn = (head: string): { name: string; from: number; to: number }[] =>
  [...head.matchAll(LINK)].map((l) => ({ name: l[1].split('|')[0], from: l.index, to: l.index + l[0].length })).filter((t) => !/\.(?:pdf|epub|tape)(#|$)/i.test(t.name));

/** What the lines of one say. */
export function bodyOf(body: string): Pick<Capture, 'quote' | 'quoted' | 'picture'> {
  const picture = /!\[\[([^\][|]+)/.exec(body)?.[1];
  return { ...unquote(body.split('\n')), ...(picture ? { picture } : {}) };
}
const same = (...of: Pick<Capture, 'quote' | 'quoted' | 'picture'>[]): boolean => new Set(of.map((x) => JSON.stringify([x.quote, x.quoted ?? [], x.picture]))).size === 1;
/** The body without its rule, and which paragraphs stand a step further in. Read as Markdown shows it: a line that follows such a paragraph without a gap belongs to it. */
function unquote(body: string[]): { quote: string; quoted?: number[] } {
  const out: string[] = [], quoted: number[] = [];
  let n = -1, gap = true, inner = false;
  for (const l of body) {
    if (!l.replace(/^ {0,3}>/, '').trim()) { out.push(''); gap = true; continue; }
    const m = /^ {0,3}> ?(.*)$/.exec(l);
    if (gap || (m && !inner)) { if (!gap) out.push(''); n++; inner = !!m; if (inner) quoted.push(n); }
    out.push((m ? m[1] : l).trimEnd());
    gap = false;
  }
  return { quote: out.join('\n').replace(/\\([^A-Za-z0-9\s])/g, '$1').trim(), ...(quoted.length ? { quoted } : {}) };
}

/** The highlights the reader marks: those with a link that leads to the PDF. */
export function findCallouts(note: string, isPdf: IsPdf): Found[] {
  return findPassages(note).flatMap((f) => { const links = f.links.filter((l) => isPdf(l.path)); return links.length ? [{ ...f, links }] : []; });
}
/** Every highlight of a note, also of a video or a book on another device, which has no link to a PDF. */
export function findPassages(note: string): Found[] {
  const lines = linesOf(note), out: Found[] = [], start = propertiesEnd(lines) + 1, closed = fences(lines, start);
  for (let i = start; i < lines.length; i++) {
    const m = HEAD.exec(lines[i].text);
    if (!m || closed.some(([a, b]) => i >= a && i <= b)) continue;
    let j = i;
    while (j + 1 < lines.length && /^ {0,3}>/.test(lines[j + 1].text) && !HEAD.test(lines[j + 1].text)) j++;
    const links: PdfLink[] = [];
    for (const l of lines[i].text.matchAll(LINK)) { const p = parseLink(l[1]); if (p) links.push(p); }
    const body = lines.slice(i + 1, j + 1).map((l) => l.text.replace(/^ {0,3}> ?/, '')).join('\n');
    out.push({ from: lines[i].from, to: lines[j].to, color: m[2]?.trim() ?? '', label: /`([^`]*)`/.exec(lines[i].text)?.[1] ?? '', concepts: tagsIn(lines[i].text).map((t) => t.name), links, body, ...bodyOf(body) });
    i = j;
  }
  return out;
}

const headOf = (note: string, f: Found): string => { const h = note.slice(f.from, f.to), i = h.indexOf('\n'); return i < 0 ? h : h.slice(0, h[i - 1] === '\r' ? i - 1 : i); };

export function recolour(note: string, f: Found, color: string): Change[] {
  const head = headOf(note, f), m = HEAD.exec(head)!, at = f.from + m[1].length;
  const out: Change[] = [{ from: at, to: at + m[0].length - m[1].length - m[3].length, insert: `[!hl|${color}]` }];
  for (const l of head.matchAll(LINK)) {
    const p = parseLink(l[1]);
    if (!p) continue;
    const target = l[1].split('|')[0], from = f.from + l.index + l[0].indexOf(target), old = /&color=[^&]*/.exec(target);
    out.push(old ? { from: from + old.index, to: from + old.index + old[0].length, insert: `&color=${color}` } : { from: from + target.length, to: from + target.length, insert: `&color=${color}` });
  }
  return out;
}

/** One tag more, after the last; nothing if it is there. */
export function addConcept(note: string, f: Found, concept: string): Change[] {
  const head = headOf(note, f), tags = tagsIn(head), last = tags.at(-1);
  if (tags.some((t) => t.name.toLowerCase() === concept.toLowerCase())) return [];
  if (last) return [{ from: f.from + last.to, to: f.from + last.to, insert: ` [[${concept}]]` }];
  const first = [...head.matchAll(LINK)][0], at = f.from + (first?.index ?? head.length);
  return [{ from: at, to: at, insert: first ? `[[${concept}]] ` : ` [[${concept}]]` }];
}
/** That tag away, with the space beside it. */
export function removeConcept(note: string, f: Found, concept: string): Change[] {
  const head = headOf(note, f), t = tagsIn(head).find((x) => x.name === concept);
  if (!t) return [];
  const after = head[t.to] === ' ', before = !after && head[t.from - 1] === ' ';
  return [{ from: f.from + t.from - (before ? 1 : 0), to: f.from + t.to + (after ? 1 : 0), insert: '' }];
}

/** The paragraphs that stand a step further in: these, counted from 0, or all. Only the marks at the lines change. */
export function requote(note: string, f: Found, quoted: number[] | 'all'): Change[] {
  const eol = eolOf(note), out: Change[] = [];
  let n = -1, gap = true, inner = false;
  for (const l of linesOf(note.slice(f.from, f.to)).slice(1)) {
    const rule = /^ {0,3}> ?/.exec(l.text)?.[0].length ?? 0, at = f.from + l.from + rule, m = /^ {0,3}> ?/.exec(l.text.slice(rule));
    if (!l.text.slice(rule).replace(/^ {0,3}>/, '').trim()) { if (m) out.push({ from: at, to: at + m[0].length, insert: '' }); gap = true; continue; }
    const close = !gap, begins = gap || (!!m && !inner);
    if (begins) { n++; inner = !!m; }
    gap = false;
    const want = quoted === 'all' || quoted.includes(n), start = f.from + l.from;
    // Two paragraphs without a gap would become one.
    if (begins && close) out.push({ from: start, to: start, insert: `>${eol}` });
    if (want && !inner) out.push({ from: at, to: at, insert: '> ' }); else if (!want && m && inner) out.push({ from: at, to: at + m[0].length, insert: '' });
  }
  return out.some((c) => c.insert || c.to > c.from) && JSON.stringify(quoted) !== JSON.stringify(f.quoted ?? []) ? out : [];
}
/** How many paragraphs its words have. */
export const paragraphs = (f: Found): number => f.quote.split(/\n{2,}/).filter((p) => p.trim()).length;

/** The callout, and one of the two gaps around it: the wider one stays. */
export function removeCallout(note: string, f: { from: number; to: number }): Change {
  const lines = linesOf(note), a = lines.findIndex((l) => l.from === f.from), b = lines.findIndex((l) => l.to === f.to);
  let p = a - 1, n = b + 1;
  while (p >= 0 && isBlank(lines[p])) p--;
  while (n < lines.length && isBlank(lines[n])) n++;
  if (p < 0) return { from: 0, to: lines[n]?.from ?? note.length, insert: '' };
  const last = n === lines.length, above = a - p, below = (last ? lines.length - 1 : n) - b;
  // Four line ends below are what `insertAt` makes of one or two.
  const rest = last ? (below < 2 ? below : below - 2) : Math.max(above, below === 4 ? 2 : below);
  return { from: lines[p].to, to: last ? note.length : lines[n].from, insert: eolOf(note).repeat(rest) };
}

/** A callout found earlier, in the note as it is now: the same place in the PDF; of several, the one nearest to where it was. */
export function again(note: string, isPdf: IsPdf, f: Found): Found | null {
  const place = (x: Found): string => JSON.stringify(x.links.map((l) => [l.page, l.range, l.rect]));
  const same = findCallouts(note, isPdf).filter((x) => place(x) === place(f)), exact = same.filter((x) => x.quote === f.quote);
  return (exact.length ? exact : same).sort((a, b) => Math.abs(a.from - f.from) - Math.abs(b.from - f.from))[0] ?? null;
}
