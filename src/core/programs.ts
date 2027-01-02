/**
 * The free programs you install yourself, on each system: where they lie, and how you get them. And what a text calls the
 * computer it is read on, so that none says "this Mac" on Windows.
 */
import type { System } from './devices.ts';

/** `folder`: what its installer for Windows calls its own. The ids of winget were looked up in its public list on 2027-01-02. */
const PROGRAMS = {
  pandoc: { brew: 'pandoc', winget: 'JohnMacFarlane.Pandoc', linux: 'pandoc', folder: 'Pandoc' },
  tesseract: { brew: 'tesseract', winget: 'tesseract-ocr.tesseract', linux: 'tesseract-ocr or tesseract', folder: 'Tesseract-OCR' },
} as const;
export type Program = keyof typeof PROGRAMS;
export const folderOf = (p: Program): string => PROGRAMS[p].folder;

const isMac = (on: System): boolean => on === 'mac' || on === 'mac-intel', isPhone = (on: System): boolean => on === 'ios' || on === 'android';
export const hereOn = (on: System): string => (isMac(on) ? 'on this Mac' : isPhone(on) ? 'on this device' : 'on this computer');
/** The button that shows a file where it lies. */
export const showOn = (on: System): string => (isMac(on) ? 'Show in Finder' : on === 'windows' ? 'Show in File Explorer' : 'Show in its folder');

/** What you type to get it; null where no one line is right for everybody. */
export const lineFor = (p: Program, on: System): string | null => (isMac(on) ? `brew install ${PROGRAMS[p].brew}` : on === 'windows' ? `winget install ${PROGRAMS[p].winget}` : null);
export function getIt(p: Program, on: System): string {
  const line = lineFor(p, on);
  return line ? `In Terminal: ${line}` : isPhone(on) ? 'It is a program for a computer.' : `Install it with your package manager. The package is called ${PROGRAMS[p].linux}.`;
}
/** More languages for Tesseract. */
export const moreLanguages = (on: System): string => (isMac(on) ? 'brew install tesseract-lang'
  : on === 'windows' ? 'put their files, such as deu.traineddata from github.com/tesseract-ocr/tessdata_fast, into the folder tessdata of Tesseract'
    : on === 'linux' ? 'with your package manager, in packages such as tesseract-ocr-deu' : 'on your computer');

const USUAL = ['/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', '/usr/bin'];
/**
 * Every file this program may be, most likely first. `env`: what the system says under a name. On Windows the usual folders
 * come before PATH: an Obsidian that was open during the installation still has the old PATH. What is no whole path in PATH
 * is left out: it would mean whatever folder Obsidian was started in.
 */
export function filesFor(name: string, on: System, env: (name: string) => string, folder?: string): string[] {
  if (isPhone(on)) return [];
  const win = on === 'windows', slash = win ? '\\' : '/', whole = win ? /^(?:[a-z]:[\\/]|\\\\)/i : /^\//;
  const roots = ['ProgramFiles', 'LOCALAPPDATA'].map(env).filter(Boolean), local = env('LOCALAPPDATA');
  const usual = !win ? USUAL : [
    ...(local ? [`${local}\\Microsoft\\WinGet\\Links`] : []), ...roots.slice(0, 1).map((r) => `${r}\\WinGet\\Links`),
    ...(folder ? [...roots, ...(local ? [`${local}\\Programs`, `${local}\\Apps`] : [])].map((r) => `${r}\\${folder}`) : []),
  ];
  const path = env('PATH').split(win ? ';' : ':').map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter((d) => whole.test(d)).map((d) => d.replace(win ? /[\\/]+$/ : /\/+$/, ''));
  return [...new Set([...usual, ...path].map((d) => `${d}${slash}${name}${win ? '.exe' : ''}`))];
}
