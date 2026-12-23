// CHROME_RENDER=/path/to/a-chrome-command node tools/make-example.mjs
// Makes example/For Robin.html by running the real kit-maker.html on the example folder.
// The six words are read from example/README.md, so they stay the same when the pages change.
// With no words there yet, the kit maker picks six from a short list of everyday words.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, withMaker } from './drive.mjs';
import { folder } from './test/load.mjs';

const EASY = ('apple basket beach blanket bread bridge button camera candle carrot chair circle cloud coffee cookie copper ' +
  'corner cotton garden ginger hammer harbor honey jacket kettle ladder lemon maple marble meadow mirror monkey napkin ' +
  'orange paddle pebble pencil pepper pillow planet pocket rabbit river saddle salad silver spider spoon spring table ' +
  'ticket tiger tomato tunnel turtle valley violin walnut window winter yellow').split(' ');

const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'src', 'words.json'), 'utf8'));
const pool = EASY.filter((w) => list.includes(w));
const readme = path.join(ROOT, 'example', 'README.md');
const known = fs.existsSync(readme) ? /^`([a-z]+(?: [a-z]+){5})`$/m.exec(fs.readFileSync(readme, 'utf8')) : null;

const files = folder(path.join(ROOT, 'example')).filter((f) => /^example\/(life|work)\/[^/]+\.md$/.test(f.path));
let words = known && known[1];
let made;
do {
  made = await withMaker({
    files, step: 'lock', who: 'Robin', words, pick: words ? undefined : pool,
    tell: (said) => { words = said; },
  });
  // A repeated word is allowed, but the example is easier to read without one.
  if (!known && new Set(words.split(' ')).size < 6) words = '';
} while (!words);
fs.writeFileSync(path.join(ROOT, 'example', 'For Robin.html'), made);
console.log(`example/For Robin.html  ${words}`);
