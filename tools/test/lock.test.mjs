// The lock, both ways: the page's code and Node's own crypto open each other's files.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { assemble, OUT } from '../build.mjs';
import { HERE, J } from './load.mjs';

const WORDS = 'abacus abdomen abdominal abide abiding ability';
const AAD = Buffer.from('just-in-case|1');
const list = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'src', 'words.json'), 'utf8'));
const html = assemble();
const block = (name) => JSON.parse(new RegExp(`<script type="application/json" id="${name}">([\\s\\S]*?)</script>`).exec(html)[1]);
const files = [{ name: 'a/letter.txt', bytes: new TextEncoder().encode('A made-up letter.') }, { name: 'n.bin', bytes: crypto.randomBytes(100000) }];
const kit = { life: { title: 'L', groups: [{ name: 'g', pages: ['a'] }], pages: { a: '# Secretpagetitle\n</script>' } } };

test('kit-maker.html is up to date', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), html, 'run: node tools/build.mjs');
});

test('no way out to the network, in the maker or the locked file', () => {
  for (const page of [html, block('reader-template')]) {
    assert.match(page, /default-src 'none'; script-src 'sha256-[^']+'; [^"]*connect-src 'none'/);
    assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)="?https?:/i.test(page));
    const script = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
    assert.ok(!/\b(fetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB)/.test(script));
  }
});

test('the word list and the pick', () => {
  assert.equal(list.length, 7772);
  assert.deepEqual(block('word-list'), list);
  assert.ok(list.every((w) => /^[a-z]+$/.test(w)));
  assert.equal(J.pickWords(list).length, 6);
  // A number past the last whole run of the list is thrown away.
  const limit = Math.floor(2 ** 32 / list.length) * list.length;
  const given = [limit, 0xffffffff, 1, 1, 0, 2, 3, 4];
  assert.deepEqual(J.pickWords(list, (a) => { a[0] = given.shift(); }), [list[1], list[1], list[0], list[2], list[3], list[4]]);
  assert.equal(J.normalize('  Abacus,  ABIDE-ability.\n2 '), 'abacus abide ability');
});

test("a locked file built by the page's lock code opens with Node", async () => {
  const sealed = await J.seal(J.pack(kit, files), WORDS, '<Robin> {{DATA}}', '2000-01-01');
  const page = J.lockedFile(block('reader-template'), '/* fonts */', '<Robin> {{DATA}}', sealed).join('');
  assert.ok(!page.includes('Secretpagetitle') && !page.includes('letter.txt'), 'nothing about the inside can be read');
  assert.ok(page.includes('<title>For &lt;Robin&gt; {{DATA}}</title>'));
  const box = JSON.parse(/id="locked">([\s\S]*?)<\/script>/.exec(page)[1]);
  assert.deepEqual(Object.keys(box), ['v', 'for', 'made', 'salt', 'iterations', 'iv', 'ct']);
  assert.equal(box.iterations, 600000);
  assert.equal(Buffer.from(box.salt, 'base64').length, 16);
  assert.equal(Buffer.from(box.iv, 'base64').length, 12);
  const raw = Buffer.from(box.ct, 'base64');
  const key = crypto.pbkdf2Sync(WORDS, Buffer.from(box.salt, 'base64'), box.iterations, 32, 'sha256');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  d.setAAD(AAD);
  d.setAuthTag(raw.subarray(-16));
  const inside = J.unpack(new Uint8Array(Buffer.concat([d.update(raw.subarray(0, -16)), d.final()])));
  assert.deepEqual(inside.binders, kit);
  assert.deepEqual(inside.files.map((f) => [f.name, Buffer.from(f.bytes).equals(Buffer.from(files.find((x) => x.name === f.name).bytes))]),
    [['a/letter.txt', true], ['n.bin', true]]);
  // The script's fingerprint still matches after the gaps are filled.
  const [, hash] = /script-src 'sha256-([^']+)'/.exec(page);
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
  assert.equal(crypto.createHash('sha256').update(script).digest('base64'), hash);
});

test('a file made with Node opens with the page, and wrong words do not', async () => {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', crypto.pbkdf2Sync(WORDS, salt, 600000, 32, 'sha256'), iv);
  c.setAAD(AAD);
  const ct = Buffer.concat([c.update(J.pack(kit, files)), c.final(), c.getAuthTag()]);
  const box = { v: 1, for: 'x', made: '2000-01-01', salt: salt.toString('base64'), iterations: 600000, iv: iv.toString('base64'), ct: ct.toString('base64') };
  assert.deepEqual(J.unpack(await J.open(box, ` ${WORDS.toUpperCase().replace(/ /g, ', ')} `)).binders, kit);
  await assert.rejects(J.open(box, 'abacus abdomen abdominal abide abiding able'));
});
