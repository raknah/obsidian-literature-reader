/** The parts of PDF.js that are used here. Obsidian hands its own copy over without types. */
import type { RawItem } from '../core/pdf-text.ts';

export interface Viewport { width: number; height: number; transform: number[] }
export interface Drawing { promise: Promise<void>; cancel(): void }
/** What a page is drawn with: which operation, and what it is given. */
export interface Operations { fnArray: number[]; argsArray: unknown[] }
export interface Annotation { subtype?: string; rect?: [number, number, number, number]; url?: unknown; dest?: unknown }
export interface PdfPage {
  getViewport(o: { scale: number; offsetX?: number; offsetY?: number }): Viewport;
  render(o: { canvas: HTMLCanvasElement; canvasContext: CanvasRenderingContext2D | null; viewport: Viewport }): Drawing;
  getTextContent(): Promise<{ items: RawItem[] }>;
  getOperatorList(): Promise<Operations>;
  getAnnotations(): Promise<Annotation[]>;
  cleanup?(): void;
}
export interface OutlineItem { title?: string; dest?: unknown; items?: OutlineItem[] }
export interface PdfDocument {
  numPages: number;
  getPage(page: number): Promise<PdfPage>;
  getPageLabels(): Promise<string[] | null>;
  getMetadata(): Promise<{ info?: { Title?: string; Author?: string } } | null>;
  getOutline(): Promise<OutlineItem[] | null>;
  getDestination(name: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
  destroy?(): Promise<void>;
  loadingTask?: { destroy?(): Promise<void> };
}
export type Ops = Record<string, number> & { showText: number };
export interface PdfLib {
  OPS: Ops;
  getDocument(o: object): { promise: Promise<PdfDocument> };
  TextLayer: new (o: { textContentSource: unknown; container: HTMLElement; viewport: Viewport }) => { render(): Promise<unknown>; textDivs: HTMLElement[] };
}

declare global {
  /** Every window of Obsidian has them, a popped-out one too; its types leave them out. */
  interface Window { createEl: typeof createEl; createDiv: typeof createDiv }
}
