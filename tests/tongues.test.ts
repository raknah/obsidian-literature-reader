// Literature Reader: the languages words are suggested from are your own choice: which there are on a device, what is used before you have chosen, and where their words come from.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapter, obsidian } from './adapter.ts';
import { vault } from './pdf-vault.ts';
import { dictionary, dictionaryText, dictionaryWords, IAST, idOf, meant, nameOf, offered, readings, together, usual, woven, type Tongue } from '../src/core/tongues.ts';

const { Tongues, dictionaries, origin } = adapter<any>('src/literature-reader/tongues.ts'), { Speller } = adapter<any>('src/literature-reader/speller.ts');
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const computer = { isMacOS: true, isWin: false, isMobile: false, isPhone: false, isIosApp: false };
beforeEach(() => { Object.assign(obsidian.Platform, computer); obsidian.getLanguage = () => 'en'; });
const tongue = (id: string): Tongue => ({ id, name: nameOf(id) });

test('each language once: English as you spell it in your system, both kinds of Portuguese', () => {
  const o = offered(['en_GB', 'en', 'en_AU', 'de', 'pt_BR', 'pt_PT', 'nb', 'nn'], ['en_GB', 'de', 'pt_BR']);
  assert.deepEqual(o, [{ id: 'en', code: 'en_GB' }, { id: 'de', code: 'de' }, { id: 'pt-BR', code: 'pt_BR' }, { id: 'pt-PT', code: 'pt_PT' }, { id: 'nb', code: 'nb' }, { id: 'nn', code: 'nn' }]);
  assert.equal(offered(['en', 'en_US'], ['de'])[0].code, 'en'); assert.equal(nameOf('pt-BR'), 'Brazilian Portuguese'); assert.match(nameOf(IAST), /IAST/); assert.equal(nameOf('ars'), 'Najdi Arabic');
  assert.deepEqual(together([{ id: 'de', name: 'German', built: true }], [{ id: 'de', name: 'German', code: 'de' }, { id: 'cs', name: 'Czech', code: 'cs' }]).map((t) => [t.id, !!t.built, t.code]), [['cs', false, 'cs'], ['de', true, 'de']]);
  assert.equal(idOf('not a code'), null);
});
test('nobody has chosen: the language of the recording, else the one Obsidian speaks, else none', () => {
  const here = ['en', 'de', 'fr', 'pt-BR', 'pt-PT', IAST].map(tongue);
  assert.deepEqual(usual('fr-CA', 'en', here), ['fr']); assert.deepEqual(usual('pt-PT', 'en', here), ['pt-PT']); assert.deepEqual(usual('pt', 'en', here), ['pt-BR']);
  assert.deepEqual(usual('ja-JP', 'de', here), ['de']); assert.deepEqual(usual('ja-JP', 'ja', here), []); assert.deepEqual(usual('', 'zh-TW', here), []);
  assert.equal(meant('sa', here), null, 'Devanagari is not IAST'); assert.equal(meant(IAST, here)!.id, IAST);
});
test('what plain letters may stand for, in the languages whose letters the system does not find by them', () => {
  for (const [id, typed, word] of [['da', 'kobenh', 'københ'], ['da', 'koebenh', 'københ'], ['nb', 'kjaerl', 'kjærl'], ['sv', 'angest', 'ångest'], ['sv', 'sjal', 'själ'], ['fi', 'aiti', 'äiti'], ['fi', 'ystava', 'ystävä'], ['pl', 'zolt', 'żółt'.replace('ż', 'z').replace('ó', 'o')], ['tr', 'isik', 'ısık'], ['is', 'tha', 'þa'], ['de', 'ueber', 'über'], ['de', 'uber', 'über'], ['fr', 'coeu', 'cœu']]) assert.ok(readings(typed, id).includes(word), `${id} ${typed}: ${readings(typed, id)}`);
  assert.deepEqual(readings('nino', 'es'), ['nino']); assert.deepEqual(readings('Pari', 'fr'), ['pari', 'Pari']); assert.ok(readings('aaaaaaaaoooooooo', 'sv').length <= 15);
  assert.deepEqual(woven([['a', 'b', 'c'], [], ['b', 'd']]), ['a', 'b', 'd', 'c']);
});
test('dictionaries of other programs: the language from the name, the letters from the .aff, words in base form', () => {
  assert.deepEqual(['/x/fr.dic', 'C:\\y\\pt_BR.dic', 'de_DE_frami.dic', 'sr_Latn_RS.dic', 'hyph_fr.dic', 'technical.dic', 'en_US.aff'].map(dictionary), ['fr', 'pt-BR', 'de-DE', 'sr-Latn-RS', null, null, null]);
  const text = '4\nœuvre/S*\nâme/S* po:nom is:fem\nkm\\/h\n1er\n';
  assert.deepEqual(dictionaryWords(text), ['âme', 'km/h', 'œuvre']);
  const old = Buffer.from([0xb3, 0xf3, 0x64, 0xbc]), aff = Buffer.from('SET ISO8859-2\n'); // łódź
  assert.equal(dictionaryText(old, aff), 'łódź'); assert.equal(dictionaryText(Buffer.from('âme')), 'âme'); assert.equal(dictionaryText(Buffer.from([0xe2, 0x6d, 0x65])), 'âme'); assert.equal(dictionaryText(Buffer.from('âme'), Buffer.from('SET UTF-8\r\n')), 'âme');
});
test('on Windows and Linux: what comes with the reader and what LibreOffice or Hunspell has; on a phone only the first; each says so', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dic-')), at = join(root, 'LibreOffice/share/extensions/dict-fr'); t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(at, { recursive: true }); writeFileSync(join(at, 'fr.dic'), '3\nhabitude/S*\nâme/S*\nhabit/S*\n'); writeFileSync(join(at, 'fr.aff'), 'SET UTF-8\n'); writeFileSync(join(at, 'hyph_fr.dic'), 'UTF-8\n'); writeFileSync(join(at, 'lonely_XX.dic'), '');
  assert.deepEqual(plain(dictionaries([join(root, 'LibreOffice/share/extensions'), join(root, 'nowhere')])), { fr: join(at, 'fr.dic') });
  const was = process.env.ProgramFiles; process.env.ProgramFiles = root; t.after(() => { if (was === undefined) delete process.env.ProgramFiles; else process.env.ProgramFiles = was; });
  Object.assign(obsidian.Platform, { isMacOS: false, isWin: true });
  const w = new Tongues(), all = await w.here(); assert.deepEqual(plain(all.map((x: Tongue) => x.id)), ['en', 'fr', 'de', IAST]);
  const fr = all[1]; assert.match(origin(fr), /dictionary .*fr\.dic \(base forms only\)/); assert.deepEqual(plain(await w.words(fr)), ['âme', 'habit', 'habitude']); assert.equal(w.ask('hab', all), null);
  Object.assign(obsidian.Platform, { isWin: false, isMobile: true, isPhone: true, isIosApp: true });
  const p = new Tongues(); assert.deepEqual(plain((await p.here()).map((x: Tongue) => x.id)), ['en', 'de', IAST]);
  assert.deepEqual(plain((await p.chosen(['fr', 'de'], 'en-US')).missing), ['fr']); assert.deepEqual(plain((await p.chosen(['fr', 'de'], 'en-US')).on.map((x: Tongue) => x.id)), ['de']);
  assert.deepEqual(plain((await p.chosen(null, 'en-US')).on.map((x: Tongue) => x.id)), ['en']); obsidian.getLanguage = () => 'fr'; assert.deepEqual(plain(await p.chosen(null, 'fr-FR')), { on: [], missing: ['fr-FR'] });
  assert.deepEqual(plain(await p.chosen([], 'fr-FR')), { on: [], missing: [] }, 'none at all is a choice too');
});
test('the spelling of macOS: many languages, plain letters, other scripts; it ends', { skip: process.platform !== 'darwin' }, async () => {
  const t = new Tongues(), all: Tongue[] = await t.here(), on = (...ids: string[]) => ids.map((id) => all.find((x) => x.id === id)!); console.log(`  ${all.length} languages here`);
  try {
    if (all.length < 5) { console.log('  the spelling did not answer on this Mac'); return; }
    // It loads a language when it is first asked for it.
    for (const id of ['fr', 'es', 'ru', 'sv']) for (let i = 0; i < 40 && on(id)[0] && !(await t.ask('ma', on(id)))!.length && id !== 'ru'; i++) await new Promise((ok) => { setTimeout(ok, 50); });
    for (const [id, typed, word] of [['fr', 'ecol', 'école'], ['es', 'corazo', 'corazón'], ['sv', 'angest', 'ångest']]) if (on(id)[0]) { const a = await t.ask(typed, on(id)); assert.ok(a!.some((w: string) => w.toLowerCase().startsWith(word.slice(0, 5))), `${id} ${typed}: ${a!.join(' ')}`); }
    assert.equal(t.ask('sakt', on(IAST)), null);
  } finally { t.end(); }
});
test('a speller that does not answer leaves what comes with the reader, and holds nothing up', async () => {
  const t = new Tongues(); t.speller.start = async () => ({ codes: [], his: [] });
  const all: Tongue[] = await t.here(); assert.ok(all.some((x) => x.id === 'en')); assert.ok(!all.some((x) => x.code));
  const s = new Speller(); s.ready = Promise.resolve({ codes: ['fr'], his: [] }); assert.deepEqual(plain(await s.ask([['fr', ['a']]])), []); s.end();
});
test('settings: none is chosen for anybody; any number can be; one without words here says so; back to the choice by the recording', async () => {
  const { ReaderSettings } = adapter<any>('src/literature-reader/settings.ts'), Reader = adapter<any>('src/literature-reader/main.ts').default, p = new Reader(vault({}));
  p.data = {}; p.wire(); p.file = { save: async () => {} }; p.tongues.speller.start = async () => ({ codes: ['fr', 'el', 'de'], his: [] }); p.app.vault.getAbstractFileByPath ??= () => null;
  assert.equal(p.prefs().suggest, null);
  const tab = new ReaderSettings(p.app, p), rows = (): string[] => tab.getSettingDefinitions().flatMap((g: any) => g.items ?? []).map((r: any) => r.name), says = (name: string): string => tab.containerEl.all().find((e: any) => e.dataset.setting === name).textContent, wait = () => new Promise((ok) => { setTimeout(ok, 20); });
  assert.ok(!rows().includes('German')); tab.update(); await wait(); assert.match(says('Languages of suggestions'), /the language of the recording, or else the one Obsidian speaks/);
  const choose = async (id: string): Promise<void> => { const d = tab.containerEl.all().find((e: any) => e.dataset.setting === 'Languages of suggestions').querySelector('.dropdown'); assert.ok(d.options[id], Object.keys(d.options).join()); d.set(id); await wait(); };
  // The one you have without choosing stays, where you can see it and take it away.
  await choose('fr'); assert.deepEqual(plain(p.prefs().suggest), ['en', 'fr']); await choose('el'); assert.deepEqual(plain(p.prefs().suggest), ['en', 'fr', 'el']);
  await p.set({ suggest: ['fr', 'el', 'cy'] }); assert.ok(['French', 'Greek', 'Welsh'].every((n) => rows().includes(n))); tab.update(); await wait();
  assert.match(says('French'), /spelling of macOS/); assert.match(says('Welsh'), /has no words of it.*Your own word lists/); assert.match(says('Your own word lists'), /one word a line/);
  const x = tab.containerEl.all().find((e: any) => e.attrs['aria-label'] === 'Without Greek'); await x.press(); await wait(); assert.deepEqual(plain(p.prefs().suggest), ['fr', 'cy']);
  await tab.containerEl.all().find((e: any) => e.attrs['aria-label'] === 'Choose by the recording again').press(); await wait(); assert.equal(p.prefs().suggest, null);
});
test('a speller that hangs is ended after a moment, and the next letter starts another', { skip: process.platform !== 'darwin' }, async () => {
  const s = new Speller(), { codes } = await s.start(); if (!codes.includes('en')) { s.end(); return; }
  const mine = (): number[] => { try { return execFileSync('pgrep', ['-P', String(process.pid), 'osascript']).toString().trim().split('\n').map(Number); } catch { return []; } }, [pid] = mine();
  process.kill(pid, 'SIGSTOP'); const from = Date.now(); assert.equal((await s.ask([['en', ['hou']]])).length, 0); assert.ok(Date.now() - from < 6000); await new Promise((ok) => { setTimeout(ok, 100); }); assert.ok(!mine().includes(pid));
  assert.ok((await s.ask([['en', ['hou']]]))[0][0].includes('house')); s.end();
});
