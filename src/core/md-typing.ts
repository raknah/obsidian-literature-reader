/** What Obsidian's editor does while you type, for a plain field: pairs, marks around a selection, bold, italic and links. Checked against Obsidian 1.16. Emphasis is written with asterisks. */
/** `insert` takes the place of `from` to `to`; `select` is the selection afterwards. */
export interface Edit { from: number; to: number; insert: string; select: [number, number] }
/** `at`: where the link stands in the text. `shown`: the words it shows, if they are not to be the note's name. */
export interface Linking { at: [number, number]; query: string; shown?: string; before?: string; after?: string }

const CLOSES: Record<string, string> = { '[': ']', '(': ')', '{': '}', '"': '"', "'": "'", '`': '`' };
const WRAPS: Record<string, string> = { ...CLOSES, '*': '*', '_': '_', '=': '=', '~': '~', '$': '$', '%': '%' };
const LETTER = /[\p{L}\p{M}\p{N}_]/u;
const letter = (c: string): boolean => LETTER.test(c);
const move = (at: number): Edit => ({ from: at, to: at, insert: '', select: [at, at] });
const lineOf = (text: string, at: number): number => text.lastIndexOf('\n', at - 1) + 1;

/** A sign or Backspace; null: the field does what it always does. */
export function typeKey(text: string, from: number, to: number, key: string): Edit | null {
  if (from !== to) return Object.hasOwn(WRAPS, key) ? { from, to, insert: key + text.slice(from, to) + WRAPS[key], select: [from + 1, to + 1] } : null;
  const prev = text.charAt(from - 1), next = text.charAt(from);
  if (key === 'Backspace') return prev && next && (CLOSES[prev] ?? (prev === '*' ? '*' : '')) === next ? { from: from - 1, to: from + 1, insert: '', select: [from - 1, from - 1] } : null;
  const pair: Edit = { from, to, insert: key + CLOSES[key], select: [from + 1, from + 1] };
  if (key === '[' || key === '(' || key === '{') return !next || /[\s)\]}:;>]/.test(next) ? pair : null;
  if (key === ']' || key === ')' || key === '}') return next === key ? move(from + 1) : null;
  // The marks Cmd+B has put there may be typed too.
  if (key === '*') return next === '*' && /\S/.test(prev) ? move(from + 1) : null;
  if (key !== '"' && key !== "'" && key !== '`') return null;
  if (next === key) return move(from + 1);
  // An apostrophe, or the end of what was opened without its other half.
  const open = key !== "'" && text.slice(lineOf(text, from), from).split(key).length % 2 === 0;
  return letter(prev) || letter(next) || prev === key || open ? null : pair;
}

/** Asterisks that open and close bold (2) or italic (1) on a line: where the marks stand. */
interface Marked { from: number; open: number; close: number; to: number }
const has = (run: number, n: number): boolean => run === 3 || run === n;
function marked(text: string, start: number, n: number): Marked[] {
  const end = text.indexOf('\n', start), out: Marked[] = [], line = text.slice(start, end < 0 ? undefined : end);
  let open: number | null = null;
  for (const m of line.matchAll(/\*+/g)) {
    const run = m[0].length, at = start + m.index;
    if (!has(run, n)) continue;
    if (open !== null && /\S/.test(line.charAt(m.index - 1))) { out.push({ from: open - n, open, close: at, to: at + n }); open = null; }
    else if (/\S/.test(line.charAt(m.index + run))) open = at + run;
  }
  return out;
}

interface Change { from: number; to: number; insert: string }
/** Several changes as one, so that one Cmd+Z takes it back. `select` is in the old text; its ends stay inside marks that are put there. */
function joined(text: string, all: Change[], select: [number, number]): Edit {
  const list = [...all].sort((a, b) => a.from - b.from || a.to - b.to), from = list[0].from, to = Math.max(...list.map((c) => c.to));
  let insert = '', at = from;
  for (const c of list) { insert += text.slice(at, c.from) + c.insert; at = c.to; }
  const place = (p: number, after: boolean): number => {
    let by = 0;
    for (const c of list) {
      if (c.from > p || (c.from === p && c.to === p && !after)) continue;
      by += c.insert.length - (Math.min(c.to, p) - c.from);
    }
    return p + by;
  };
  const a = place(select[0], true);
  return { from, to, insert: insert + text.slice(at, to), select: [a, Math.max(a, place(select[1], false))] };
}

/** Bold or italic, on and off: the selection, each of its lines for itself; without one the word at the cursor. */
export function toggle(text: string, from: number, to: number, mark: '**' | '*'): Edit {
  const n = mark.length, off = (m: Marked): Change[] => [{ from: m.from, to: m.open, insert: '' }, { from: m.close, to: m.to, insert: '' }];
  if (from === to) {
    const before = /\**$/.exec(text.slice(0, from))![0].length, after = /^\**/.exec(text.slice(from))![0].length;
    if (before === after && has(before, n)) return { from: from - n, to: from + n, insert: '', select: [from - n, from - n] };
    const m = marked(text, lineOf(text, from), n).find((x) => x.open <= from && from <= x.close);
    // At the end of what is bold you goe on without it.
    if (m) return m.close === from ? move(m.to) : joined(text, off(m), [from, from]);
    let a = from, b = from;
    while (letter(text.charAt(a - 1))) a--;
    while (letter(text.charAt(b))) b++;
    const at = from + n;
    return { from: a, to: b, insert: mark + text.slice(a, b) + mark, select: [at, at] };
  }
  const parts: { a: number; b: number; within?: Marked; over: Marked[] }[] = [];
  for (let start = lineOf(text, from); start < to;) {
    const nl = text.indexOf('\n', start), end = nl < 0 ? text.length : nl, line = text.slice(start, end), body = start + /^\s*(?:(?:[-*+]|\d+[.)]|>)\s+)*/.exec(line)![0].length;
    let a = Math.max(from, body), b = Math.min(to, end);
    while (a < b && /\s/.test(text.charAt(a))) a++;
    while (b > a && /\s/.test(text.charAt(b - 1))) b--;
    if (a < b) { const all = marked(text, start, n); parts.push({ a, b, within: all.find((m) => m.from <= a && b <= m.to), over: all.filter((m) => m.from <= b && a <= m.to) }); }
    start = end + 1;
  }
  if (!parts.length) return { from, to: from, insert: '', select: [from, to] };
  const first = parts[0], last = parts.at(-1)!;
  if (parts.every((p) => p.within)) return joined(text, [...new Map(parts.map((p) => [p.within!.from, p.within!])).values()].flatMap(off), [Math.max(first.a, first.within!.open), Math.min(last.b, last.within!.close)]);
  // What is bold in it already becomes one with the rest.
  const spans = parts.map((p) => ({ ...p, a: Math.min(p.a, ...p.over.map((m) => m.from)), b: Math.max(p.b, ...p.over.map((m) => m.to)) }));
  return joined(text, spans.flatMap((p) => [{ from: p.a, to: p.a, insert: mark }, ...p.over.flatMap(off), { from: p.b, to: p.b, insert: mark }]), [spans[0].a, spans.at(-1)!.b]);
}

/** A link to a page: the cursor stands where the address goes, or without a selection where the words go. Pressed again on an empty one, it goes. */
export function webLink(text: string, from: number, to: number): Edit {
  const said = text.slice(from, to);
  if (!said) for (const [a, b] of [['[', ']()'], ['[](', ')']]) if (text.slice(0, from).endsWith(a) && text.startsWith(b, from)) return { from: from - a.length, to: from + b.length, insert: '', select: [from - a.length, from - a.length] };
  const at = from + 1 + (said ? said.length + 2 : 0);
  return { from, to, insert: `[${said}]()`, select: [at, at] };
}

/** The link you are writing: the name up to the cursor, or the words you had selected when you put the brackets around them. */
export function linkingAt(text: string, from: number, to: number): Linking | null {
  const said = text.slice(from, to), words = said.trim();
  if (words && !/[[\]\n|]/.test(said) && text.slice(0, from).endsWith('[[') && text.startsWith(']]', to))
    return { at: [from - 2, to + 2], query: words, shown: words, before: /^\s*/.exec(said)![0], after: /\s*$/.exec(said)![0] };
  const m = /\[\[([^[\]\n|]*)$/.exec(text.slice(0, from));
  if (!m) return null;
  const rest = /^[^[\]\n|]*(?:\|([^[\]\n]*))?\]\]/.exec(text.slice(from));
  return { at: [m.index, from + (rest?.[0].length ?? 0)], query: m[1].trim(), ...(rest?.[1] ? { shown: rest[1] } : {}) };
}
/** One link to `note` there, and the cursor after it. What you had selected stays what is read. */
export function linkTo(l: Linking, note: string): Edit {
  const insert = `${l.before ?? ''}[[${note}${l.shown && l.shown !== note ? `|${l.shown}` : ''}]]`, at = l.at[0] + insert.length;
  return { from: l.at[0], to: l.at[1], insert: insert + (l.after ?? ''), select: [at, at] };
}
