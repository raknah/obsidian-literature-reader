/** Links to a place in a PDF, in the two forms PDF++ writes: a text selection, or a box in points from the bottom left. */
import type { Span } from './pdf-text.ts';

export interface PdfLink { path: string; page: number; range?: Span; rect?: [number, number, number, number]; color?: string }

export function parseLink(link: string): PdfLink | null {
  const m = /^(.*?\.pdf)#(.*)$/i.exec(link.split('|')[0]);
  if (!m) return null;
  const q = new Map(m[2].split('&').map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)] as const; }));
  const page = Number(q.get('page'));
  if (!Number.isInteger(page) || page < 1) return null;
  const four = (k: string): number[] | null => { const v = q.get(k)?.split(',').map(Number); return v?.length === 4 && v.every((n) => Number.isFinite(n)) ? v : null; };
  const s = four('selection'), r = four('rect'), out: PdfLink = { path: m[1], page };
  if (s) out.range = { from: { item: s[0], offset: s[1] }, to: { item: s[2], offset: s[3] } };
  if (r) out.rect = r as [number, number, number, number];
  if (q.get('color')) out.color = q.get('color');
  return out;
}

export function formatLink(l: PdfLink): string {
  const r = l.range;
  return `${l.path}#page=${l.page}${r ? `&selection=${r.from.item},${r.from.offset},${r.to.item},${r.to.offset}` : ''}${l.rect ? `&rect=${l.rect.join(',')}` : ''}${l.color ? `&color=${l.color}` : ''}`;
}

/** The same passage, whatever the colour and however the PDF is named. */
export const samePlace = (a: PdfLink, b: PdfLink): boolean => JSON.stringify([a.page, a.range, a.rect]) === JSON.stringify([b.page, b.range, b.rect]);

/** The passage named by its page, for a sentence of your: it has no colour, since only the highlight has one. */
export const formatReference = (l: PdfLink, label: string): string => `[[${formatLink({ ...l, color: undefined })}|${label.replace(/[[\]|]/g, '')}]]`;
