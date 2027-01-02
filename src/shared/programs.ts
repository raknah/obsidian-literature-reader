/** src/core/programs.ts for the computer this runs on. */
import { Platform } from 'obsidian';
import { filesFor, folderOf, getIt, hereOn, lineFor, moreLanguages, showOn, type Program } from '../core/programs.ts';
import { systemHere } from './device.ts';
import { environment, files } from './node.ts';

/** "on this Mac", or "on this computer". */
export const onThis = (): string => hereOn(systemHere());
export const showThere = (): string => showOn(systemHere());
export const installLine = (p: Program): string | null => lineFor(p, systemHere());
export const howToGet = (p: Program): string => getIt(p, systemHere());
export const howToGetLanguages = (): string => moreLanguages(systemHere());

/** Where a program of this name is installed here, the likeliest first; empty on a phone. */
export function installed(name: string): string[] {
  return Platform.isDesktop ? filesFor(name, systemHere(), environment, name === 'pandoc' || name === 'tesseract' ? folderOf(name) : undefined).filter((f) => files().existsSync(f)) : [];
}
/** What such a program is told of the system. On Windows all of it, since a program finds its own folders there by it; elsewhere only `little`. */
export function surroundings(little: Record<string, string>, always: Record<string, string> = {}): Record<string, string | undefined> {
  return { ...(Platform.isWin ? (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env : little), ...always };
}
