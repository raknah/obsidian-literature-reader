// Obsidian's own settings search (since 1.13) finds only what a page of settings declares. Looked for here as Obsidian does: by name, description and aliases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapter, findable } from './adapter.ts';
import { vault } from './pdf-vault.ts';

const Reader = adapter<any>('src/literature-reader/main.ts').default, { ReaderSettings } = adapter<any>('src/literature-reader/settings.ts');
function reader(): any {
  const p = new Reader(vault({})); p.data = {}; p.wire(); let asked = 0;
  p.scans.tesseract = async () => { asked++; return null; }; p.tongues.speller.start = async () => ({ codes: [], his: [] }); // else a program of macOS runs on for five minutes
  return { p, tab: new ReaderSettings(p.app, p), asked: () => asked };
}

test('Literature Reader: every setting is found by its name, and by words of its description', () => {
  const { tab } = reader();
  for (const name of ['Leave out reference numbers', 'Side of the note', 'Title above the note', 'Passages under an idea', 'One look for the bottom of a note', 'Page and tags above a highlight', 'Golden glow', 'PDFs open in', 'Languages of scans', 'Writing recordings down', 'Offer Whisper', 'Meanings of words', 'Find the reference of a new file', 'Literature notes', 'Books', 'PDFs', 'Covers and book files', 'Bibliography', 'A new note begins with', 'Quoted source', 'Add a type', 'Add a kind']) assert.ok(findable(tab, name).includes(name), name);
  assert.ok(findable(tab, 'pandoc').includes('Bibliography'));
  assert.ok(findable(tab, 'tesseract').includes('Languages of scans'));
});
test('Literature Reader: a type and a kind are found by the name you gave them', () => {
  const { tab } = reader();
  assert.deepEqual([...findable(tab, 'Important')], ['Key 2']); assert.ok(findable(tab, 'Concept').includes('Key 3'));
});
test('Literature Reader: being searched reads nothing from the disk; only the open page asks for Tesseract', () => {
  const { tab, asked } = reader(); tab.getSettingDefinitions(); assert.equal(asked(), 0); tab.update(); assert.equal(asked(), 1);
});
