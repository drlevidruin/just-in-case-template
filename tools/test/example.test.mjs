// The locked example in example/ must open with the printed words and hold today's pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HERE, J, folder, texts } from './load.mjs';

const ROOT = path.resolve(HERE, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const words = /^`([a-z]+(?: [a-z]+){5})`$/m.exec(read('example/README.md'))[1];

test('the README gives the same six words as the example', () => {
  assert.ok(read('README.md').includes(words));
});

test('For Robin.html opens with those words and matches the pages', async () => {
  const html = read('example/For Robin.html');
  const block = /<script type="application\/json" id="locked">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(block, 'the locked file has no data block');
  const box = JSON.parse(block[1]);
  assert.equal(box.for, 'Robin');
  const inside = J.unpack(await J.open(box, words));
  const now = J.organize(folder(path.join(ROOT, 'example'))).binders;
  assert.deepEqual(Object.keys(inside.binders).sort(), Object.keys(now).sort());
  // Run `CHROME_RENDER=... node tools/make-example.mjs` when this fails.
  for (const key of Object.keys(now)) {
    const binder = J.readBinder(texts(now[key]));
    const { title, groups, pages } = binder;
    assert.deepEqual(inside.binders[key], JSON.parse(JSON.stringify({ title, groups, pages })), `${key} pages changed`);
  }
});
