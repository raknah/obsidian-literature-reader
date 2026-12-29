/** How a book or a PDF is set for reading: what can be chosen, in which steps, and what of it is kept. */

export const PAPERS = ['theme', 'white', 'sepia', 'night'] as const;
export type Paper = (typeof PAPERS)[number];
export const PAPER_NAMES: Record<Paper, string> = { theme: 'As the theme', white: 'White', sepia: 'Sepia', night: 'Night' };
export const paperOf = (v: unknown): Paper => (PAPERS.includes(v as Paper) ? v as Paper : 'theme');

/** How heavy the letters are. */
export const WEIGHTS = { 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' } as const;
export type Weight = keyof typeof WEIGHTS;
const ALL = [300, 400, 500, 600, 700] as const satisfies readonly Weight[];
/** What a font has of them. `own` false: only regular and bold, as most typefaces for books; what lies between is drawn, with a hairline around each letter. */
export interface Grades { all: readonly Weight[]; own: boolean }
export const GRADES: Grades = { all: ALL, own: true };
/** `wide`: how wide a text stands in it at a weight. As wide as its neighbour means the same letters: that step would do nothing. */
export function gradesOf(wide: (w: Weight) => number): Grades {
  const at = new Map(ALL.map((w) => [w, wide(w)])), same = (a: Weight, b: Weight): boolean => Math.abs(at.get(a)! - at.get(b)!) < 0.01;
  if (same(400, 500)) return { all: [400, 500, 600, 700], own: false };
  return { all: ALL.filter((w) => !(w === 300 && same(300, 400)) && !(w === 600 && (same(500, 600) || same(600, 700)))), own: true };
}
/** The one of them that is nearest. */
export const graded = (w: number, g: Grades): Weight => g.all.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));
/** The hairline of a drawn step of 100, in ems. */
const HAIR = 0.012;

/** An EPUB, the same for all. `font`: '' is that of your notes; `weight`: null as your notes; `par`: the space after a paragraph in ems, null as the book has it. */
export interface BookLook { size: number; font: string; weight: Weight | null; line: number; width: number; par: number | null; letters: number; words: number; align: 'left' | 'both'; hyphens: boolean; paper: Paper }
export const BOOK_LOOK: Readonly<BookLook> = { size: 1, font: '', weight: null, line: 1.6, width: 1, par: null, letters: 0, words: 0, align: 'left', hyphens: true, paper: 'theme' };

/** Least, most, and one step. */
export interface Range { least: number; most: number; step: number }
export const RANGES = {
  size: { least: 0.6, most: 3, step: 0.1 },
  line: { least: 1.1, most: 2.6, step: 0.1 },
  width: { least: 0.4, most: 2, step: 0.1 },
  par: { least: 0, most: 3, step: 0.2 },
  letters: { least: 0, most: 0.2, step: 0.01 },
  words: { least: 0, most: 0.6, step: 0.05 },
} as const satisfies Partial<Record<keyof BookLook, Range>>;
/** Every PDF, against the letters of your notes; and one PDF alone, which may be wider than its pane. */
export const PDF_ALL: Range = { least: 0.6, most: 1.8, step: 0.1 }, PDF_ONE: Range = { least: 0.2, most: 5, step: 0.1 };

const round = (v: number): number => Math.round(v * 1000) / 1000;
export const within = (v: number, r: Range): number => round(Math.min(r.most, Math.max(r.least, v)));
/** So near a step, in parts of it, a value counts as standing on it: a smaller change is not seen. */
const ON = 0.2;
/** The next round value above or below; null: there is none. */
export function stepped(v: number, dir: number, r: Range): number | null {
  const n = v / r.step, to = within((dir > 0 ? Math.floor(n + ON) + 1 : Math.ceil(n - ON) - 1) * r.step, r);
  return Math.abs(to - v) < r.step * ON || (to > v) !== (dir > 0) ? null : to;
}

/** The name of a font as it may stand in a style; '' if nothing of it is left. */
export const fontName = (v: unknown): string => (typeof v === 'string' ? v.replace(/["'\\;{}<>()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) : '');

/** What is on the disk, made whole: another version or another device may have written it. */
export function bookLook(saved: unknown): BookLook {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const num = (k: keyof typeof RANGES, or: number): number => (typeof s[k] === 'number' && Number.isFinite(s[k]) ? within(s[k], RANGES[k]) : or);
  return {
    size: num('size', BOOK_LOOK.size), font: fontName(s.font), weight: ALL.find((w) => w === s.weight) ?? null, line: num('line', BOOK_LOOK.line), width: num('width', BOOK_LOOK.width),
    par: typeof s.par === 'number' ? num('par', 0) : null, letters: num('letters', 0), words: num('words', 0),
    align: s.align === 'both' ? 'both' : 'left', hyphens: s.hyphens !== false, paper: paperOf(s.paper),
  };
}
/** Only what differs from how it comes: a later default reaches whoever has not chosen. */
export function changed(l: BookLook): Partial<BookLook> { return Object.fromEntries(Object.entries(l).filter(([k, v]) => v !== BOOK_LOOK[k as keyof BookLook])); }

/** What the text of a book is set with; null: the variable is taken away. */
export function styleOf(l: BookLook, g: Grades = GRADES): Record<string, string | null> {
  const w = l.weight === null ? null : graded(l.weight, g), drawn = !g.own && w !== null && w < 700 ? w - 400 : 0;
  return {
    '--pdfr-size': String(l.size), '--pdfr-line': String(l.line), '--pdfr-letters': `${l.letters}em`, '--pdfr-words': `${l.words}em`,
    '--pdfr-align': l.align === 'both' ? 'justify' : 'start', '--pdfr-hyphens': l.hyphens ? 'auto' : 'manual',
    '--pdfr-par': l.par === null ? null : `${l.par}em`, '--pdfr-face': l.font ? `"${l.font}", var(--font-text), serif` : null,
    '--pdfr-weight': w === null ? null : String(drawn ? 400 : w), '--pdfr-hair': drawn ? `${Math.round(drawn * HAIR * 10) / 1000}em` : null,
    // Bold words of the book stay bolder than the rest. A font with two weights would show a 500 or less as its regular one.
    '--pdfr-bold': w === null && g.own ? null : String(g.own && w ? w + 200 : w === 700 ? 900 : 700),
  };
}
/** How much room a letter takes, for guessing how tall a section is that is not drawn yet. */
export const roomOf = (l: BookLook): number => l.size ** 2 * l.line * (1 + l.letters * 2);

/** Fonts made for reading that come with some system or are often added; only those that are there are offered. */
export const FACES = ['Charter', 'Iowan Old Style', 'Palatino', 'Palatino Linotype', 'Georgia', 'Baskerville', 'Hoefler Text', 'Cambria', 'Literata', 'EB Garamond', 'Source Serif 4', 'Times New Roman',
  'Avenir Next', 'Helvetica Neue', 'Optima', 'Segoe UI', 'Verdana', 'Inter', 'Atkinson Hyperlegible', 'OpenDyslexic'];

/** How large a PDF stands: as wide as the pane, a whole page in it, or its letters against those of your notes. */
export type Fit = 'width' | 'page' | number;
export const fitOf = (v: unknown): Fit | undefined => (v === 'width' || v === 'page' ? v : typeof v === 'number' && Number.isFinite(v) ? within(v, PDF_ONE) : undefined);
export const percent = (v: number): string => `${Math.round(v * 100)} %`;
