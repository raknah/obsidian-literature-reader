// Literature Reader on other systems than yours: the free programs are found where each system installs them, and no text says "this Mac" or "brew" where there is none.
// Windows is played on this computer: the system is passed in, and a file whose name has backslashes stands for a path there. Nothing here has run on a real Windows.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapter, notices, obsidian } from './adapter.ts';
import { vault } from './pdf-vault.ts';
import { filesFor, getIt, hereOn, lineFor, moreLanguages, showOn } from '../src/core/programs.ts';

const MAC = /\bMac\b|brew|Finder|Cmd/;
const root = mkdtempSync(join(tmpdir(), 'programs-test-')); after(() => rmSync(root, { recursive: true, force: true }));
const WIN: Record<string, string> = { LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local', ProgramFiles: 'C:\\Program Files', PATH: '"D:\\My tools";C:\\Windows\\system32\\;.;tools' };
const win = (name: string, folder?: string): string[] => filesFor(name, 'windows', (k) => WIN[k] ?? '', folder);

test('Windows: the links of winget, the usual folders, then PATH; nothing that is not a whole path', () => {
  const pandoc = win('pandoc', 'Pandoc'), tesseract = win('tesseract', 'Tesseract-OCR');
  for (const f of ['C:\\Users\\Ada\\AppData\\Local\\Microsoft\\WinGet\\Links\\pandoc.exe', 'C:\\Program Files\\Pandoc\\pandoc.exe', 'C:\\Users\\Ada\\AppData\\Local\\Pandoc\\pandoc.exe', 'D:\\My tools\\pandoc.exe', 'C:\\Windows\\system32\\pandoc.exe']) assert.ok(pandoc.includes(f), f);
  assert.ok(tesseract.includes('C:\\Program Files\\Tesseract-OCR\\tesseract.exe')); assert.ok(tesseract.includes('C:\\Users\\Ada\\AppData\\Local\\Programs\\Tesseract-OCR\\tesseract.exe'));
  for (const f of [...pandoc, ...tesseract]) assert.match(f, /^[A-Z]:\\[^"]+\\(?:pandoc|tesseract)\.exe$/); assert.equal(new Set(pandoc).size, pandoc.length);
  assert.deepEqual(filesFor('pandoc', 'windows', () => '', 'Pandoc'), []);
});
test('Mac and Linux: the usual folders, then PATH; a phone has none', () => {
  for (const on of ['mac', 'mac-intel', 'linux'] as const) { const f = filesFor('pandoc', on, (k) => (k === 'PATH' ? '/usr/bin:/home/ada/bin/:.:bin' : '')); assert.ok(f.includes('/usr/bin/pandoc') && f.includes('/usr/local/bin/pandoc')); assert.equal(f.at(-1), '/home/ada/bin/pandoc'); assert.ok(f.every((x) => x.startsWith('/'))); }
  assert.equal(filesFor('tesseract', 'mac', () => '')[0], '/opt/homebrew/bin/tesseract'); assert.deepEqual(filesFor('pandoc', 'ios', () => '/usr/bin'), []);
});
test('what to type on each system; Linux has no one line, and a phone is told nothing it cannot do', () => {
  assert.equal(lineFor('pandoc', 'mac'), 'brew install pandoc'); assert.equal(lineFor('pandoc', 'windows'), 'winget install JohnMacFarlane.Pandoc'); assert.equal(lineFor('pandoc', 'linux'), null); assert.equal(lineFor('pandoc', 'ios'), null);
  assert.equal(getIt('tesseract', 'mac-intel'), 'In Terminal: brew install tesseract'); assert.equal(getIt('tesseract', 'windows'), 'In Terminal: winget install tesseract-ocr.tesseract'); assert.match(getIt('tesseract', 'linux'), /with your package manager.*tesseract-ocr/);
  for (const on of ['windows', 'linux', 'ios', 'android'] as const) for (const t of [getIt('pandoc', on), getIt('tesseract', on), moreLanguages(on), hereOn(on), showOn(on)]) assert.doesNotMatch(t, MAC, on);
  for (const on of ['ios', 'android'] as const) assert.doesNotMatch(getIt('pandoc', on), /Terminal|package/);
  assert.deepEqual([hereOn('mac'), hereOn('mac-intel'), hereOn('windows'), hereOn('ios')], ['on this Mac', 'on this Mac', 'on this computer', 'on this device']); assert.deepEqual([showOn('mac'), showOn('windows')], ['Show in Finder', 'Show in File Explorer']);
});

// ---- the plugin itself, on a Windows that is played ---------------------------------------------------------------------

async function on(is: Record<string, boolean>, run: () => unknown): Promise<void> {
  const was = { ...obsidian.Platform }; Object.assign(obsidian.Platform, { isMacOS: false, isWin: false, isLinux: false }, is);
  try { await run(); } finally { Object.assign(obsidian.Platform, { isWin: false, isLinux: false, isMacOS: was.isMacOS }); }
}
/** A program of that name in %LOCALAPPDATA%, which is a folder of this test. */
const script = (path: string, text: string): void => { const at = join(root, `local\\${path}`); writeFileSync(at, `#!${process.execPath}\n${text}`); chmodSync(at, 0o755); };
test('Pandoc and Tesseract are found and run from their usual folders on Windows', { skip: process.platform === 'win32' }, async () => {
  const { pandoc } = adapter<any>('src/literature-reader/pandoc.ts'), { tesseract } = adapter<any>('src/literature-reader/scans.ts'), was = process.env.LOCALAPPDATA, path = process.env.PATH;
  script('Pandoc\\pandoc.exe', "process.stdin.resume(); process.stdin.on('end', () => console.log(process.argv.slice(2).join(' '), process.env.LOCALAPPDATA ? 'knows its folders' : ''));");
  script('Tesseract-OCR\\tesseract.exe', "if (process.argv[2] === '--version') console.log('tesseract v5.5.6'); else if (process.argv[2] === '--list-langs') console.log('List of available languages (3):\\r\\ndeu\\r\\neng\\r\\nosd'); else console.log(process.env.OMP_THREAD_LIMIT);");
  process.env.LOCALAPPDATA = join(root, 'local'); process.env.PATH = '';
  try {
    await on({ isWin: true }, async () => {
      assert.match(await (await pandoc()).run(['-t', 'html']), /-t html knows its folders/);
      const t = await tesseract(); assert.equal(t.version, '5.5.6'); assert.deepEqual([...t.languages], ['deu', 'eng']); assert.equal((await t.read(new ArrayBuffer(0), 'eng')).trim(), '1');
    });
  } finally { process.env.PATH = path; if (was === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = was; }
});

const Reader = adapter<any>('src/literature-reader/main.ts').default, { ReaderSettings } = adapter<any>('src/literature-reader/settings.ts');
test('no row of the settings speaks of a Mac on Windows or Linux, with Tesseract and without it', async () => {
  for (const is of [{ isWin: true }, { isLinux: true }] as Record<string, boolean>[]) await on(is, async () => {
    for (const there of [null, { version: '5', languages: ['eng'] }]) {
      const p = new Reader(vault({})); p.data = {}; p.wire(); p.scans.tesseract = async () => there; p.tapes.tools = () => ({ ffmpeg: null, whisper: null, model: null });
      const tab = new ReaderSettings(p.app, p), seen = (items: any[]): any[] => items.filter((x) => x.visible ?? true).flatMap((x) => (x.items ? seen(x.items) : [x]));
      for (const r of seen(tab.getSettingDefinitions())) assert.doesNotMatch(`${r.name} ${r.desc}`, MAC);
      tab.update(); await new Promise((r) => setTimeout(r, 5)); const text = tab.containerEl.textContent;
      assert.doesNotMatch(text, MAC); assert.match(text, /Pages without text can be read on this computer by Tesseract/);
      if (is.isWin) assert.match(text, there ? /tessdata/ : /winget install tesseract-ocr\.tesseract/); else assert.match(text, /package manager/);
    }
  });
});
test('a phone does not know which computer you have', async () => {
  const p = new Reader(vault({})); p.data = {}; p.wire(); obsidian.Platform.isMobile = true;
  try { const row = new ReaderSettings(p.app, p).getSettingDefinitions().flatMap((g: any) => g.items).find((r: any) => r.name === 'Offer Whisper'); assert.match(row.desc, /^On a Mac, Apple's recogniser/); assert.match(row.desc, /set up on your computer\.$/); } finally { obsidian.Platform.isMobile = false; }
});
test('the notices of a scan and of Undo name what this computer has', async () => {
  const say = async (is: Record<string, boolean>): Promise<string> => {
    notices.length = 0;
    await on(is, async () => {
      const p = new Reader(vault({ 'a.pdf': '', 'b.md': '' })), pdf = p.app.vault.getFileByPath('a.pdf'); p.data = {}; p.wire(); p.scans.tesseract = async () => null;
      const doc = {}; await p.recognise({ doc, file: pdf, numbered: Promise.resolve() });
      p.stays(pdf, p.app.vault.getFileByPath('b.md')); await p.made.get(pdf)[0].undo();
    });
    return notices.join('\n');
  };
  const w = await say({ isWin: true }); assert.doesNotMatch(w, MAC); assert.match(w, /not installed on this computer\. In Terminal: winget/); assert.match(w, /stays: Ctrl\+Z here/);
  assert.match(await say({ isLinux: true }), /package manager/); const m = await say({ isMacOS: true }); assert.match(m, /on this Mac\. In Terminal: brew install tesseract/); assert.match(m, /Cmd\+Z here/);
});
test('Export article: what to install, where the file went, and the folder that is remembered', async () => {
  const { ExportWindow, said } = adapter<any>('src/literature-reader/export.ts'), rest = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
  const open = async (there: boolean, to = ''): Promise<{ text: string; el: any; kept: any[] }> => {
    const kept: any[] = [], set = { pandoc: async () => (there ? {} : null), styles: async () => [], sheet: async () => '', says: async () => new Map(), write: async () => {} }, now = { article: { text: 'x', title: null, keys: [], left: [] }, refs: [], problems: [], sample: 'x', noteOf: () => null };
    const w = new ExportWindow({}, { name: 'P', set, breaks: false, saved: {}, read: async () => now, keep: (k: any) => kept.push(k.folder), watch: () => () => {}, ask: async () => to, done() {} }); w.open(); await rest(); return { text: w.contentEl.textContent, el: w.contentEl, kept };
  };
  await on({ isWin: true }, async () => {
    const t = (await open(false)).text; assert.doesNotMatch(t, MAC); assert.match(t, /not on this computer yet.*winget install JohnMacFarlane\.Pandoc/);
    const f = said('C:\\Users\\Ada\\Documents\\Priors.docx', [], () => {}, () => {}); assert.match(f.textContent, /Priors\.docx, in Documents/); assert.doesNotMatch(f.textContent, /Users|Finder/); assert.ok(f.button('Show in File Explorer'));
    for (const [to, folder] of [['C:\\Users\\Ada\\P.docx', 'C:\\Users\\Ada'], ['D:\\P.docx', 'D:\\']]) { const s = await open(true, to); s.el.button('Export').fire('click'); await rest(); assert.deepEqual(s.kept, [folder]); }
  });
  await on({ isLinux: true }, async () => { const s = await open(false); assert.match(s.text, /package manager/); assert.throws(() => s.el.button('Copy'), /no button/); assert.ok(s.el.button('Look again')); });
});
