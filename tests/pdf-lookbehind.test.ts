// The patterns that had a lookbehind (iOS below 16.4 cannot read one): what the old ones gave for tricky input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeCallout } from '../src/core/pdf-callout.ts';
import { rank } from '../src/core/pdf-identify.ts';
import { spellOut } from '../src/core/pdf-source.ts';
import { prepare, sample } from '../src/core/article.ts';
import { adapter } from './adapter.ts';

const { findRefs } = adapter<any>('src/literature-reader/refs.ts'), { quoteInto } = adapter<any>('src/literature-reader/foot.ts');
const { CiteSuggest } = adapter<any>('src/literature-reader/cite.ts');
const alone = { cite: () => null, file: () => null };
const typed = (s: string): unknown => { const t = new CiteSuggest({}, () => [], () => true).onTrigger({ line: 0, ch: s.length }, { getLine: () => s }); return t && [t.start.ch, t.query]; };
const escape = (q: string): string => writeCallout({ color: '', label: 'p', concepts: [], links: [], quote: q }).split('\n').slice(1).join('\n').replace(/^> /, '');
const years = (f: string): string => rank([1499, 1500, 1899, 1900, 1987, 2001, 2024, 2100].map((y) => ({ year: String(y) })), f).map((x) => x.year).join(' ');
const refs = (t: string): string[] => [...findRefs(t).map((r: any) => t.slice(r.from, r.to))];
const shown = (q: string): string => { const out: string[] = []; quoteInto({}, { createDiv: (o: any) => out.push(o.text), createEl() {} }, { quote: q, links: [] }, { path: 'n.md' }); return out.join('¶'); };
const spell = ([s, ...p]: string[]): string[] => spellOut(s, p);

test('underscores in a quote', () => {
  for (const [i, want] of [
    ["_","\\_"],
    ["__","\\_\\_"],
    ["___","\\__\\_"],
    ["_a","\\_a"],
    ["a_","a\\_"],
    ["_a_","\\_a\\_"],
    ["a_b","a_b"],
    ["a__b","a__b"],
    ["a_ _b","a\\_ \\_b"],
    ["_ _","\\_ \\_"],
    ["\\_a","\\\\\\_a"],
    ["a_.b","a\\_.b"],
    ["(_x_)","(\\_x\\_)"],
    ["é_é","é_é"],
    ["é_é","é_é"],
    ["𝑥_𝑦","𝑥_𝑦"],
    ["𝑥_ 𝑦","𝑥\\_ 𝑦"],
    ["_𝑥","\\_𝑥"],
    ["1_2","1_2"],
    ["a_b_c","a_b_c"],
    ["α_β γ_","α_β γ\\_"],
    ["a\n_b_\nc","a  \n> \\_b\\_  \n> c"],
  ] as const) assert.deepEqual(escape(i as any), want, JSON.stringify(i));
});
test('years in a file name', () => {
  for (const [i, want] of [
    ["1987","1987 1499 1500 1899 1900 2001 2024 2100"],
    ["x1987y","1987 1499 1500 1899 1900 2001 2024 2100"],
    ["19870","1499 1500 1899 1900 1987 2001 2024 2100"],
    ["01987","1499 1500 1899 1900 1987 2001 2024 2100"],
    ["1987-2001","1987 2001 1499 1500 1899 1900 2024 2100"],
    ["1987 2001","1987 2001 1499 1500 1899 1900 2024 2100"],
    ["19872001","1499 1500 1899 1900 1987 2001 2024 2100"],
    ["1987,2001.pdf","1987 2001 1499 1500 1899 1900 2024 2100"],
    ["1499 1500","1500 1499 1899 1900 1987 2001 2024 2100"],
    ["1899_1900","1899 1900 1499 1500 1987 2001 2024 2100"],
    ["2100","1499 1500 1899 1900 1987 2001 2024 2100"],
    ["é2024é","2024 1499 1500 1899 1900 1987 2001 2100"],
    ["\\2024","2024 1499 1500 1899 1900 1987 2001 2100"],
    ["١2024","2024 1499 1500 1899 1900 1987 2001 2100"],
    ["","1499 1500 1899 1900 1987 2001 2024 2100"],
    ["v2.1987.1500","1500 1987 1499 1899 1900 2001 2024 2100"],
  ] as const) assert.deepEqual(years(i as any), want, JSON.stringify(i));
});
test('links after code, ! and backslash', () => {
  for (const [i, want] of [
    ["[[a.pdf#page=1|p 1]]",["[[a.pdf#page=1|p 1]]"]],
    ["[[a.pdf#page=1|x]][[a.pdf#page=1|y]]",["[[a.pdf#page=1|x]]","[[a.pdf#page=1|y]]"]],
    ["![[a.pdf#page=1|x]]",[]],
    ["\\[[a.pdf#page=1|x]]",[]],
    ["\\\\[[a.pdf#page=1|x]]",[]],
    ["!![[a.pdf#page=1|x]]",[]],
    [" ![[a.pdf#page=1|x]] [[a.pdf#page=1|y]]",["[[a.pdf#page=1|y]]"]],
    ["![[a.pdf#page=1|x]][[a.pdf#page=1|y]]",["[[a.pdf#page=1|y]]"]],
    ["[p 1](a.pdf#page=1)",["[p 1](a.pdf#page=1)"]],
    ["![p](a.pdf#page=1)",[]],
    ["\\[p](a.pdf#page=1)",[]],
    ["[p](a.pdf#page=1)[q](b.pdf#page=1)",["[p](a.pdf#page=1)","[q](b.pdf#page=1)"]],
    ["é[p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["![[p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["\\[[p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["![x]([[a.pdf#page=1|y]])",["[[a.pdf#page=1|y]]"]],
    ["![q]( [[a.pdf#page=1|y]] )",["[[a.pdf#page=1|y]]"]],
    ["\\[[a.pdf#page=1|x](b.pdf#page=1)",["[a.pdf#page=1|x](b.pdf#page=1)"]],
    ["`[p](a.pdf#page=1)`",[]],
    ["``[p](a.pdf#page=1)``",[]],
    ["``[p](a.pdf#page=1)` [q](b.pdf#page=1)",["[p](a.pdf#page=1)","[q](b.pdf#page=1)"]],
    ["`[p](a.pdf#page=1)`` [q](b.pdf#page=1)",["[p](a.pdf#page=1)","[q](b.pdf#page=1)"]],
    ["```a`` [p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["a ` [p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["` a `` [p](a.pdf#page=1) ` [q](b.pdf#page=1)",["[q](b.pdf#page=1)"]],
    ["`a`[p](a.pdf#page=1)`b`",["[p](a.pdf#page=1)"]],
    ["`a``b` [p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["\\`[p](a.pdf#page=1)`",[]],
    ["`` ` `` [p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["!`[p](a.pdf#page=1)`",[]],
    ["`!`[p](a.pdf#page=1)",["[p](a.pdf#page=1)"]],
    ["`x` ``y [p](a.pdf#page=1) `` [q](b.pdf#page=1)",["[q](b.pdf#page=1)"]],
  ] as const) assert.deepEqual(refs(i as any), want, JSON.stringify(i));
});
test('single stars round words', () => {
  for (const [i, want] of [
    ["*a*","a"],
    ["*a* *b*","a b"],
    ["*a**b*","*a**b*"],
    ["*a*b","*a*b"],
    ["b*a*","b*a*"],
    ["*a*.","a."],
    ["(*a*)","(a)"],
    ["**a**","a"],
    ["***a***","a"],
    ["*a *","*a *"],
    ["* a*","* a*"],
    ["*a","*a"],
    ["a*","a*"],
    ["\\*a*","\\a"],
    ["*é*","é"],
    ["é*a*","é*a*"],
    ["*a*é","*a*é"],
    ["𝑥*a*","𝑥*a*"],
    ["*𝑥*","𝑥"],
    ["*a*, *b*; *c*","a, b; c"],
    ["*a* b *c d*","a b c d"],
    ["* *","* *"],
    ["*a\nb*","*a\nb*"],
    ["x * y * z","x * y * z"],
    ["*a b *c*","*a b c"],
    ["*a* *","a *"],
    ["**x** *y*","x y"],
    ["==z==*y*","z*y*"],
    ["2*3*4","2*3*4"],
    ["*one*\n\n*two*","one¶two"],
  ] as const) assert.deepEqual(shown(i as any), want, JSON.stringify(i));
});
test('an abbreviation inside a word', () => {
  for (const [i, want] of [
    [["NE","as in NE 1.2"],[]],
    [["Met","Met. Metaphysics"],["Metaphysics"]],
    [["Met","Met. Met. Metaphysics"],["Metaphysics"]],
    [["Met","xMet. Metaphysics"],[]],
    [["Met","éMet. Metaphysics"],[]],
    [["Met","(Met. Metaphysics)"],["Metaphysics"]],
    [["Met","Met Metamorphoses and Met. Metaphysics"],["Metaphysics","Metamorphoses"]],
    [["Met","MetMet. Metaphysics"],[]],
    [["Met","1Met. Metaphysics"],["Metaphysics"]],
    [["Met","\\Met. Metaphysics"],["Metaphysics"]],
    [["Met","é Met. Metaphysics"],["Metaphysics"]],
    [["Met","𝑥Met. Metaphysics"],[]],
    [["NE","NE Nicomachean Ethics"],["Nicomachean Ethics","Nicomachean"]],
    [["NE","ONE Nicomachean Ethics"],[]],
    [["NE","NE NE Nicomachean Ethics"],["Nicomachean Ethics","Nicomachean"]],
    [["Up","BU Upanishad","Up. Upaniṣad"],["Upaniṣad"]],
    [["1 Cor","1 Cor 1 Corinthians"],["1 Corinthians"]],
    [["Phys","Phys. Phys. Physics"],["Physics"]],
  ] as const) assert.deepEqual(spell(i as any), want, JSON.stringify(i));
});
test('what is cited in an article', () => {
  for (const [i, want] of [
    ["@a",["a"]],
    ["x@a",[]],
    ["\\@a",[]],
    ["(@a)",["a"]],
    ["@a@b",["a"]],
    ["@a_@b",["a_", "b"]],
    ["_@a",["a"]],
    ["1@a",[]],
    ["é@a",[]],
    ["e\u0301@a",["a"]],
    ["𝑥@a",[]],
    ["𝑥 @a",["a"]],
    ["😀@a",["a"]],
    ["@{odd key}@b",["odd key", "b"]],
    ["x@{a @b}",["b"]],
    ["\\@{a @b} @c",["b", "c"]],
    ["@a.@b",["a", "b"]],
    ["@a;@b",["a", "b"]],
    ["-@a",["a"]],
    ["[@a;@b]",["a", "b"]],
    ["@@a",["a"]],
    ["@{a}{@b}",["a", "b"]],
    ["@{a",[]],
    ["@ a",[]],
    ["a\n@b",["b"]],
    ["@a/b@c",["a/b"]],
    ["_@a_@b_@c",["a_", "b_", "c"]],
    ["x@a y@b @c",["c"]],
    ["@é",["é"]],
    ["@𝑥y",["𝑥y"]],
  ] as const) assert.deepEqual(prepare(i, alone).keys, want, JSON.stringify(i));
});
test('formulas stay letter for letter, and what only looks like one does not', () => {
  for (const [i, want] of [
    ["$[[a]]$","$[[a]]$"],
    ["\\$[[a]]$","\\$a$"],
    ["$$[[a]]$","$$a$"],
    ["\\$[[a]]$ $[[b]]$","\\$a$ $[[b]]$"],
    ["a$[[a]]$b","a$[[a]]$b"],
    ["$[[a]]$[[b]]$","$[[a]]$b$"],
    ["$[[a]]$2","$a$2"],
    ["$5 and [[a]] $6","$5 and a $6"],
    ["$5 $[[a]]$","$5 $[[a]]$"],
    ["\\\\$[[a]]$","\\\\$a$"],
    ["$$[[a]]$$","$$[[a]]$$"],
    ["$$$[[a]]$$","$$$[[a]]$$"],
    ["$$[[a]]$$$[[b]]$","$$[[a]]$$$b$"],
    ["`$`[[a]]$","`$`a$"],
    ["`$`$[[a]]$","`$`$[[a]]$"],
    ["x$ [[a]]$","x$ a$"],
    ["\\$$[[a]]$","\\$$a$"],
    ["$\\$[[a]]$","$\\$[[a]]$"],
    ["$[[a]] $[[b]]$","$a $[[b]]$"],
    ["<$@x>$[[a]]$","<$@x>$[[a]]$"],
    ["\\$<a@[[b]]>$","\\$<a@[[b]]>$"],
    ["\\$`[[a]]`$","\\$`[[a]]`$"],
    ["$a$$[[a]]$","$a$$a$"],
    ["\n$[[a]]$\n$[[b]]$","$[[a]]$\n$[[b]]$"],
    ["\\$5 $[[a]]$ $6","\\$5 $[[a]]$ $6"],
  ] as const) assert.deepEqual(prepare(i, alone).text.trim(), want, JSON.stringify(i));
});
test('addresses in an article', () => {
  for (const [i, want] of [
    ["https://x.org/a","<https://x.org/a>"],
    ["xhttps://x.org/a","xhttps://x.org/a"],
    ["/https://x.org/a","/https://x.org/a"],
    ["_https://x.org","_https://x.org"],
    ["1http://x.org","1http://x.org"],
    ["éhttps://x.org","é<https://x.org>"],
    ["(https://x.org/a)","(<https://x.org/a>)"],
    ["https://x.org/https://y.org","<https://x.org/https://y.org>"],
    ["https://x.org,https://y.org","<https://x.org,https://y.org>"],
    ["xhttps://x.org,https://y.org","xhttps://x.org,<https://y.org>"],
    ["https://a.b https://c.d.","<https://a.b> <https://c.d>."],
    ["\"https://x.org\"","\"<https://x.org\">"],
    ["//https://x.org/a https://y.org","//https://x.org/a <https://y.org>"],
    ["http://https://x.org","<http://https://x.org>"],
    ["https://x.org/a\nhttps://y.org/b","<https://x.org/a>\n<https://y.org/b>"],
    ["=https://x.org?u=https://y.org","=<https://x.org?u=https://y.org>"],
  ] as const) assert.deepEqual(prepare(i, alone).text.trim(), want, JSON.stringify(i));
});
test('sentences of the piece in the window', () => {
  for (const [i, want] of [
    ["A @a. B @b. C.","A @a. B @b."],
    ["A @a.B @b. C","A @a.B @b."],
    ["A @a?! B @b","A @a?! B @b"],
    ["A @a.” “B @b.","A @a.” “B @b."],
    ["A @a.) (B @b).","A @a.) (B @b)."],
    ["A @a... B @b","A @a... B @b"],
    ["A @a. b @b. C @c","A @a. b @b. C @c"],
    ["A @a.  B @b","A @a. B @b"],
    ["A @a.\nB @b","A @a. B @b"],
    ["A @a… É @b","A @a… É @b"],
    ["A @a. 𝐀 @b","A @a. 𝐀 @b"],
    ["A. @a. @b","@a. @b"],
    ["e.g. Noel @a. X","Noel @a."],
    ["A @a.”’) ‘B’ @b","A @a.”’) ‘B’ @b"],
    ["A @a . B @b","A @a . B @b"],
    [". A @a","A @a"],
    ["A @a.] B @b","A @a.] B @b"],
    ["\"A @a.\" \"B @b.\"","\"A @a.\" \"B @b.\""],
    ["A @a. (\"B @b","A @a. (\"B @b"],
    ["A @a.\u00a0B @b","A @a. B @b"],
  ] as const) assert.deepEqual(sample(i), want, JSON.stringify(i));
});
test('where a citation is being typed', () => {
  for (const [i, want] of [
    ["[@n",[0, "n"]],
    ["[[@n",null],
    ["x[@n",[1, "n"]],
    ["a [[@n]] [@n",[9, "n"]],
    ["[@",null],
    ["[@ n",null],
    ["[@a [@n",[4, "n"]],
    ["[[[@n",null],
    ["[@n]",null],
    ["[@n;",null],
    ["[@n|",null],
    ["][@n",[1, "n"]],
    ["[@noel 20",[0, "noel 20"]],
    ["\\[@n",[1, "n"]],
    ["[[@a[@n",[4, "n"]],
    ["[ [@n",[2, "n"]],
    ["[@n@",null],
    ["é[@n",[1, "n"]],
    ["😀[@n",[2, "n"]],
  ] as const) assert.deepEqual(typed(i), want, JSON.stringify(i));
});
test('no pattern in the source has a lookbehind: one is enough to stop the whole plugin there', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url)), found: string[] = [];
  for (const f of readdirSync(src, { recursive: true }) as string[]) if (f.endsWith('.ts')) readFileSync(join(src, f), 'utf8').split('\n').forEach((l, i) => { if (/\(\?<[=!]/.test(l)) found.push(`${f}:${i + 1}`); });
  assert.deepEqual(found, []);
});
