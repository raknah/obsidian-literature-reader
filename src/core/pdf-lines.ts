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

/** Stretches whose inside is not Markdown: code, formulas and comments over several lines. First and last line of each. */
export function fences(lines: Line[], start = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let i = start; i < lines.length; i++) {
    const t = lines[i].text, code = /^\s*(?:> ?)*(`{3,}|~{3,})/.exec(t);
    let end: ((s: string) => boolean) | null = null;
    if (code) end = (s) => new RegExp(`^\\s*(?:> ?)*\\${code[1][0]}{${code[1].length},}\\s*$`).test(s);
    else if (/^\s*\$\$/.test(t) && !/\$\$.*\$\$/.test(t)) end = (s) => /\$\$\s*$/.test(s);
    else if ((t.match(/%%/g) ?? []).length % 2) end = (s) => s.includes('%%');
    if (!end) continue;
    let j = i + 1;
    while (j < lines.length && !end(lines[j].text)) j++;
    if (j === lines.length && !code) continue; // an unclosed formula or comment is just text
    out.push([i, Math.min(j, lines.length - 1)]);
    i = j;
  }
  return out;
}
