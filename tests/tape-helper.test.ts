// Literature Reader: how somebody gets the program that writes recordings down on a Mac. The plugin shows a line for Terminal and never runs one.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapter, clipboard, obsidian } from './adapter.ts';
import { vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default, { ReaderSettings } = adapter<any>('src/literature-reader/settings.ts'), { HELPER_LINE, HELPER_PAGE, Tapes } = adapter<any>('src/literature-reader/tapes.ts');
const NONE = { ffmpeg: null, whisper: null, model: null }, rest = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
/** The settings as they stand on this computer: its system, whether it can have the program, and where programs lie. */
function settings(t: TestContext, is: Record<string, boolean>, fits: boolean): { home: string; draw(): any } {
  const home = mkdtempSync(join(tmpdir(), 'tape-helper-')), was = { isMacOS: true, isWin: false, isLinux: false };
  Object.assign(obsidian.Platform, { ...was, isMacOS: false }, is); t.after(() => { Object.assign(obsidian.Platform, was); rmSync(home, { recursive: true, force: true }); });
  const p = new Reader(vault({})); p.data = {}; p.wire(); p.scans.tesseract = async () => null; p.tongues.speller.start = async () => ({ codes: [], his: [] }); p.tapes.folder = () => home; p.tapes.tools = () => NONE; p.tapes.fits = () => fits;
  const tab = new ReaderSettings(p.app, p);
  return { home, draw: () => { tab.update(); return tab.containerEl.all().find((e: any) => e.dataset.setting === 'Writing recordings down'); } };
}

test('a Mac without the program: the line for Terminal, whole, to copy; what it is; and Look again finds it', async (t) => {
  const s = settings(t, { isMacOS: true }, true), row = s.draw();
  assert.equal(row.querySelector('code').text, HELPER_LINE); assert.match(row.textContent, /Open Terminal, paste this line/);
  assert.equal(row.querySelector('a').attrs.href, HELPER_PAGE);
  clipboard.length = 0; await row.button('Copy').press(); await rest(); assert.deepEqual(clipboard, [HELPER_LINE]); assert.ok(row.button('Copied'));
  writeFileSync(join(s.home, 'reader-tape'), ''); await row.button('Look again').press(); const now = s.draw();
  assert.match(now.textContent, /Everything for it is here\. The Mac does the work itself/); assert.equal(now.querySelector('code'), null);
});
test('a Mac that cannot have it, Windows and Linux: the free programs, never that line', (t) => {
  for (const [is, line] of [[{ isMacOS: true }, 'brew install ffmpeg'], [{ isWin: true }, 'winget install Gyan.FFmpeg'], [{ isLinux: true }, null]] as const) {
    const row = settings(t, { isMacOS: false, ...is }, false).draw(); assert.doesNotMatch(row.textContent, /curl/); assert.match(row.textContent, /ffmpeg/); assert.match(row.textContent, /whisper/);
    if (line) assert.ok(row.querySelectorAll('code').some((c: any) => c.text === line)); else assert.match(row.textContent, /package manager/);
  }
});
test('which Mac can have it: Apple silicon with macOS 26 or later', (t) => {
  settings(t, { isMacOS: true }, true);
  const os = process.getBuiltinModule('os'), { arch, release } = os; t.after(() => { os.arch = arch; os.release = release; });
  const tapes = new Tapes({}, () => 'apple'), on = (a: string, r: string): boolean => { os.arch = () => a as NodeJS.Architecture; os.release = () => r; return tapes.fits(); };
  assert.deepEqual([on('arm64', '25.0.0'), on('arm64', '27.3.0'), on('arm64', '24.6.0'), on('x64', '25.0.0')], [true, true, false, false]);
  obsidian.Platform.isMacOS = false; assert.equal(on('arm64', '25.0.0'), false);
});
test('the plugin has no text that leads to a script of this project, and starts no shell or download', () => {
  for (const d of ['src/literature-reader', 'src/shared', 'src/core']) for (const f of readdirSync(join(import.meta.dirname, '..', d))) {
    const code = readFileSync(join(import.meta.dirname, '..', d, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /tools\/install|\.sh of/, f); assert.doesNotMatch(code, /spawn\((?:'|")(?:\/bin\/)?(?:ba|z)?sh\b|spawn\((?:'|")curl|shell: true/, f);
  }
});
