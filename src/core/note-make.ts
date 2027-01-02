/**
 * Notes from your templates (reading workflow, section 8): what is known goes into the properties the template has
 * and leaves empty. Nothing is guessed, and the rest of the template stays byte for byte.
 */
import { eolOf, linesOf, propertiesEnd } from './pdf-lines.ts';
import { inert } from './inert.ts';
import { authorsOf, link as linked, yaml, yearOf, type Props } from './reference.ts';

export type { Props };
/** `type` as in `type: "[[tags]]"`; empty: no such property, or its template says it. `ask`: the properties that count when notes are completed. */
export interface Kind { id: string; name: string; folder: string; template: string; type: string; ask: string[] }
/** The literature note a note comes from. */
export interface Origin { link: string; authors: string[]; year?: string | number }

const of = (id: string, name: string, folder: string, ask: string[]): Kind => ({ id, name, folder, template: '', type: '', ask });
/** DEFAULT: the five the reader needs, in the order of the row at a link; without templates or types, which are each vault's own. */
export const DEFAULT_KINDS: Kind[] = [
  of('tag', 'Tag', 'Tags', ['tags']),
  of('idea', 'Idea', 'Ideas', ['tags']),
  of('concept', 'Concept', 'Concepts', ['tags']),
  of('book', 'Book', 'Books', ['author(s)', 'tags']),
  of('chapter', 'Chapter', 'Chapters', ['tags']),
];

/** Each has a number key. */
export const MOST_KINDS = 9;
const named = (kinds: Kind[], name: string, but = -1): string | null => { const n = name.replace(/\s+/g, ' ').trim(); return !n || kinds.some((k, i) => i !== but && sameName(k.name, n)) ? null : n; };
/** Null if the name is empty or taken, or there are nine. */
export function addKind(kinds: Kind[], o: { name: string; folder: string; template: string }): Kind[] | null {
  const name = named(kinds, o.name);
  if (!name || kinds.length >= MOST_KINDS) return null;
  const base = fileName(name, 'hyphens');
  let id = base;
  for (let n = 2; kinds.some((k) => k.id === id); n++) id = `${base}-${n}`;
  return [...kinds, { id, name, folder: pathOf(o.folder), template: pathOf(o.template), type: '', ask: ['tags'] }];
}
export function renameKind(kinds: Kind[], at: number, to: string): Kind[] | null {
  const name = named(kinds, to, at);
  return name ? kinds.map((k, i) => (i === at ? { ...k, name } : k)) : null;
}
export const pathOf = (p: string): string => p.trim().replace(/^\/+|\/+$/g, '');

/** What a literature note says of its work: `author(s)` and `year` as in your notes, or what the reference manager keeps. */
export function originOf(link: string, p: Props | null | undefined): Origin {
  const links = [p?.['author(s)']].flat().filter((a): a is string => typeof a === 'string' && !!a.trim());
  const authors = links.length || !Array.isArray(p?.author) ? links : authorsOf(p.author.filter((a) => a && typeof a === 'object')).map(linked);
  const said = [p?.year, p?.published, yearOf(p ?? {})].find((y): y is string | number => (typeof y === 'string' || typeof y === 'number') && !!String(y).trim());
  const year = typeof said === 'string' ? /^(\d{4})-\d\d/.exec(said)?.[1] ?? said : said;
  return { link, authors, ...(year === undefined ? {} : { year }) };
}

/** Two names Obsidian would take for one: however the accents are stored, without regard to capitals. */
export function sameName(a: string, b: string): boolean {
  const key = (s: string) => s.trim().normalize('NFC').toLowerCase().normalize('NFC');
  return key(a) === key(b);
}

/** One line that Templater will not run: a title may come from the page. */
const clean = (s: string) => inert(s.replace(/\s+/g, ' ').trim());

/** `related`: notes it has to do with besides its source. */
export function known(kind: Kind, title: string, date: string, from: Origin | null, aliases: string[] = [], related: string[] = []): Props {
  const out: Props = { title: clean(title), ...(kind.type ? { type: [kind.type] } : {}), created: date };
  if (from) {
    const link = clean(from.link.startsWith('[[') ? from.link : `[[${from.link}]]`);
    // A kind you added is offered all of it: its template says what it takes.
    if (kind.id !== 'concept' && kind.id !== 'chapter') out.related = [link];
    if (!['tag', 'book', 'entity'].includes(kind.id)) {
      const authors = from.authors.map(clean).filter(Boolean), year = String(from.year ?? '').trim();
      if (authors.length) out['author(s)'] = authors;
      if (year) out.year = /^[1-9]\d*$/.test(year) ? Number(year) : year;
      out.source = link;
    }
  }
  if (related.length) out.related = [...new Set([...[out.related].flat().filter((r): r is string => typeof r === 'string'), ...related.map((r) => clean(`[[${r}]]`))])];
  const names = [...new Set(aliases.map(clean).filter(Boolean))];
  if (names.length) out.aliases = names;
  return out;
}

/** Of a chapter: its number and its printed pages, as far as they are known. */
export interface Part { chapter?: string | number; pages?: string }
/** Properties of a literature note that are about that note, its file or your reading, not about the work. */
const OF_THE_NOTE = new Set(['id', 'title', 'title-short', 'type', 'aliases', 'alias', 'created', 'status', 'reading-status', 'rating', 'cover', 'pdf', 'cards', 'citation', 'links', 'tags', 'related', 'cssclass', 'cssclasses', 'position', 'chapter', 'pages']);
/** The tag that says a note is a literature note. */
const ITS_OWN = new Set(['literature']);
/**
 * What a chapter takes from the literature note of its book. `props`: always; `more`: whatever else that note says of the
 * work, for the properties your template has and leaves empty.
 */
export function chapterProps(book: Props | null | undefined, part: Part): { props: Props; more: Props } {
  const p = book ?? {}, texts = (v: unknown): string[] => [v].flat().filter((x): x is string => typeof x === 'string').map(clean).filter(Boolean), plain = (v: unknown): boolean => ['string', 'number', 'boolean'].includes(typeof v);
  const of = texts(p['title-short'])[0] ?? texts(p.title)[0], tags = texts(p.tags).filter((t) => !ITS_OWN.has(t.replace(/^#/, '').toLowerCase())), related = texts(p.related);
  const more = Object.fromEntries(Object.entries(p).filter(([k, v]) => !OF_THE_NOTE.has(k.toLowerCase()) && (Array.isArray(v) ? v.length > 0 && v.every(plain) : plain(v) && String(v).trim())).map(([k, v]) => [k, typeof v === 'string' ? clean(v) : Array.isArray(v) ? v.map((x: unknown) => (typeof x === 'string' ? clean(x) : x)) : v]));
  return { props: { ...(of ? { book: of } : {}), ...(part.chapter !== undefined && part.chapter !== '' ? { chapter: part.chapter } : {}), ...(part.pages ? { pages: part.pages } : {}), ...(tags.length ? { tags } : {}), ...(related.length ? { related } : {}) }, more };
}

export const ALWAYS = ['title', 'type', 'created'];
/** Today's date as your templates ask for it; any other command is Templater's to run, not ours. */
const TODAY = /^<%\s*tp\.date\.now\(\s*(?:(["'])YYYY-MM-DD\1)?\s*\)\s*%>$/;
const EMPTY = /^(?:""|''|null|Null|NULL|~|\[\s*\])?$/;

/** `always`: what goes in even if the template does not ask for it. */
export function fill(template: string, date: string, known: Props, always = ALWAYS): string | null {
  let other = false;
  const dated = template.replace(/<%[\s\S]*?(?:%>|$)/g, (c) => { if (!TODAY.test(c)) other = true; return date; });
  if (other) return null;
  const bom = dated.startsWith('\uFEFF') ? '\uFEFF' : '', text = dated.slice(bom.length), eol = eolOf(text);
  const lines = linesOf(text), end = propertiesEnd(lines);
  const block = (p: Props) => yaml(p).replace(/\n$/, '').replace(/\n/g, eol);
  if (end < 0) {
    const head = only(known, always);
    return Object.keys(head).length ? `${bom}---${eol}${block(head)}${eol}---${eol}${text}` : dated;
  }

  const edits: { from: number; to: number; insert: string }[] = [], has = new Set<string>();
  for (let i = 1; i < end; i++) {
    // Only keys at the margin: what is indented belongs to the key above.
    const m = /^(?![\s#-])(("?)('?)(.+?)\3\2):(?:\s+(.*))?$/.exec(lines[i].text);
    if (!m) continue;
    const name = Object.keys(known).find((k) => k.toLowerCase() === m[4].toLowerCase());
    has.add(m[4].toLowerCase());
    if (!name) continue;
    const rest = (m[5] ?? '').trim(), comment = rest.startsWith('#') ? rest : /^(.*?)\s+(#.*)$/.exec(rest)?.[2] ?? '';
    // A list or a text may begin on a later line.
    const next = lines.slice(i + 1, end).find((l) => l.text.trim() && !l.text.trimStart().startsWith('#'));
    if (!EMPTY.test(rest.slice(0, rest.length - comment.length).trim()) || (next && /^(?:\s|-(?:\s|$))/.test(next.text))) continue;
    const [first, ...more] = yaml({ v: known[name] }).replace(/\n$/, '').split('\n');
    edits.push({ from: lines[i].from, to: lines[i].to, insert: [`${m[1]}${first.slice(1)}${comment ? ` ${comment}` : ''}`, ...more].join(eol) });
  }
  const missing = only(known, always.filter((k) => !has.has(k)));
  if (Object.keys(missing).length) edits.push({ from: lines[end].from, to: lines[end].from, insert: block(missing) + eol });
  return bom + edits.reduceRight((t, e) => t.slice(0, e.from) + e.insert + t.slice(e.to), text);
}

const only = (p: Props, keys: string[]): Props => Object.fromEntries(keys.filter((k) => k in p).map((k) => [k, p[k]]));

/** For a template that cannot be used, or is not there. */
export const bare = (known: Props, always = ALWAYS): string => `---\n${yaml(only(known, always))}---\n`;
/** What `bare` writes, in words: a kind has a type only if its vault gave it one. */
export function bareSays(known: Props, always = ALWAYS): string {
  const all = Object.keys(only(known, always)).map((k) => (k === 'related' ? 'its link' : k));
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}` : all.join('');
}
/** For a kind that has no template: all that is known. */
export const plainNote = (known: Props): string => `---\n${yaml(known)}---\n`;

/** A file name holds 255 bytes, and accented letters take two or three. */
const LONGEST = 200;
export function fileName(title: string, how: 'as typed' | 'hyphens'): string {
  // \p{Cc}: control characters, pasted from a page.
  let name = title.normalize('NFC').replace(/[\\/:*?"<>|#^[\]\p{Cc}]/gu, ' ');
  if (how === 'hyphens') name = name.toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-');
  // A file that begins with a dot is hidden.
  name = name.replace(/\s+/g, ' ').replace(/^[\s.-]+|\s+$/g, '');
  let cut = '', size = 0;
  for (const c of name) { size += new TextEncoder().encode(c).length; if (size > LONGEST) break; cut += c; }
  // Only signs leave nothing: a note must still have a name.
  return cut.replace(how === 'hyphens' ? /-+$/ : /\s+$/, '') || (how === 'hyphens' ? 'untitled' : 'Untitled');
}
