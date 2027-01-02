// A lecture on YouTube: its address in every form, the note that is about it, and what its title says. Names and numbers are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heard, videoIn, videoOf, videoShared, named } from '../src/core/youtube.ts';

const ID = 'aB3_d-FgH1k', URL = `https://www.youtube.com/watch?v=${ID}`;
test('every form of an address is the same video', () => {
  for (const a of [URL, `https://youtu.be/${ID}?si=x1y2&t=90`, `youtube.com/watch?app=desktop&v=${ID}&t=1h2m`, `https://m.youtube.com/watch?v=${ID}#x`, `https://www.youtube.com/live/${ID}?feature=share`, `https://youtube.com/shorts/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`, `Watch this: https://youtu.be/${ID}.`, `["Lamps" by Ada](${URL})`])
    assert.deepEqual(videoOf(a), { id: ID, url: URL }, a);
  for (const a of ['', 'Lamps and keepers', 'https://www.youtube.com/@lamps', 'https://www.youtube.com/playlist?list=PL123456789012', 'https://vimeo.com/12345678901', `https://youtu.be/${ID}xx`, '10.1000/youtu']) assert.equal(videoOf(a), null, a);
});
test('a note is about a video by its properties, unless it is of another kind', () => {
  assert.equal(videoIn({ url: URL })?.id, ID); assert.equal(videoIn({ type: ['[[lectures]]'], url: `["L" by A](${URL})` })?.id, ID); assert.equal(videoIn({ type: '[[videos]]', source: URL })?.id, ID);
  assert.equal(videoIn({ type: ['[[concepts]]'], source: URL }), null); assert.equal(videoIn({ title: 'x' }), null);
});
test('a shared note is one that is nothing but its link yet', () => {
  assert.equal(videoShared({}, `${URL}\n`)?.id, ID); assert.equal(videoShared({ title: 'x' }, `---\ntitle: x\n---\n# Lamps\n\n[Lamps](${URL})\nmore`)?.id, ID);
  assert.equal(videoShared({}, `My own words.\n${URL}`), null); assert.equal(videoShared({ type: '[[concepts]]' }, URL), null); assert.equal(videoShared({}, ''), null);
});
test('title, speaker and year', () => {
  const is = (t: string, c: string, title: string, speaker: string, year = ''): void => assert.deepEqual(heard(t, c), { title, speaker, year }, t);
  is('Ada Winter - Lamps and Their Keepers (Full Lecture)', 'Old Tapes', 'Lamps and Their Keepers', 'Ada Winter');
  is('Lamps and Their Keepers | Dr. Ada Winter', 'Lamp Institute', 'Lamps and Their Keepers', 'Ada Winter');
  is('"Lamps and Their Keepers" by Ada M. Winter', 'Lamp Talks', 'Lamps and Their Keepers', 'Ada M. Winter');
  is('Ada Winter: The Keeper Within (1989)', 'x', 'The Keeper Within', 'Ada Winter', '1989');
  is('The Keeper Within', 'Ada Winter', 'The Keeper Within', 'Ada Winter');
  is('The Keeper Within', 'Lamp Institute of Chicago', 'The Keeper Within', '');
  is('Lamps: A History', 'Lamp Archive', 'Lamps: A History', '');
  // Two that could be names: the one the channel bears.
  is('Keeper Within - Ada Winter', 'Ada Winter', 'Keeper Within', 'Ada Winter');
  is('Ludwig van Holt – Lamps, Part 2', 'x', 'Lamps, Part 2', 'Ludwig van Holt');
  is('Ada Winter', 'Ada Winter', 'Ada Winter', 'Ada Winter');
});
test('the name of a file made of a video: what a downloader put before the title goes', () => {
  assert.deepEqual({ ...named('Before you continue to YouTube - 012 - [AB12] Dr. Ada Winter | The Keeper Within- A Study in Lamps (1989).mp3') }, { title: 'The Keeper Within: A Study in Lamps', speaker: 'Ada Winter', year: '1989' });
  assert.equal(named('lamps-and-keepers-1.WAV'), null); assert.equal(named('Lamps and keepers.mp3'), null);
});
