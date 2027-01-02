/** Node's own modules, which only the desktop app has: each is loaded when it is needed, and never on a phone or tablet. */
import { Platform } from 'obsidian';

declare const require: { (n: 'fs'): typeof import('fs'); (n: 'os'): typeof import('os'); (n: 'path'): typeof import('path'); (n: 'child_process'): typeof import('child_process') };

const PHONE = 'This works only on a computer';
export function files(): typeof import('fs') { if (!Platform.isDesktop) throw new Error(PHONE); return require('fs'); }
export function system(): typeof import('os') { if (!Platform.isDesktop) throw new Error(PHONE); return require('os'); }
export function paths(): typeof import('path') { if (!Platform.isDesktop) throw new Error(PHONE); return require('path'); }
export function programs(): typeof import('child_process') { if (!Platform.isDesktop) throw new Error(PHONE); return require('child_process'); }
/** What the system tells every program, such as where programs lie. */
export const environment = (name: string): string => (Platform.isDesktop && (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[name]) || '';
