// What the kit maker adds to the engine: the pages it carries, what it says it left out, and the warning beside a box.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { blankPages, OUT } from '../build.mjs';
import { UNLISTED } from '../make-any-ai.mjs';
import { J } from './load.mjs';

test('the pages inside kit-maker.html are the pages in templates/', () => {
  const line = /\nJIC\.BLANKS = (\{.*\});\n/.exec(fs.readFileSync(OUT, 'utf8'));
  assert.ok(line, 'kit-maker.html carries no pages');
  assert.deepEqual(JSON.parse(line[1]), blankPages(), 'run node tools/build.mjs');
});

const listed = (...paths) => J.organize(paths.map((path) => ({ path, file: path })));

test('a folder says what it left out', () => {
  const found = listed('kit/life/contents.md', 'kit/life/home.docx', 'kit/life/bills.txt', 'kit/life/old/bills.md',
    'kit/work/contents.md.txt', 'kit/letter.pdf', 'kit/Work binder/first-hour.md', 'kit/files/deed.pdf', 'kit/life/.DS_Store');
  const said = Object.fromEntries(found.left.map((l) => [l.path, l.why]));
  assert.deepEqual(said, {
    'life/home.docx': 'This is a Word file. Save it as text.',
    'life/bills.txt': 'Not a .md file',
    'life/old/bills.md': 'In a folder inside Life',
    'Work': 'No contents.md, so it was not read',
    'work/contents.md.txt': 'Not a .md file',
    'letter.pdf': 'Not in Life, Work or files',
    'Work binder': 'This folder was not read, 1 file',
  });
  assert.deepEqual(Object.keys(found.binders), ['life']);
  assert.deepEqual(found.files.map((f) => f.name), ['deed.pdf']);
});

test('a folder of Word files is told apart from no folder at all', () => {
  assert.equal(listed('kit/life/home.docx').error, 'This is a Word file. Save it as text.');
  assert.match(listed('kit/notes.md').error, /contents\.md/);
});

test('an empty page is Empty, not Filled', () => {
  const binder = J.readBinder({ 'contents.md': '# x\n- [A](a.md)\n- [B](b.md)', 'a.md': '# A', 'b.md': '  \n<!-- later -->\n' });
  assert.deepEqual(J.order(binder), ['a']);
  assert.deepEqual(binder.missing.map((m) => [m.file, m.empty]), [['b.md', true]]);
});

test('a hidden note that is never closed is told, with its page and line', () => {
  const open = '<' + '!-- later';
  const checked = J.checkBinder({ 'contents.md': '# x\n- [A](a.md)', 'a.md': `# Bills\n\n${open}\nThe rent.` });
  assert.deepEqual(checked.open, [{ title: 'Bills', line: 3 }]);
});

test('a table rule of one dash is a table', () => {
  assert.equal(J.findSecrets('| Name | Password |\n|-|-|\n| Till | sunflower7 |').length, 1);
});

test('the warning beside a box', () => {
  const caught = [
    ['Where the alarm code is written', '5512'], ['The alarm code is', '0042'], ['Its passcode is kept', 'The code is 913377'],
    ['Password manager', 'Tulip$88x'], ['PIN', '4821'], ['Anything else', 'password: sunshine'], ['Card that expires next', '4111 1111 1111 1111'],
    ['Alarm and door codes are kept', 'front door 4821 is the PIN'], ['The work computer Signs in now', 'password is hunter2'],
  ];
  const alone = [
    ['Where its passcode is written', 'Morgan'], ['Its recovery code', 'envelope-3'], ['Password manager', '1Password'],
    ['Alarm and door codes are kept', 'In the drawer by the sink'], ['Where the alarm code is written', 'Robin knows'],
    ['Main email address', 'sam@example.com'], ['Its passcode is kept', 'In my head'], ['Zip code', '33140'],
    ['Family', 'June Rivera, (212) 555-0164'], ['Where the access key is kept', 'Blue notebook'], ['Who can reset it', 'Lee, or nobody'],
  ];
  for (const [label, value] of caught) assert.ok(J.boxSecret(label, value), `${label}: ${value}`);
  for (const [label, value] of alone) assert.equal(J.boxSecret(label, value), '', `${label}: ${value}`);
});

test('no box of the blank pages warns about its own words', () => {
  for (const binder of Object.values(J.BLANKS)) {
    for (const x of J.places(binder)) {
      for (const column of x.columns.length ? x.columns : ['']) {
        for (const value of [...(x.printed || []), 'Morgan', 'In the safe', 'Robin, (212) 555-0153']) {
          assert.equal(J.boxSecret(`${x.label} ${column} ${x.hint}`, value), '', `${x.name} ${column}: ${value}`);
        }
      }
    }
  }
});

const answered = (key, values) => J.fill(J.BLANKS[key], { binder: key, values, todo: [], unplaced: [] });

test('a left-out page leaves no row pointing to it', () => {
  const pointing = (out) => Object.values(out).join('\n').split('\n').filter((l) => /^\|.*\| Bills to keep paid \|$/.test(l)).length;
  assert.ok(pointing(answered('work', {})) > 1);
  const out = answered('work', { 'bills-to-keep-paid': 'leave out' });
  assert.ok(!out['bills-to-keep-paid.md']);
  assert.equal(pointing(out), 0);
});

test('a one-person business can drop the second person and the staff line', () => {
  const out = answered('work', { 'your-person-at-work': 'June', 'second-person-at-work': 'leave out',
    'first-hour.who-handles-staff-matters': 'leave out' });
  const all = Object.values(out).join('\n');
  assert.ok(!/second person at work|If they do not answer|was let go/.test(all), 'a staff part is still there');
  assert.match(out['first-hour.md'], /\d\. Tell June\. Their numbers are on/);
  assert.match(out['who-to-call.md'], /\| The same, if they are away \| None \|/);
  assert.ok(!/You then read the mail with your own sign-in/.test(out['how-to-get-in.md']), 'half a step was left');
  assert.match(out['ai-helper.md'], /- You are not sure\.\n/);
  assert.ok(!all.includes('\u0002') && !/\n\n\n/.test(out['first-hour.md']));
});

test('the screens and the chat leave out the same places, and the page has them before it starts', () => {
  const html = fs.readFileSync(OUT, 'utf8');
  assert.deepEqual(JSON.parse(/\nJIC\.UNLISTED = (\[.*\]);\n/.exec(html)[1]), UNLISTED);
  assert.ok(html.indexOf('\nJIC.UNLISTED = ') < html.indexOf('/* The kit maker: choose a folder'), 'a reload would find no pages');
  const names = new Set([...J.places(J.BLANKS.life), ...J.places(J.BLANKS.work)].map((p) => p.name));
  assert.deepEqual(UNLISTED.filter((name) => !names.has(name)), []);
});
