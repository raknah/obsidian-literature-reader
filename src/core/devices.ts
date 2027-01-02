/**
 * What cannot be done on which device. Nothing disappears without a word: where somebody would press, one
 * sentence says what cannot be done, why, and what works instead. Every exception of a plugin is in this list.
 */
export type System = 'mac' | 'mac-intel' | 'windows' | 'linux' | 'ios' | 'android';
export const SYSTEMS: readonly System[] = ['mac', 'mac-intel', 'windows', 'linux', 'ios', 'android'];

/** Obsidian's Platform, as far as it is needed; `arch` is the processor, where a computer can say it. */
export interface Device { isMobile: boolean; isIosApp?: boolean; isMacOS?: boolean; isWin?: boolean; arch?: string }
export function systemOf(d: Device): System {
  if (d.isMobile) return d.isIosApp ? 'ios' : 'android';
  if (d.isMacOS) return d.arch === 'x64' ? 'mac-intel' : 'mac';
  return d.isWin ? 'windows' : 'linux';
}

const HERE: Record<System, string> = { mac: 'on this Mac', 'mac-intel': 'on a Mac with an Intel processor', windows: 'on Windows', linux: 'on Linux', ios: 'on an iPhone or iPad', android: 'on Android' };
const mobile: readonly System[] = ['ios', 'android'];

interface Exception { what: string; not: readonly System[]; needs: string; instead: string }
const EXCEPTIONS = {
  /** Custom SRS, sentence sessions. A phone dictates with its keyboard (said-line.ts). */
  speak: {
    what: 'Speaking a sentence', not: ['mac-intel', 'windows', 'linux'],
    needs: 'It needs the speech recognition of macOS on a Mac with Apple silicon.', instead: 'Type the sentence instead.',
  },
  /** Custom SRS, a language model on the same device. One on a server of your works everywhere. */
  model: {
    what: 'Having sentences written or corrected', not: mobile,
    needs: 'The language model runs on your computer.', instead: 'Do it there, or enter the address of a server this device can reach in Settings > Languages.',
  },
  /** Canvas Tools. */
  scroll: {
    what: 'Scroll mode', not: mobile,
    needs: 'It is for a mouse wheel or a trackpad.', instead: 'Move the canvas with a finger, and zoom with two.',
  },
  /** Literature Reader, while a transcript is corrected. */
  words: {
    what: 'Suggesting words of every language', not: ['windows', 'linux', 'ios', 'android'],
    needs: 'The spelling of macOS, which knows over thirty languages, is not there.', instead: 'English, German and Sanskrit (IAST) come with the reader; for another language, put a list into the folder below.',
  },
} satisfies Record<string, Exception>;
export type Task = keyof typeof EXCEPTIONS;
export const TASKS = Object.keys(EXCEPTIONS) as Task[];

/** The sentence to show where you would press; null where it can be done. */
export function cannot(task: Task, on: System): string | null {
  const x: Exception = EXCEPTIONS[task];
  return x.not.includes(on) ? `${x.what} cannot be done ${HERE[on]}. ${x.needs} ${x.instead}` : null;
}
