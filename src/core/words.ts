/** What Custom SRS offers other plugins for the words you meet (reading workflow, section 14): `plugin.words`, asked for each time, since either can be switched off. */
import type { Meaning } from './word-meaning.ts';

export type { Meaning };
/** A word of the base language you have a note for. */
export interface Had { path: string; word: string; meaning: string; reading: string }
export interface Keeping {
  /** What `look` gave, or what you wrote yourself; `sense`: which of its meanings is kept. */
  meaning: Meaning; sense: number;
  /** The sentence of the book, and the link to its place, brackets and all. */
  sentence?: { text: string; reference: string };
  /** How you understand it. */
  reading?: string;
  /** Jargon of a field is a set of its own. */
  set?: string;
}
export interface Words {
  /** Counted up when this changes so that who asks could no longer use it. Left out by the first builds: 1. */
  readonly version?: number;
  /** The dictionaries you have on, in your order; then the word it is made from (`from`). Null: none has it. */
  look(word: string): Promise<Meaning | null>;
  have(word: string): Had | null;
  /** One note for each word, met today, and asked for from then on. `undo` takes the word back, and fails if you have answered it since; `isNew` is false if there was a note already. */
  keep(w: Keeping): Promise<{ path: string; isNew: boolean; undo(): Promise<void> }>;
  /** Puts `text` under My reading; empty takes it out. */
  reading(path: string, text: string): Promise<void>;
  /** Opens the window with what the note of a word says, to correct it. Missing in builds before 2026-12-27. */
  details?(path: string): void;
}

export const WORDS_VERSION = 1;
const PARTS = ['look', 'have', 'keep', 'reading'] as const;
/** What a plugin offers as `words`, if whoever asks can use it. Null: it is off, too old or too new, or has not started. */
export function wordsOf(plugin: unknown): Words | null {
  try {
    const w = (plugin as { words?: Partial<Words> | null } | null | undefined)?.words;
    return w && (w.version ?? WORDS_VERSION) === WORDS_VERSION && PARTS.every((k) => typeof w[k] === 'function') ? w as Words : null;
  } catch { return null; }
}
