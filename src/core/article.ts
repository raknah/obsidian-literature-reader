/** A note of yours as Pandoc is to read it: citations, Obsidian's own signs, and what is missing. The note itself is never changed. */
import type { Csl } from './reference.ts';

export interface Around {
  /** The citekey a link stands for: a literature note, or a PDF that has one. Null: an ordinary link. */
  cite(link: string): string | null;
  /** Where a picture lies on the disk. Null: it cannot be shown. */
  file(link: string): string | null;
}
export interface Article { text: string; /** The heading 1 at the top, if it is the only one; it is not in the text. */ title: string | null; /** Citekeys, in the order of the text. */ keys: string[]; /** What was embedded and is left out. */ left: string[] }

// Signs of the private use area: nothing you type has them. KEEP: a part that is not touched; OPEN and CLOSE: around a citation made here.
const KEEP = '\uE000', END = '\uE001', OPEN = '\uE002', CLOSE = '\uE003';
const KEPT = new RegExp(`${KEEP}(\\d+)${END}`, 'g');
const KEY = '[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_]|[:.#$%&+?<>~/-](?=[\\p{L}\\p{N}_]))*';
const PLAIN = new RegExp(`^${KEY}$`, 'u'), CITED = new RegExp(`@(?:\\{([^}\\n]+)\\}|(${KEY}))`, 'gu');
/** The matches that may stand where they are, by the sign before them ('' at the start). After one that may not, the search goes on one place later.
 * Written out because an iPhone before iOS 16.4 cannot read a lookbehind: a single one there stops the whole plugin. */
function standing(s: string, re: RegExp, may: (before: string, m: RegExpExecArray) => boolean): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  re.lastIndex = 0;
  for (let m; (m = re.exec(s));) if (may([...s.slice(Math.max(0, m.index - 2), m.index)].pop() ?? '', m)) out.push(m); else re.lastIndex = m.index + 1;
  return out;
}
function swapped(s: string, found: RegExpExecArray[], to: (m: string) => string): string {
  let out = '', from = 0;
  for (const m of found) { out += s.slice(from, m.index) + to(m[0]); from = m.index + m[0].length; }
  return out + s.slice(from);
}
const citations = (s: string): string[] => standing(s, CITED, (b) => !/[\p{L}\p{N}\\]/u.test(b)).map((m) => m[1] ?? m[2]);
/** Code that Obsidian draws and Pandoc would print as code. */
const DRAWN = /^(?:mermaid|dataview|dataviewjs|base|query|tasks)$/;
const HEADING = /^(#{1,6})\s+(?:references|bibliography|works cited|literature)\s*#*\s*$/i;

/** A key as Pandoc reads it. */
export const at = (key: string): string => (PLAIN.test(key) ? `@${key}` : `@{${key}}`);
/** `p15`, `pp. 3-5`, `p xlv` or `chapter 2` at the end, as Pandoc writes it. */
function locator(s: string): string {
  const m = /(?:^|[\s,;(])(pp?|ch(?:ap(?:ter)?)?)\.?\s*(\d+|[ivxlc]+)(?:\s*([-–])\s*(\d+|[ivxlc]+))?\)?\s*$/i.exec(s);
  if (!m) return '';
  const name = /^c/i.test(m[1]) ? 'chap.' : m[3] ? 'pp.' : 'p.';
  return `, ${name} ${m[2]}${m[3] ? m[3] + m[4] : ''}`;
}
const last = (link: string): string => link.split('/').pop()!;

export function prepare(note: string, around: Around): Article {
  const kept: string[] = [], left: string[] = [];
  const keep = (s: string): string => `${KEEP}${kept.push(s) - 1}${END}`, back = (s: string): string => { let out = s; while (KEPT.test(out)) { KEPT.lastIndex = 0; out = out.replace(KEPT, (_, n: string) => kept[Number(n)]); } KEPT.lastIndex = 0; return out; };
  const cited = (key: string, more = '', minus = ''): string => `${OPEN}${minus}${at(key)}${more}${CLOSE}`;

  let s = fenced(note.replace(/\r\n?/g, '\n').replace(/^---\n(?:[\s\S]*?\n)?---(?:\n|$)/, ''), keep);
  // What must stay letter for letter: formulas, code, addresses, also those in an HTML tag.
  s = swapped(s, standing(s, /\$\$[\s\S]+?\$\$|(`+)(?!`)[\s\S]*?[^`]\1(?!`)|(\$)(?=\S)(?:\\.|[^$\\\n])*?[^\s\\$]\$(?!\d)|<(?:https?:|mailto:)?[^\s<>]*[@:][^\s<>]*>|<[a-z][\w-]*(?=[^<>]*:\/\/)(?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>=]+))?)+\s*\/?>/gi, (b, m) => !m[2] || !/[\\$]/.test(b)), keep);
  // At the end of a line the space before it goes too. One behind a backslash is a sign of the text.
  s = s.replace(/\\[\s\S]|[ \t]*%%(?:\\[\s\S]|(?!%%)[^\\])*%%(?=[ \t]*(?:\n|$))|%%(?:\\[\s\S]|(?!%%)[^\\])*%%/g, (m) => (m[0] === '\\' ? m : ''));
  // In a table the bar of a link is written \|.
  s = s.replace(/!\[\[([^\]|\n]+?)\\?(?:\|([^\]\n]*))?\]\]/g, (_: string, l: string, say?: string) => picture(l.trim(), (say ?? '').trim()))
    .replace(/!\[([^\]\n]*)\]\(<?([^)>\n]+?)>?(?:\s+"[^"\n]*")?\)/g, (m: string, say: string, l: string) => (/^[a-z][a-z\d+.-]+:/i.test(l) ? keep(m) : picture(unescaped(l), say)));
  function picture(l: string, say: string): string {
    const path = around.file(l);
    if (!path) { left.push(last(l)); return ''; }
    const size = /^(\d+)(?:x(\d+))?$/.exec(say);
    return keep(`![${size ? '' : say}](<${path}>)${size ? `{width=${size[1]}px${size[2] ? ` height=${size[2]}px` : ''}}` : ''}`);
  }
  s = s.replace(/\]\((<[^>\n]+>|[^)\s]+)((?:\s+"[^"\n]*")?)\)/g, (m) => `]${keep(m.slice(1))}`);
  s = swapped(s, standing(s, /https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?]/g, (b) => !/[\w/]/.test(b)), (u) => keep(`<${u}>`));
  s = quotations(s);
  s = s.replace(/\[\[([^\]|\n]*?)\\?(?:\|([^\]\n]*))?\]\]/g, (_, l: string, say?: string) => linked(l, say));
  function linked(l: string, say?: string): string {
    const [path, ...part] = l.split('#'), name = last(path.trim()), key = path && (around.cite(path.trim()) ?? (name.startsWith('@') ? name.slice(1) : null)), pdf = /\.(?:pdf|epub|tape)$/i.test(name);
    if (key) {
      const where = locator(say ?? '');
      if (where || say?.trim() === '↗' || say?.trim() === `@${key}` || (!say?.trim() && (pdf || name.startsWith('@'))) || (say?.trim() === name && name.startsWith('@'))) return cited(key, where);
      // Your own words lead to it, or the title of the note: the author is not said twice.
      if (!pdf) return `${say?.trim() || name} ${cited(key, '', '-')}`;
    }
    if (say === '↗') return '';
    return say ?? (name.replace(/\.md$/, '') || part.pop() || '');
  }
  function quotations(all: string): string {
    const out: string[] = []; let end: { cite: string; at: number } | null = null;
    const done = (): void => { if (end?.cite && end.at >= 0) out[end.at] += ` ${end.cite}`; end = null; };
    for (const line of all.split('\n')) {
      const m = /^((?:>\s?)+)\[!([^\]\n]+)\][+-]?[ \t]*(.*)$/.exec(line);
      if (m) {
        done();
        if (m[2].startsWith('hl')) {
          // A highlight: its page and its PDF stand in the title.
          const pdf = [...m[3].matchAll(/\[\[([^\]|]+\.(?:pdf|epub|tape))[^\]]*\]\]/gi)].map((x) => around.cite(x[1])).find((k) => k);
          end = { cite: pdf ? cited(pdf, locator(back(m[3]).replace(/\[\[[^\]]*\]\]/g, '').replace(/`/g, ' '))) : '', at: -1 };
        } else if (m[3].trim()) out.push(`${m[1]}**${m[3].trim()}**`, m[1].trimEnd());
        continue;
      }
      if (end && !line.startsWith('>')) done();
      out.push(line);
      if (end && line.replace(/[>\s]/g, '')) end.at = out.length - 1;
    }
    done();
    return out.join('\n');
  }
  s = s.replace(/==(?=\S)([^=\n]*[^=\s])==/g, '$1').replace(/[ \t]+\^[\w-]+[ \t]*$/gm, '').replace(/^[ \t]*(?:#[\p{L}_][\p{L}\p{N}_/-]*[ \t]*)+$/gmu, '');
  s = s.replace(new RegExp(`${CLOSE}[ \\t]*[;,]?[ \\t]*${OPEN}`, 'g'), '; ').replaceAll(OPEN, '[').replaceAll(CLOSE, ']');
  const keys = [...new Set(citations(s))];

  const ones = s.match(/^# .*$/gm) ?? [], top = /^\s*# (.+?)\s*#*[ \t]*(?:\n|$)/.exec(s), title = top && ones.length === 1 ? back(top[1]) : null;
  if (title !== null) s = s.slice(top![0].length);
  s = s.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
  if (keys.length) s = withList(s);
  return { text: `${back(s)}\n`, title, keys, left };
}

/** Where the references go: under your heading for them, or at the end. */
function withList(s: string): string {
  const all = s.split('\n'), at = all.findLastIndex((l) => HEADING.test(l)), refs = ['', '::: {#refs}', ':::'];
  if (at >= 0) return [...all.slice(0, at + 1), ...refs, ...all.slice(at + 1)].join('\n');
  const sizes = all.map((l) => /^(#{1,6}) /.exec(l)?.[1].length ?? 9);
  const size = Math.min(...sizes);
  return [s, '', `${'#'.repeat(size > 6 ? 1 : size)} References`, ...refs].join('\n');
}

/** Blocks of code, line by line, so that one inside a quotation keeps its signs in front. */
function fenced(s: string, keep: (s: string) => string): string {
  const out: string[] = []; let open: { sign: string; drawn: boolean } | null = null;
  for (const line of s.split('\n')) {
    const [, before, rest] = /^((?:\s*>)*\s*)(.*)$/.exec(line)!, sign = /^(`{3,}|~{3,})\s*([\w-]*)/.exec(rest);
    if (open) {
      if (!open.drawn) out.push(before + keep(rest));
      if (rest.startsWith(open.sign) && !rest.slice(open.sign.length).replace(/[`~\s]/g, '')) open = null;
    } else if (sign && !(sign[1][0] === '`' && rest.slice(sign[1].length).includes('`'))) {
      open = { sign: sign[1], drawn: DRAWN.test(sign[2]) };
      // As something embedded that has no file: it is named among what is left out, in its place.
      out.push(before + (open.drawn ? `![[a ${sign[2]} block]]` : keep(rest)));
    } else out.push(line);
  }
  return out.join('\n');
}
function unescaped(s: string): string { try { return decodeURIComponent(s); } catch { return s; } }

// ---- what is missing

export interface Problem { key: string; title: string; why: string; /** Nothing is known of it: it is to be looked for, not edited. */ find: boolean; /** It can be seen in the citation itself, not only in the list. */ shows: boolean }
const PARTICLE = /^(?:van|von|der|den|de|del|della|di|da|du|la|le|ten|ter|af|bin|ibn|al|el)$/;

/** `noted`: whether there is a literature note with this key. */
export function problems(keys: string[], refs: Map<string, Csl>, noted: (key: string) => boolean): Problem[] {
  const out: Problem[] = [];
  for (const key of keys) {
    const c = refs.get(key);
    if (!c) { out.push({ key, title: key, why: noted(key) ? 'Its note has no title.' : 'It has no note.', find: true, shows: true }); continue; }
    const none = [!c.author?.length && !c.editor?.length && 'no author', !c.issued?.['date-parts']?.[0]?.[0] && 'no year'].filter(Boolean);
    const whole = (c.author ?? []).find((a) => a.family && !a.given && /\s/.test(a.family) && !PARTICLE.test(a.family.split(' ')[0]));
    const why = none.length ? `It has ${none.join(' and ')}.` : whole ? `“${whole.family}” is all family name.` : '';
    if (why) out.push({ key, title: c.title, why, find: false, shows: !!none.length });
  }
  return out;
}
/** A citekey taken apart, to look for its work. */
export const words = (key: string): string => key.replace(/(\d{4})[a-z]?$/, '$1').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/(\p{L})(\d)/gu, '$1 $2').replace(/(\d)(\p{L})/gu, '$1 $2').replace(/[_:]+/g, ' ').trim();
/** What was found for a citekey: the author and year it names first, then one of the two. */
export function nearest<T extends { authors: string[]; year: string }>(key: string, works: T[]): T[] {
  const bare = (x: string): string => x.normalize('NFD').replace(/[^\p{L}]/gu, '').toLowerCase(), name = bare(key), year = /\d{4}/.exec(key)?.[0];
  const score = (w: T): number => (w.authors.some((a) => a.split(/[\s,]+/).some((x) => bare(x).length > 2 && name.startsWith(bare(x)))) ? 2 : 0) + (year && w.year === year ? 1 : 0);
  return works.map((w): [T, number] => [w, score(w)]).sort((a, b) => b[1] - a[1]).map(([w]) => w);
}

// ---- the piece in the window

/** Longer than this, and no reference would show below. */
const ROOM = 300;
export function sample(text: string): string {
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter((b) => b && !/^(?:#|:::|!\[|\||```|~~~|\$\$|<|-{3,}$)/.test(b));
  const prose = blocks.filter((b) => !/^(?:[-*+>]|\d+[.)]) ?/.test(b)), says = (s: string): boolean => citations(s).length > 0;
  const from = prose.some(says) ? prose : blocks.some(says) ? blocks.map((b) => b.replace(/^[>\s]*(?:(?:[-*+]|\d+[.)])\s+)?/gm, '').trim()) : prose.slice(0, 1);
  const all = from.flatMap((b) => b.replace(/\n/g, ' ').replace(/([.!?…]["”’)\]]*)\s+(?=["“‘(]?[\p{Lu}@])/gu, '$1\n').split('\n')), with_ = all.filter(says), pick = with_.length ? with_ : all;
  let out = '';
  for (const s of pick.slice(0, 2)) if (!out || out.length + s.length < ROOM) out = `${out} ${s}`.trim();
  return out;
}
