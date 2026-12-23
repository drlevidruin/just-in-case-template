// The one file for any AI chat: up to date, complete, short enough, plain, and safe to paste back by mistake.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { blankPages, build, EXTRAS, KITS, ROOT, UNLISTED } from '../make-any-ai.mjs';
import { J } from './load.mjs';

const LIMIT = { life: 3500, work: 5000 };
const ROUNDS = { life: 8, work: 10 };

for (const key of Object.keys(KITS)) {
  const file = () => fs.readFileSync(path.join(ROOT, 'any-ai', `${key}.txt`), 'utf8');

  test(`${key}: up to date`, () => {
    assert.ok(file() === build(key), `any-ai/${key}.txt is old. Run: node tools/make-any-ai.mjs`);
  });

  test(`${key}: every place a chat may ask for is listed, and no private one`, () => {
    const listed = new Set(file().split('## The names of the places')[1].split('\n').map((line) => line.trim().split(':').slice(0, /:NAME\./.test(line) ? 2 : 1).join(':').replace(':NAME', '')));
    for (const place of J.places(blankPages(key))) assert.equal(listed.has(place.name), !place.private && !UNLISTED.includes(place.name), place.name);
  });

  test(`${key}: a name copied from the list finds its place`, () => {
    const blank = blankPages(key);
    const places = J.places(blank).filter((p) => !p.private);
    const lines = places.map((p) => `${p.pattern ? p.name.replace(p.page, `${p.page}:one`) : p.name} = x`);
    const got = J.readAnswers([`===== JUST IN CASE ANSWERS: ${key} =====`, ...lines, '===== END ====='].join(' '), blank);
    assert.deepEqual(got.unplaced, []);
    assert.equal(Object.keys(got.values).length, places.length);
  });

  // Every question says, in a hidden note, where its answer goes.
  test(`${key}: every question in the rounds has a place in the list`, () => {
    const listed = new Set([...J.places(blankPages(key)).filter((p) => !p.private && !UNLISTED.includes(p.name)).map((p) => p.name), ...Object.keys(EXTRAS)]);
    const own = fs.readFileSync(path.join(ROOT, 'tools', 'any-ai', `${key}.md`), 'utf8').split('@@ rounds\n')[1];
    const asked = own.split('\n').filter((line) => /^\d+\. /.test(line));
    assert.ok(asked.length);
    for (const line of asked) {
      // Work's first round is the workplace's yes, and the last question of each is open.
      if (/<!-- (places: none|anything else: under Also) -->$/.test(line)) {
        assert.ok(/anything else/i.test(line) || (key === 'work' && /say(ing)? yes|allows/.test(line)), line);
        continue;
      }
      const note = line.match(/<!-- places: (.+) -->$/);
      assert.ok(note, `no note: ${line}`);
      for (const name of note[1].split(', ')) assert.ok(listed.has(name.replace(':NAME', '')), `${name} is not listed: ${line}`);
    }
    assert.ok(!file().includes('places:'));
  });

  test(`${key}: pasting the file itself fills nothing`, () => {
    const got = J.readAnswers(file(), blankPages(key));
    assert.deepEqual([Object.keys(got.values), got.todo, got.unplaced], [[], [], []]);
  });

  test(`${key}: a free plan can read it`, () => {
    const words = file().split(/\s+/).filter(Boolean).length;
    assert.ok(words <= LIMIT[key], `${words} words, the limit is ${LIMIT[key]}`);
  });

  test(`${key}: only characters a plain text box cannot spoil`, () => {
    const bad = file().split('\n').flatMap((line, i) => (/[^ -~]/.test(line) ? [`line ${i + 1}: ${line}`] : []));
    assert.deepEqual(bad, []);
  });

  test(`${key}: no comments, nothing left to fill in by the script, short rounds, the box last`, () => {
    const text = file();
    assert.ok(!text.includes('<!--') && !/\{\{\w+\}\}/.test(text));
    assert.ok(text.endsWith(`===== JUST IN CASE ANSWERS: ${key} =====\n<name of the place> = <what they said>\nto-do = <something still to find out>\n===== END =====\n~~~\n`));
    const rounds = text.split(/^### Round /m).slice(1).map((r) => r.split(/\n\n/)[0]);
    assert.equal(rounds.length, ROUNDS[key]);
    for (const round of rounds) {
      const asked = round.match(/^\d+\. /gm) || [];
      assert.ok(asked.length >= 1 && asked.length <= 5, `Round ${round}`);
    }
  });
}
