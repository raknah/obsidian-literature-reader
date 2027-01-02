/** A note as lines with their places in it, whatever its line ends are. */
export interface Line { text: string; from: number; to: number }

export function linesOf(note: string): Line[] {
  const out: Line[] = [];
  let at = 0;
  for (const l of note.split('\n')) { const text = l.endsWith('\r') ? l.slice(0, -1) : l; out.push({ text, from: at, to: at + text.length }); at += l.length + 1; }
  return out;
}
export const eolOf = (note: string): string => (note.includes('\r\n') ? '\r\n' : '\n');
export const isBlank = (l: Line | undefined): boolean => !!l && !l.text.trim();

/** Last line of the properties at the top, or -1. */
export function propertiesEnd(lines: Line[]): number {
  return lines[0]?.text.trimEnd() === '---' ? lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l.text)) : -1;
}

/** How many signs of a comment a line has. One behind a backslash is none: a quote has its own signs so. */
const percents = (s: string): number => (s.match(/\\.|%%/g) ?? []).filter((x) => x === '%%').length;

/** A line that opens code: what stands before its sign, and the sign. With such signs again behind it, it is code inside a line. */
const opens = (s: string): RegExpExecArray | null => /^(\s*(?:> ?)*)(`{3,}(?!.*`)|~{3,})/.exec(s);
const shuts = (sign: string): RegExp => new RegExp(`^\\s*(?:> ?)*\\${sign[0]}{${sign.length},}\\s*$`);

/** Stretches whose inside is not Markdown: code, formulas and comments over several lines. First and last line of each. */
export function fences(lines: Line[], start = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let i = start; i < lines.length; i++) {
    const t = lines[i].text, code = opens(t);
    let end: ((s: string) => boolean) | null = null;
    if (code) end = (s) => shuts(code[2]).test(s);
    else if (/^\s*\$\$/.test(t) && !/\$\$.*\$\$/.test(t)) end = (s) => /\$\$\s*$/.test(s);
    else if (percents(t) % 2) end = (s) => percents(s) > 0;
    if (!end) continue;
    let j = i + 1;
    while (j < lines.length && !end(lines[j].text)) j++;
    if (j === lines.length && !code) continue; // an unclosed formula or comment is just text
    out.push([i, Math.min(j, lines.length - 1)]);
    i = j;
  }
  return out;
}
/** The stretch that ends with this line. Code that is never closed reaches to the last line and ends nowhere. */
function endsAt(lines: Line[], start: number, line: number): [number, number] | undefined {
  return fences(lines, start).find(([a, b]) => { const code = opens(lines[a].text); return b === line && (!code || (b > a && shuts(code[2]).test(lines[b].text))); });
}
/** Whether the cursor stands behind what closes code or a formula: a reference there goes on the line below (`joined`). */
export function behindCode(note: string, cursor: number): boolean {
  const lines = linesOf(note), i = lines.findIndex((l) => cursor <= l.to);
  return i >= 0 && note.slice(lines[i].from, cursor).trimEnd() === lines[i].text.trimEnd() && !!endsAt(lines, propertiesEnd(lines) + 1, i);
}
/** What you wrote, and a reference behind it. Code and a formula close only on a line of their own, so there it goes on the next one; what you left open is closed first, or the rest of the note would be code. */
export function joined(words: string, reference: string): string {
  const lines = linesOf(words), eol = eolOf(words), last = lines.length - 1, all = fences(lines);
  if (endsAt(lines, 0, last)) return words + eol + reference;
  const code = all.at(-1)?.[1] === last ? opens(lines[all.at(-1)![0]].text) : null;
  const formula = code ? null : lines.map((l, i) => (all.some(([a, b]) => i >= a && i <= b) || /\$\$.*\$\$/.test(l.text) ? null : /^(\s*)(\$\$)/.exec(l.text))).find((m) => m), open = code ?? formula;
  return open ? [words, open[1] + open[2], reference].join(eol) : `${words} ${reference}`;
}
/** Your words as one paragraph: the empty lines between them go, those inside code stay. */
export function oneBlock(words: string): string {
  const lines = linesOf(words), code = fences(lines).filter(([a]) => opens(lines[a].text));
  return lines.filter((l, i) => !isBlank(l) || code.some(([a, b]) => i > a && i < b)).map((l) => l.text).join('\n');
}
