/** Search through the whole PDF, page by page, so that the first results show while the rest is still being read. */
import { find } from '../core/pdf-find.ts';
import type { Span } from '../core/pdf-text.ts';
import { down, type Doc } from './engine.ts';

export interface Hit { page: number; range: Span; y: number }

export class Search {
  hits: Hit[] = [];
  at = 0;
  private doc: Pick<Doc, 'pages' | 'items'> & { deep?: boolean; height?(page: number): number };
  private found: (hits: Hit[], done: boolean) => void;
  private turn = 0;

  constructor(doc: Search['doc'], found: Search['found']) { this.doc = doc; this.found = found; }

  /** How many there are; 0 if you have typed on meanwhile. */
  async run(text: string): Promise<number> {
    const turn = ++this.turn;
    this.hits = []; this.at = 0;
    if (text.trim().length < 2) { this.found([], true); return 0; }
    for (let from = 1; from <= this.doc.pages; from += 20) {
      const pages = Array.from({ length: Math.min(20, this.doc.pages - from + 1) }, (_, i) => from + i);
      const texts = await Promise.all(pages.map((p) => this.doc.items(p).catch(() => [])));
      if (turn !== this.turn) return 0;
      const before = this.hits.length;
      pages.forEach((page, i) => { for (const range of find(texts[i], text)) this.hits.push({ page, range, y: down(this.doc, texts[i][range.from.item], range.from.offset) / (this.doc.height?.(page) ?? 1) }); });
      if (this.hits.length > before) this.found(this.hits, false);
    }
    this.found(this.hits, true);
    return this.hits.length;
  }

  next(step: 1 | -1): void { if (this.hits.length) this.at = (this.at + step + this.hits.length) % this.hits.length; }
  stop(): void { this.turn++; this.hits = []; }
}
