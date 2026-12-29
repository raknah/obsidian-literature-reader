/**
 * One file of an EPUB, made safe and countable: only known elements and attributes are kept, and every piece of text knows
 * its place. A place is a paragraph and a letter in it, so it does not depend on type size, window or typeface.
 */
import { oneLine, textOf, type El } from './epub-xml.ts';
import type { Spot, TextItem } from './pdf-text.ts';

/** `item` -1: shown, but no part of what can be quoted, as the number of a footnote. */
export interface Words { text: string; item: number; at: number }
export interface Node { tag: string; attrs: Record<string, string>; kids: (Node | Words)[]; /** A drawing, as it stands in the file. */ svg?: string; /** Not shown: a list of printed pages. */ unseen?: true }
export interface Section {
  root: Node; items: TextItem[]; /** Height of the section in the measure of `items`. */ tall: number;
  /** Places that links lead to, and where printed pages begin. */
  ids: Map<string, Spot>; pages: { text: string; at: Spot }[];
  /** Style files, as written there, and styles in the file itself. */
  styles: string[]; own: string[];
}

const BLOCK = new Set('p div section article header footer aside main nav figure figcaption blockquote h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table caption thead tbody tfoot tr td th pre hr address'.split(' '));
const INLINE = new Set('span a b strong i em u s small sub sup code q cite abbr dfn mark kbd samp var br img big tt ruby rt rp wbr bdi bdo ins del time'.split(' '));
/** With all that is in them. */
const DROP = new Set('script style head title object embed iframe audio video source track form input button select textarea template noscript link meta base'.split(' '));
const KEEP = new Set(['colspan', 'rowspan', 'start', 'value', 'lang', 'dir', 'alt', 'href', 'src', 'title', 'type', 'reversed']);
const RENAME: Record<string, string> = { big: 'span', tt: 'code', center: 'div' };
/** Between two paragraphs, in the measure of `items`: enough that no rule for the lines of a PDF joins them. */
const STEP = 30;

/** Names of the book, so that none is one of Obsidian's. */
export const own = (name: string): string => `b-${name}`;

export function readSection(doc: El): Section {
  const strs: string[] = [], ids: Section['ids'] = new Map(), pages: Section['pages'] = [], styles: string[] = [], css: string[] = [];
  const lists = pageLists(doc), seen = new Set<number>(), unseen = new Set<number>();
  let now = '';
  const here = (): Spot => ({ item: strs.length, offset: now.length });
  const flush = (): void => { if (now) strs.push(now.replace(/\s+$/, '')); now = ''; };
  const say = (raw: string, pre: boolean): Words | null => {
    const text = pre ? raw : raw.replace(/[ \t\r\n\f]+/g, ' ').replace(/^ /, !now || /\s$/.test(now) ? '' : ' ');
    if (!text || (!now && !text.trim())) return null;
    const w = { text, item: strs.length, at: now.length };
    now += text;
    return w;
  };
  const walk = (e: El, into: Node, how: { pre: boolean; mute: boolean; nav?: boolean; unseen?: boolean }): void => {
    for (const k of e.kids) {
      if (typeof k === 'string') {
        if (how.mute) { if (k.trim()) into.kids.push({ text: k, item: -1, at: 0 }); continue; }
        const w = say(k, how.pre);
        if (w) { into.kids.push(w); (how.unseen ? unseen : seen).add(w.item); }
        continue;
      }
      const a = k.attrs, type = `${a['epub:type'] ?? ''} ${a.role ?? ''}`;
      if (k.tag === 'link') { if (/stylesheet/i.test(a.rel ?? '') && a.href) styles.push(a.href); continue; }
      if (k.tag === 'style') { css.push(textOf(k)); continue; }
      if (k.tag === 'head') { walk(k, into, how); continue; }
      if (DROP.has(k.tag)) continue;
      const block = BLOCK.has(k.tag) || k.tag === 'center';
      if (block) flush();
      for (const id of [a.id, k.tag === 'a' ? a.name : '']) if (id && !ids.has(id)) ids.set(id, here());
      if (/pagebreak/.test(type)) {
        const said = /(\d+|[ivxlcdm]+)\s*$/i.exec(a.title || a['aria-label'] || oneLine(k) || a.id || '')?.[1];
        if (said) pages.push({ text: said, at: here() });
        continue;
      }
      if (k.tag === 'svg') {
        const picture = pictureIn(k);
        if (picture) into.kids.push({ tag: 'img', attrs: { src: picture }, kids: [] }); else if (k.raw) into.kids.push({ tag: 'img', attrs: {}, kids: [], svg: k.raw });
        continue;
      }
      if (k.tag === 'math') {
        // Quoted as it is said in words, or as its signs one after the other.
        if (!how.mute) say(a.alttext ?? oneLine(k), false);
        into.kids.push(maths(k));
        continue;
      }
      // Unknown: what is in it stays.
      if (!block && !INLINE.has(k.tag)) { walk(k, into, how); continue; }
      const n: Node = { tag: RENAME[k.tag] ?? k.tag, attrs: {}, kids: [] };
      for (const [name, v] of Object.entries(a)) if (KEEP.has(name)) n.attrs[name] = v;
      if (a.class) n.attrs.class = a.class.trim().split(/\s+/).map(own).join(' ');
      if (a.id) n.attrs.id = own(a.id);
      if (a.style) n.attrs.style = a.style;
      if (k.tag === 'center') n.attrs.style = 'text-align: center';
      if (k.tag === 'img' && /^\d+%?$/.test(a.width ?? '') && !/width/.test(a.style ?? '')) n.attrs.style = `width: ${a.width}${a.width.endsWith('%') ? '' : 'px'}; ${a.style ?? ''}`;
      // `hidden` counts in the book's own lists only: a note may be hidden because a reader is to show it on a tap.
      const nav = how.nav || k.tag === 'nav', off = lists.has(k) || (nav && 'hidden' in a) || (k.tag === 'nav' && /page-?list|landmarks/.test(type));
      if (off) n.unseen = true;
      into.kids.push(n);
      if (k.tag === 'br') { if (now && !how.mute) now += '\n'; continue; }
      walk(k, n, { pre: how.pre || k.tag === 'pre', mute: how.mute || noteNumber(k, type), nav, unseen: how.unseen || off });
      if (block) flush();
    }
  };
  const root: Node = { tag: 'div', attrs: {}, kids: [] };
  walk(doc, root, { pre: false, mute: false });
  flush();
  let y = STEP;
  const items = strs.map((str): TextItem => { const t = { str, hasEOL: true, x: 0, y, w: 100, h: 10 }; y += str.length + STEP; return t; });
  const within = (s: Spot): Spot => (s.item < items.length ? s : items.length ? { item: items.length - 1, offset: items.at(-1)!.str.length } : { item: 0, offset: 0 });
  for (const i of unseen) if (!seen.has(i) && items[i]) items[i].unseen = true;
  for (const [id, s] of ids) ids.set(id, within(s));
  return { root, items, tall: y, ids, pages: pages.map((p) => ({ ...p, at: within(p.at) })), styles, own: css };
}

/** The link that is all there is in a paragraph. */
function soleLink(e: El): El | null {
  const kids = e.kids.filter((k) => (typeof k === 'string' ? k.trim() : k.tag !== 'br')), k = kids[0];
  return kids.length !== 1 || typeof k === 'string' ? null : k.tag === 'a' ? (k.attrs.href ? k : null) : soleLink(k);
}
const NUMBER = /^(?:\d{1,4}|[ivxlc]+)$/i, HEADING = /^h[1-6]$/;
/**
 * The pages of the printed book, one number to a line, as a converted book has them in its text; with their heading, and the
 * second list of its parts that comes after them. Chapters that are only numbered look alike, but each leads to a place of its own.
 */
function pageLists(doc: El): Set<El> {
  const out = new Set<El>();
  const isList = (run: El[]): boolean => {
    const says = run.map((a) => oneLine(a)), to = run.map((a) => a.attrs.href), from = says.findIndex((s) => /^\d/.test(s)), pages = from < 0 ? [] : says.slice(from).map(Number);
    if (run.length < 10 || !pages.length || pages.some((n, i) => !(i ? n > pages[i - 1] : n >= 0)) || new Set(to).size < 2) return false;
    return to.filter((h, i) => i && h === to[i - 1]).length * 3 >= run.length || to.filter((h) => /#.*(?:page|pg)[-_]?(?:\d|[ivxlc]+$)/i.test(h)).length * 2 > run.length;
  };
  const look = (e: El): void => {
    const kids = e.kids.filter((k): k is El => typeof k !== 'string' && k.tag !== 'br'), links = kids.map((k) => (k.tag === 'a' ? null : soleLink(k)));
    for (let i = 0; i < kids.length; i++) {
      let end = i;
      while (end < kids.length && links[end] && NUMBER.test(oneLine(links[end]))) end++;
      if (end === i) { look(kids[i]); continue; }
      const run = links.slice(i, end) as El[];
      if (isList(run)) {
        const before = new Set(links.slice(0, i).map((a) => a?.attrs.href)), from = i && HEADING.test(kids[i - 1].tag) ? i - 1 : i;
        let last = end;
        if (last < kids.length && HEADING.test(kids[last].tag)) { last++; while (last < kids.length && links[last] && before.has(links[last]!.attrs.href)) last++; }
        if (last - end < 3) last = end;
        // With the empty lines between them.
        for (const k of e.kids.slice(e.kids.indexOf(kids[from]), last < kids.length ? e.kids.indexOf(kids[last]) : undefined)) if (typeof k !== 'string') out.add(k);
        end = last;
      }
      i = end - 1;
    }
  };
  look(doc);
  return out;
}

/** The number that leads to a footnote: a link on it, small and raised, or named as one. */
function noteNumber(k: El, type: string): boolean {
  if (/noteref/.test(type)) return true;
  if (k.tag !== 'sup' && k.tag !== 'a') return false;
  const inside = [...links(k)], other = k.tag === 'sup' ? inside.some((e) => e.tag === 'a') : inside.some((e) => e.tag === 'sup');
  return other && /^[\s[(]*(?:\d{1,4}|[*†‡§¶]+|[a-z])(?:\s*[,–-]\s*\d{1,4})*[\s\])]*$/i.test(textOf(k));
}
function* links(e: El): Generator<El> { for (const k of e.kids) if (typeof k !== 'string') { yield k; yield* links(k); } }
function pictureIn(svg: El): string | null { const all = [...links(svg)], pictures = all.filter((e) => e.tag === 'image'); return pictures.length === 1 && !all.some((e) => /^(?:path|text|rect|circle|line|polygon)$/.test(e.tag)) ? pictures[0].attrs.href ?? null : null; }
const MATHS = new Set('math mrow mi mn mo ms mtext mspace mfrac msqrt mroot mstyle merror mpadded mphantom mfenced menclose msub msup msubsup munder mover munderover mmultiscripts mprescripts none mtable mtr mtd'.split(' '));
function maths(e: El): Node {
  const attrs = Object.fromEntries(Object.entries(e.attrs).filter(([k]) => /^(?:display|mathvariant|stretchy|fence|separator|accent|linethickness|open|close|columnalign|rowspan|colspan|width|notation)$/.test(k)));
  return { tag: `math:${e.tag}`, attrs, kids: e.kids.flatMap((k): Node['kids'] => (typeof k === 'string' ? (k.trim() ? [{ text: k.trim(), item: -1, at: 0 }] : []) : MATHS.has(k.tag) ? [maths(k)] : [])) };
}

/** How far down its section a place is, 0 to 1. */
export function depth(s: Pick<Section, 'items' | 'tall'>, at: Spot): number {
  const t = s.items[at.item];
  return t ? (t.y + Math.min(at.offset, t.str.length)) / s.tall : 0;
}
/** What is marked, as it is quoted: a paragraph each, with an empty line between them. */
export function quoteOf(items: TextItem[], from: Spot, to: Spot): string {
  return items.slice(from.item, to.item + 1).map((t, i) => (t.unseen ? '' : t.str).slice(i ? 0 : from.offset, from.item + i === to.item ? to.offset : undefined).replace(/\u00ad/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()).filter(Boolean).join('\n\n');
}

// ---- the styles of a book

/** What of a book's styles is kept: what carries meaning. Colours, typefaces and widths are the vault's. */
const STYLES = new Set(['font-style', 'font-weight', 'font-variant', 'font-variant-caps', 'text-align', 'text-indent', 'text-transform', 'text-decoration', 'text-decoration-line', 'vertical-align', 'list-style-type', 'font-size', 'margin-left', 'padding-left', 'margin-right', 'margin-top', 'margin-bottom', 'display', 'float', 'width', 'max-width', 'height']);
/** `picture`: of a picture its size in pixels says something too: an equation is as large as the words around it, and grows with them. */
export function kept(name: string, value: string, picture = false): string | null {
  const n = name.trim().toLowerCase(), v = value.replace(/!\s*important/i, '').trim().toLowerCase();
  if (!STYLES.has(n) || !v || /url|expression|var\(|[;{}<>\\]/.test(v)) return null;
  // What a book calls normal is as heavy as you have the rest.
  if (n === 'font-weight' && /^(?:normal|400)$/.test(v)) return 'var(--pdfr-weight, normal)';
  if (n === 'display') return v === 'none' || v === 'block' ? v : null;
  if (n === 'text-align') return /^(?:center|right|end)$/.test(v) ? v : null;
  // Larger letters are a heading or an initial; smaller ones would only make a chapter of one book smaller than that of another.
  if (n === 'font-size') { const m = /^([\d.]+)(em|rem|%)$/.exec(v), em = m ? Number(m[1]) / (m[2] === '%' ? 100 : 1) : 0; return em >= 1.15 ? `${Math.min(em, 3)}em` : null; }
  if (n === 'float') return /^(?:left|right)$/.test(v) ? v : null;
  if (n === 'height' && !picture) return null;
  if (n === 'width' || n === 'max-width' || n === 'height') { const px = picture && /^([\d.]+)px$/.exec(v); return px ? `${Math.round(Number(px[1]) / 16 * 100) / 100}em` : (n === 'height' ? /^[\d.]+em$/ : /^[\d.]+(?:em|%)$/).test(v) ? v : null; }
  // A chapter that begins far down its page only leaves a hole in a text that runs on.
  const far = /^margin-(?:top|bottom)$/.test(n) ? /^([\d.]+)(?:em|rem)$/.exec(v) : null;
  if (far && Number(far[1]) > 3) return '3em';
  if (n.startsWith('margin') || n === 'padding-left' || n === 'text-indent') return /^(?:0|-?[\d.]+(?:em|%))$/.test(v) ? v : /^[\d.]+rem$/.test(v) ? v.replace('rem', 'em') : null;
  return /^[\w\s-]+$/.test(v) ? v : null;
}
/** A selector of the book, for the book's own names. Null: it says something else than names and tags. */
export function scoped(selector: string, within: string): string | null {
  if (/[[\]\\@{}"'<]/.test(selector)) return null;
  return `${within} :is(${selector.replace(/([.#])([A-Za-z_][\w-]*)/g, (_, sign: string, name: string) => `${sign}${own(name)}`)})`;
}
