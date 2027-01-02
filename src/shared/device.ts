/** Which system this is, for src/core/devices.ts. */
import { Platform } from 'obsidian';
import { systemOf, type System } from '../core/devices.ts';
import { system } from './node.ts';

export function systemHere(): System {
  let arch: string | undefined;
  try { arch = system().arch(); } catch { /* a phone */ }
  return systemOf({ isMobile: Platform.isMobile, isIosApp: Platform.isIosApp, isMacOS: Platform.isMacOS, isWin: Platform.isWin, arch });
}
/** The key of most shortcuts; an iPad with a keyboard has Cmd too, and Obsidian says so. */
export const MOD = (): string => (Platform.isMacOS ? 'Cmd' : 'Ctrl');
/** How Obsidian is started again here. */
export const RELOAD = (): string => (Platform.isMobile ? 'Restart Obsidian' : `Reload Obsidian (${MOD()}+R)`);
