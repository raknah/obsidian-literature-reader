/** What an EPUB says about itself: its files in the order of reading, its contents, the pages of the printed book, who wrote it. */
import { all, first, oneLine, parseXml, type El } from './epub-xml.ts';
import { isbn13 } from './pdf-identify.ts';

export interface Package {
  title: string; authors: string[]; isbn: string | null; publisher: string; year: number | null; language: string;
  /** Paths in the archive. */
  spine: string[]; nav: string | null; ncx: string | null; cover: string | null;
  /** Its pages are pictures with a fixed place for everything. */
  fixed: boolean;
}
/** `file` and `id` say where an entry leads. */
export interface Entry { title: string; depth: number; file: string; id: string }

/** A path from one file of the book to another, and the place in it. Null: it leads out of the book. */
export function resolve(from: string, href: string): { file: string; id: string } | null {
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('//')) return null;
  const [path, id = ''] = href.split('#'), undo = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };
  if (!path) return { file: from, id: undo(id) };
  const out = path.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of undo(path.split('?')[0]).split('/')) if (p === '..') out.pop(); else if (p && p !== '.') out.push(p);
  return { file: out.join('/'), id: undo(id) };
}

export const packagePath = (container: string): string | null => first(parseXml(container), 'rootfile')?.attrs['full-path'] ?? null;

/** Books are protected by locking their text. Fonts alone are often scrambled, which locks nothing. */
export function locked(encryption: string): boolean {
  return [...all(parseXml(encryption), 'encrypteddata')].some((d) => {
    const how = first(d, 'encryptionmethod')?.attrs.algorithm ?? '';
    return !/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/i.test(how);
  });
}

export function readPackage(xml: string, path: string): Package {
  const doc = parseXml(xml), meta = first(doc, 'metadata') ?? doc, metas = [...all(meta, 'meta')];
  const refines = (id: string | undefined, what: string): string => (id ? oneLine(metas.find((m) => m.attrs.refines === `#${id}` && m.attrs.property === what) ?? null) : '');
  const items = new Map([...all(first(doc, 'manifest') ?? doc, 'item')].map((i) => [i.attrs.id, i])), at = (i: El | undefined): string | null => (i?.attrs.href ? resolve(path, i.attrs.href)?.file ?? null : null), has = (i: El, p: string): boolean => (i.attrs.properties ?? '').split(/\s+/).includes(p);
  const titles = [...all(meta, 'title')], title = titles.find((t) => refines(t.attrs.id, 'title-type') === 'main') ?? titles[0], sub = titles.find((t) => refines(t.attrs.id, 'title-type') === 'subtitle');
  // A translator or an illustrator is called a creator too, with their part.
  const role = (c: El): string => (c.attrs.role ?? '') || refines(c.attrs.id, 'role'), makers = [...all(meta, 'creator')], authors = makers.filter((c) => /^(?:aut)?$/.test(role(c)));
  const ids = [...all(meta, 'identifier'), ...all(meta, 'source')].map(oneLine), spine = first(doc, 'spine'), named = metas.find((m) => m.attrs.name === 'cover')?.attrs.content;
  const pictures = [...items.values()].filter((i) => /^image\//.test(i.attrs['media-type'] ?? ''));
  const cover = pictures.find((i) => has(i, 'cover-image')) ?? pictures.find((i) => i.attrs.id === named || i.attrs.href === named) ?? pictures.find((i) => /cover/i.test(`${i.attrs.id} ${i.attrs.href}`));
  const main = oneLine(title ?? null), more = oneLine(sub ?? null);
  return {
    title: more && !main.includes(more) ? `${main}: ${more}` : main, authors: (authors.length ? authors : makers).map(oneLine).filter(Boolean), isbn: ids.map((i) => (/uuid/i.test(i) ? null : isbn13(i))).find((i) => i) ?? null,
    publisher: oneLine(first(meta, 'publisher')), year: Number(/\d{4}/.exec(oneLine(first(meta, 'date')))?.[0]) || null, language: oneLine(first(meta, 'language')),
    spine: [...all(spine ?? doc, 'itemref')].map((r) => at(items.get(r.attrs.idref))).filter((f): f is string => !!f),
    nav: at([...items.values()].find((i) => has(i, 'nav'))), ncx: at(items.get(spine?.attrs.toc ?? '') ?? [...items.values()].find((i) => i.attrs['media-type'] === 'application/x-dtbncx+xml')),
    cover: at(cover), fixed: metas.some((m) => m.attrs.property === 'rendition:layout' && oneLine(m) === 'pre-paginated'),
  };
}

export interface Lists { contents: Entry[]; pages: Entry[] }
export function readNav(xml: string, path: string): Lists {
  const navs = [...all(parseXml(xml), 'nav')], of = (type: string): El | undefined => navs.find((n) => (n.attrs['epub:type'] ?? n.attrs.role ?? '').includes(type));
  const read = (nav: El | undefined): Entry[] => {
    const out: Entry[] = [];
    const walk = (list: El, depth: number): void => {
      for (const li of list.kids) {
        if (typeof li === 'string' || li.tag !== 'li') continue;
        const link = first(li, 'a'), own = li.kids.find((k): k is El => typeof k !== 'string' && (k.tag === 'a' || k.tag === 'span')), inner = li.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'ol');
        const to = link?.attrs.href ? resolve(path, link.attrs.href) : null, title = oneLine(own ?? link);
        // A part without a page of its own leads to its first chapter.
        if (to && title) out.push({ title, depth, ...to });
        if (inner) walk(inner, depth + 1);
      }
    };
    const top = nav && first(nav, 'ol');
    if (top) walk(top, 0);
    return out;
  };
  return { contents: read(of('toc') ?? navs.find((n) => !n.attrs['epub:type'])), pages: read(of('page-list')) };
}
export function readNcx(xml: string, path: string): Lists {
  const doc = parseXml(xml), entry = (p: El, depth: number): Entry | null => {
    const label = p.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'navlabel'), src = p.kids.find((k): k is El => typeof k !== 'string' && k.tag === 'content')?.attrs.src, to = src ? resolve(path, src) : null, title = oneLine(label ?? null);
    return to && title ? { title, depth, ...to } : null;
  };
  const contents: Entry[] = [], walk = (e: El, depth: number): void => { for (const k of e.kids) if (typeof k !== 'string' && k.tag === 'navpoint') { const x = entry(k, depth); if (x) contents.push(x); walk(k, depth + 1); } };
  const map = first(doc, 'navmap');
  if (map) walk(map, 0);
  return { contents, pages: [...all(doc, 'pagetarget')].map((p) => entry(p, 0)).filter((p): p is Entry => !!p) };
}
