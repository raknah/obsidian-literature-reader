/**
 * The text of a scanned page, as Tesseract reads it. It is kept in a file
 * beside the PDF; the PDF is never changed. What was not read with certainty is known as such, so that no quote is made of it.
 */
import type { Word } from './pdf-shape.ts';
import type { Span, TextItem } from './pdf-text.ts';
import type { Box } from './pdf-trim.ts';

/** One word: text, left edge, baseline, width in points from the top left, and how sure it is, 0 to 100. */
export type ScanWord = [text: string, x: number, base: number, w: number, sure: number];
/** One line: the size of its type in points, and its words. */
export type ScanLine = [h: number, words: ScanWord[]];
/** Pages are counted from 1. A page looked at and found without text is there, empty. */
export interface ScanFile { v: 1; pdf: string; by: string; languages: string; pages: Record<string, ScanLine[]> }

/** A word is sure from here (established on twelve pages of four books: at most one in thirty is below it in clean print). */
export const SURE = 60;
/** A line with fewer sure words than this was not read (2 of 351 lines of clean print are below it, and nearly every line
    with a misread script or lost accents); a page with fewer than `PAGE` is a picture: a manuscript, or a script it does not know. */
const LINE = 0.7, PAGE = 0.4;

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string): string => s.replace(/<[^>]*>/g, '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d?: string, x?: string, n?: string) => (d ? String.fromCodePoint(Number(d)) : x ? String.fromCodePoint(parseInt(x, 16)) : ENTITY[n!] ?? m)).trim();
const numbers = (title: string, key: string): number[] => (new RegExp(`${key} (-?[\\d.]+(?: -?[\\d.]+)*)`).exec(title)?.[1] ?? '').split(' ').filter(Boolean).map(Number);
const round = (v: number): number => Math.round(v * 10) / 10;

/** Tesseract's hOCR of a page drawn `px` pixels wide, whose width is `pt` points. [] when it is not a page of text. */
export function fromHocr(hocr: string, px: number, pt: number): ScanLine[] {
  const k = pt / px, lines: ScanLine[] = [];
  for (const part of hocr.split(/<span class=['"]ocr_(?:line|header|caption|textfloat)['"]/).slice(1)) {
    const title = /title=(["'])(.*?)\1/.exec(part)?.[2] ?? '', [x0, , , y1] = numbers(title, 'bbox'), [a = 0, b = 0] = numbers(title, 'baseline'), [size] = numbers(title, 'x_size');
    if (y1 === undefined || !size) continue;
    const words: ScanWord[] = [];
    for (const m of part.matchAll(/<span class=['"]ocrx_word['"][^>]*?title=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/span>/g)) {
      const text = plain(m[3]), [l, , r] = numbers(m[2], 'bbox');
      if (text && r > l) words.push([text, round(l * k), round((y1 + b + a * ((l + r) / 2 - x0)) * k), round((r - l) * k), numbers(m[2], 'x_wconf')[0] ?? 0]);
    }
    if (words.some((w) => /[\p{L}\p{N}]/u.test(w[0]))) lines.push([round(size * k), words]);
  }
  const all = lines.flatMap((l) => l[1]);
  if (!all.length || all.filter((w) => w[4] >= SURE).length / all.length < PAGE) return [];
  // Tesseract measures each line anew, a little differently; in one size of type they are one size again.
  const sizes = lines.flatMap(([h, w]) => w.map(() => h)).sort((a, b) => a - b), body = sizes[sizes.length >> 1];
  for (const l of lines) if (Math.abs(l[0] - body) < body * 0.15) l[0] = body;
  return lines;
}

/** As PDF.js would hand the page out: each word an item, a space between them. */
export function scanItems(lines: ScanLine[]): TextItem[] {
  return lines.flatMap(([h, words]) => words.flatMap(([str, x, base, w, sure], i): TextItem[] => {
    const y = round(base - h * 0.8), next = words[i + 1];
    return [{ str, hasEOL: !next, x, y, w, h, sure }, ...(next ? [{ str: ' ', hasEOL: false, x: round(x + w), y, w: Math.max(0, round(next[1] - x - w)), h, sure: 100 }] : [])];
  }));
}

/** Where the words of such a page stand: each item is one, and its place is known. */
export function scanWords(items: TextItem[], page: { w: number; h: number }): Word[] {
  return items.flatMap((t, item) => (t.str.trim() ? [{ item, from: 0, to: t.str.length, box: { x: t.x / page.w, y: t.y / page.h, w: t.w / page.w, h: t.h / page.h } }] : []));
}

/** Whether every line a passage touches was read with certainty: one verse in a script it does not know is enough for no. */
export function sure(items: TextItem[], r: Span): boolean {
  let n = 0, good = 0, touched = false;
  for (let i = 0; i < items.length && (i <= r.to.item || touched); i++) {
    const t = items[i];
    touched ||= i >= r.from.item && i <= r.to.item;
    if (t.sure !== undefined && /[\p{L}\p{N}]/u.test(t.str)) { n++; if (t.sure >= SURE) good++; }
    if (!t.hasEOL && i < items.length - 1) continue;
    if (touched && n && good / n < LINE) return false;
    n = good = 0; touched = false;
  }
  return true;
}

/** The box around a passage, for a link that other viewers understand too. */
export function around(rows: { x0: number; x1: number; y0: number; y1: number }[]): Box {
  const x = Math.min(...rows.map((r) => r.x0)), y = Math.min(...rows.map((r) => r.y0));
  return { x, y, w: Math.max(...rows.map((r) => r.x1)) - x, h: Math.max(...rows.map((r) => r.y1)) - y };
}

/** The first word of a page inside a box: from there on a quote is looked for. */
export function firstIn(words: Word[], b: Box): number {
  const w = words.find(({ box }) => { const x = box.x + box.w / 2, y = box.y + box.h / 2; return x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h; });
  return w?.item ?? -1;
}

/** Whether to offer it: a fifth of the pages without text (DEFAULT). A cover and a few plates are no scan. */
export const isScan = (without: number, pages: number): boolean => without > 0 && without >= pages * 0.2;

/** The file beside the PDF; null if it is of another PDF, another version, or damaged. */
export function readScan(text: string, pdf: string): ScanFile | null {
  try {
    const f = JSON.parse(text) as ScanFile;
    if (f?.v !== 1 || f.pdf !== pdf || !f.pages || typeof f.pages !== 'object') return null;
    const word = (w: unknown): boolean => Array.isArray(w) && w.length === 5 && typeof w[0] === 'string' && w.slice(1).every((n) => Number.isFinite(n));
    for (const [n, lines] of Object.entries(f.pages)) if (!/^[1-9]\d*$/.test(n) || !Array.isArray(lines) || !lines.every((l) => Array.isArray(l) && Number.isFinite(l[0]) && Array.isArray(l[1]) && l[1].every(word))) return null;
    return f;
  } catch { return null; }
}
export const scanPath = (pdf: string): string => pdf.replace(/\.pdf$/i, '.text.json');
