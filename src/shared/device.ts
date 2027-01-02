/** Which system this is, for src/core/devices.ts. */
import { Platform } from 'obsidian';
import { systemOf, type System } from '../core/devices.ts';
import { caps } from '../core/keys.ts';
import { system } from './node.ts';

export function systemHere(): System {
  let arch: string | undefined;
  try { arch = system().arch(); } catch { /* a phone */ }
  return systemOf({ isMobile: Platform.isMobile, isIosApp: Platform.isIosApp, isMacOS: Platform.isMacOS, isWin: Platform.isWin, arch });
}
/** The key of most shortcuts; an iPad with a keyboard has Cmd too, and Obsidian says so. */
export const MOD = (): string => (Platform.isMacOS ? 'Cmd' : 'Ctrl');
/** A shortcut on a button or in its name, as this system writes it: *Mod+Enter* is ⌘↵ or Ctrl+↵. */
export const KEY = (key: string): string => caps(key, Platform.isMacOS).map((c) => c.text.replace(/\u2009/gu, '')).join(' ');
/** How Obsidian is started again here. */
export const RELOAD = (): string => (Platform.isMobile ? 'Restart Obsidian' : `Reload Obsidian (${MOD()}+R)`);
