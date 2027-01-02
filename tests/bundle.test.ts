// Smoke test of the built bundle with a stub 'obsidian' module: it loads, registers what it should, and writes nothing.
// It does not prove anything renders in Obsidian.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const READER = fileURLToPath(new URL('../dist', import.meta.url));

test('Literature Reader: onload registers its view, commands, one ribbon icon and its settings, takes nothing over yet, and writes nothing', { skip: !existsSync(join(READER, 'main.js')) && 'run npm run build first' }, async () => {
  const calls: string[] = [], ready: (() => void)[] = [];
  class Base { constructor(..._a: unknown[]) {} }
  class Plugin {
    app = {
      vault: new Proxy({}, { get: (_t, k) => k === 'on' ? () => ({}) : () => { calls.push(`vault.${String(k)}`); return {}; } }),
      viewRegistry: { registerExtensions: (e: string[], t: string) => calls.push(`opens:${e}:${t}`), unregisterExtensions: (e: string[]) => calls.push(`gives-up:${e}`) },
      plugins: { enabledPlugins: new Set<string>(), plugins: {} },
      workspace: { onLayoutReady: (f: () => void) => { ready.push(f); }, on: () => ({}), getLeavesOfType: () => [], iterateAllLeaves() {} },
      metadataCache: { on: () => ({}) },
    };
    async loadData() { return null; }
    async saveData() { calls.push('saveData'); }
    register(f: () => void) { undo.push(f); }
    registerEvent() {} registerObsidianProtocolHandler() {} registerDomEvent() {} registerEditorExtension() {} registerEditorSuggest() {} registerMarkdownPostProcessor() {}
    registerView(t: string) { calls.push(`view:${t}`); }
    addCommand(c: { id: string }) { calls.push(`command:${c.id}`); }
    addRibbonIcon(i: string) { calls.push(`ribbon:${i}`); }
    addSettingTab() { calls.push('settings'); }
  }
  const undo: (() => void)[] = [];
  const obsidian = { EditorSuggest: Base, sanitizeHTMLToDom() {}, Platform: {}, Plugin, Component: Base, FileView: Base, ItemView: Base, requireApiVersion: () => true, PluginSettingTab: Base, Setting: Base, Modal: Base, SuggestModal: Base, Notice: Base, TFile: Base, Menu: Base, Scope: Base, MarkdownView: Base, setIcon() {}, normalizePath: (p: string) => p, debounce: (f: object) => Object.assign(f, { run() {} }), loadPdfJs: async () => ({}), requestUrl() {} };
  const mod = { exports: {} as Record<string, unknown> };
  runInNewContext(readFileSync(join(READER, 'main.js'), 'utf-8'), { module: mod, exports: mod.exports, require: (n: string) => { if (n === 'obsidian') return obsidian; if (n === '@codemirror/view') return { EditorView: { updateListener: { of: () => ({}) } }, ViewPlugin: { fromClass: () => ({}) } }; if (n === '@codemirror/state') return {}; throw new Error(`unexpected require ${n}`); }, console, window: { setTimeout() {}, clearTimeout() {} }, document: { body: { toggleClass() {}, removeClass() {} }, head: { createEl: () => ({ remove() {} }) } } });
  const p = new (mod.exports.default as new () => { onload(): Promise<void> })();
  await p.onload();
  assert.deepEqual(calls.sort(), ['command:add', 'command:add-pdf', 'command:add-pdf-here', 'command:back', 'command:bibliography', 'command:chapter-note', 'command:complete-notes', 'command:contents', 'command:copy-comments', 'command:edit-reference', 'command:export-article', 'command:find-reference', 'command:fit-column', 'command:fit-page', 'command:fit-width', 'command:insert-highlight', 'command:larger', 'command:link-chapters', 'command:make-this-note', 'command:new-concept-note', 'command:new-idea-note', 'command:options', 'command:panel', 'command:read-this-pdf', 'command:recognise', 'command:search', 'command:smaller', 'command:tape-back', 'command:tape-correct', 'command:tape-mark', 'command:tape-play', 'command:usual-size', 'ribbon:book-plus', 'settings', 'view:literature-reader', 'view:literature-reader-book', 'view:literature-reader-tape', 'view:literature-reader-which']);
  calls.length = 0;
  for (const f of ready) f();
  assert.deepEqual(calls, ['gives-up:pdf', 'opens:pdf:literature-reader']);
  calls.length = 0;
  for (const f of undo) f();
  assert.deepEqual(calls, ['gives-up:pdf', 'opens:pdf:pdf']); // switched off: PDFs go back to Obsidian's own viewer
  const manifest = JSON.parse(readFileSync(join(READER, 'manifest.json'), 'utf-8'));
  assert.deepEqual([manifest.id, manifest.name, manifest.version, manifest.minAppVersion, manifest.isDesktopOnly], ['literature-reader', 'Literature Reader', '0.8.1', '1.16.0', false]);
});
