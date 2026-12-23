// The form behind "Paste from a chat": places, the forgiving reader, filling and saving.
// Runs on the real blank pages as they are today.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { placeList } from '../make-any-ai.mjs';
import { HERE, J } from './load.mjs';

const read = (key) => {
  const dir = path.join(HERE, '..', '..', 'templates', key);
  return Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
};
const BLANKS = { life: read('life'), work: read('work') };
const KEYS = Object.keys(BLANKS);
const ask = (text, key = 'life') => J.readAnswers(text, BLANKS[key]);
const box = (lines, key = 'life') => [`===== JUST IN CASE ANSWERS: ${key} =====`, ...lines, '===== END ====='].join('\n');
const filled = (lines, key = 'life') => J.fill(BLANKS[key], ask(box(lines, key), key));
const plainValues = (answers) => ({ ...answers.values });

// Blanks and empty cells, found without any help from form.js.
function spots(binder) {
  const out = [];
  for (const [file, text] of Object.entries(binder)) {
    // A blank that wraps onto the next line counts once, on the line where it starts.
    const lines = J.stripComments(text).replace(/\[([^\[\]\n]*)\n[ \t]*([^\[\]\n]*\])([^\n]*)/g, '[$1 $2$3\n').split('\n');
    const blanks = (s) => [...s.matchAll(/\[([^\[\]]*[^\[\]\s][^\[\]]*)\](?!\()/g)].filter((m) => !/^[ xX]$/.test(m[1]));
    let fence = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('```')) { fence = !fence; continue; }
      if (!fence && /^>\s*Checked/.test(line)) continue;
      if (!fence && line.startsWith('|') && /^\|?[\s:|-]+$/.test((lines[i + 1] || '').trim()) && (lines[i + 1] || '').includes('---')) {
        const width = J.cells(line).length;
        blanks(lines[i]).forEach((m, k) => out.push(`${file}:${i}:-:${k}`));
        for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
          const cells = J.cells(lines[i]);
          while (cells.length < width) cells.push('');
          cells.forEach((cell, c) => {
            if (!cell) out.push(`${file}:${i}:${c}`);
            blanks(cell).forEach((m, k) => out.push(`${file}:${i}:${c}:${k}`));
          });
        }
        i--;
        continue;
      }
      blanks(lines[i]).forEach((m, k) => out.push(`${file}:${i}:-:${k}`));
    }
  }
  return out.sort();
}

const columnsOf = (place) => Math.max(1, place.columns.length);
// A part is left empty where a word is printed already, so that the word stays.
const sample = (place, n, make = (i) => `v${i}`) =>
  Array.from({ length: columnsOf(place) }, (_, i) => (place.printed?.[i] ? '' : `${make(n * 10 + i)}`)).join(' | ');
function everything(places, make) {
  const values = {};
  places.forEach((p, n) => {
    if (p.kind === 'new') values[p.name] = Array.from({ length: p.at.length / columnsOf(p) + 2 }, (_, i) => sample(p, n * 100 + i, make));
    else if (p.kind === 'row') values[p.name] = sample(p, n, make);
    // A person with a row of their own needs a number, or the cell beside the name stays empty.
    else values[p.name] = make ? make(n) : p.was ? `v${n} (212) 555-0100` : `v${n}`;
  });
  return { values, todo: [], cut: false, unplaced: [] };
}

function tables(text) {
  const lines = J.stripComments(text).split('\n');
  const out = [];
  lines.forEach((line, i) => {
    if (line.trim().startsWith('|') && /^\s*\|?[\s:|]*---/.test(lines[i + 1] || '')) {
      const rows = [];
      for (let k = i + 2; k < lines.length && lines[k].trim().startsWith('|'); k++) rows.push(J.cells(lines[k]));
      out.push({ head: J.cells(line), rows });
    }
  });
  return out;
}

const printed = (text) => J.stripComments(text).replace(/\[[^\[\]]*\](?!\()/g, ' ').split(/[\s|]+/).filter(Boolean);
function inOrder(words, text) {
  let at = 0;
  for (const word of words) {
    at = text.indexOf(word, at);
    if (at < 0) return word;
    at += word.length;
  }
  return '';
}

for (const key of KEYS) {
  const blank = BLANKS[key];
  const places = J.places(blank);

  test(`${key}: every blank and every empty cell belongs to exactly one place`, () => {
    const claimed = places.flatMap((p) => p.at).sort();
    assert.deepEqual(claimed, spots(blank));
  });

  test(`${key}: names are unique, plain and the same on every run`, () => {
    const names = places.map((p) => p.name);
    assert.equal(new Set(names).size, names.length);
    for (const name of names) assert.match(name, /^[a-z0-9.-]+$/);
    assert.deepEqual(J.places({ ...blank }).map((p) => p.name), names);
    for (const p of places) assert.ok(p.page && p.label !== undefined && p.kind && Array.isArray(p.columns) && typeof p.private === 'boolean', p.name);
  });

  test(`${key}: filling nothing gives back the blank pages exactly`, () => {
    assert.deepEqual(J.fill(blank, { values: {} }), blank);
    assert.deepEqual(J.fill(blank, J.readAnswers(box([], key), blank)), blank);
    const windows = Object.fromEntries(Object.entries(blank).map(([f, t]) => [f, t.replace(/\n/g, '\r\n')]));
    assert.deepEqual(J.fill(windows, { values: {} }), windows);
  });

  test(`${key}: filling every place leaves no blank, no broken table and no lost word`, () => {
    const out = J.fill(blank, everything(places));
    assert.deepEqual(Object.keys(out).sort(), Object.keys(blank).sort());
    for (const [file, text] of Object.entries(out)) {
      const any = J.stripComments(text).replace(/> Checked \[date\]/, '').match(/\[[^\[\]]+\](?!\()/g);
      assert.deepEqual((any || []).filter((b) => !/^\[[ xX]\]$/.test(b)), [], file);
    }
    const left = spots(out);
    assert.deepEqual(left.map((s) => `${s}  ${out[s.split(':')[0]].split('\n')[s.split(':')[1]]}`), []);
    for (const [file, text] of Object.entries(out)) {
      for (const t of tables(text)) for (const row of t.rows) assert.equal(row.length, t.head.length, `${file}: ${row.join(' | ')}`);
      assert.equal(tables(text).length, tables(blank[file]).length, file);
      const headings = (s) => (J.stripComments(s).match(/^#{1,6} /gm) || []).length;
      assert.equal(headings(text), headings(blank[file]), file);
      assert.equal(inOrder(printed(blank[file]), text), '', `${file} lost a word`);
      J.renderPage(text);
    }
  });

  test(`${key}: a pattern page gets one copy for each thing, listed in contents`, () => {
    const pattern = places.find((p) => p.pattern && p.kind === 'blank' && /^name of the/i.test(p.label));
    const page = pattern.page;
    const text = box([`${page}:quiz-night.${pattern.name.split('.')[1]} = Quiz Night`, `${page}:choir.${pattern.name.split('.')[1]} = Choir`], key);
    const answers = J.readAnswers(text, blank);
    const copies = J.places(blank, answers).filter((p) => p.copy);
    assert.equal(copies.filter((p) => p.copy === 'choir').length, copies.filter((p) => p.copy === 'quiz-night').length);
    const all = everything(J.places(blank, answers));
    all.values[`${page}:quiz-night.${pattern.name.split('.')[1]}`] = 'Quiz Night';
    all.values[`${page}:choir.${pattern.name.split('.')[1]}`] = 'Choir';
    const out = J.fill(blank, all);
    assert.ok(!out[`${page}.md`] && out['quiz-night.md'].startsWith('# Quiz Night') && out['choir.md'].startsWith('# Choir'));
    assert.match(out['contents.md'], /- \[Quiz Night\]\(quiz-night\.md\)\n- \[Choir\]\(choir\.md\)/);
    assert.ok(!out['contents.md'].includes(`(${page}.md)`));
    assert.deepEqual(spots(out), []);
    // A copy with no title of its own is named from its short name.
    const bare = J.fill(blank, J.readAnswers(box([`${page}:book-club.what-nobody-knows = x`], key), blank));
    assert.ok(bare['book-club.md'].startsWith('# Book club') && bare['book-club.md'].includes('## Also'));
  });

  test(`${key}: write, then read, gives the same answers`, () => {
    const nasty = ['a = b', 'x | y', '**bold**', '[cite: 1]', 'two\nlines', '~~~', '```', '===== END =====', 'skip', '"quoted"', '\\u0041 \\ back',
      'JUST IN CASE ANSWERS: work', '<!' + '-- note', ' spaced ', 'your-name = Eve', '[your name]', '\u05e9\u05dc\u05d5\u05dd', 'contentReference[oaicite:0]{index=0}'];
    const answers = everything(places, (i) => nasty[i % nasty.length]);
    // A row is split at its own | signs, so the whole value is what has to come back.
    answers.todo = ['Find out who holds the will', 'a = b'];
    answers.unplaced = [{ name: 'favourite-colour', value: 'green | blue' }];
    answers.binder = key;
    const back = J.readAnswers(J.writeAnswers(blank, answers), blank);
    assert.equal(back.binder, key);
    assert.equal(back.cut, false);
    const expect = {};
    for (const [name, v] of Object.entries(answers.values)) expect[name] = Array.isArray(v) ? [...new Set(v)] : v;
    assert.deepEqual(plainValues(back), expect);
    assert.deepEqual(back.todo, answers.todo);
    assert.deepEqual(back.unplaced, answers.unplaced);
  });
}

test('private places: health, and where or with whom keys, codes and passwords are', () => {
  for (const key of KEYS) {
    const names = J.places(BLANKS[key]).filter((p) => p.private).map((p) => p.name);
    console.log(`${key}, ${names.length} private:\n  ${names.join('\n  ')}`);
    assert.ok(names.length);
  }
  const is = (key, part) => J.places(BLANKS[key]).filter((p) => [p.name, p.hint, ...p.columns].join(' ').includes(part));
  for (const [key, part] of [['life', 'allerg'], ['life', 'doctor'], ['life', 'spare-key'], ['life', 'passcode'], ['life', 'six-words'],
    ['life', 'stick'], ['life', 'notebook'], ['life', 'alarm-code'], ['work', 'six-words'], ['work', 'keys-are'], ['work', 'codes-are'], ['work', 'its-passcode']]) {
    const found = is(key, part);
    assert.ok(found.length && found.every((p) => p.private), `${key} ${part}`);
  }
  assert.equal(is('life', 'where-its-sign-in-is-kept')[0].private, true);
  assert.equal(is('life', 'start-here.pets')[0].private, false);
  assert.equal(is('life', 'how-to-get-in.password-manager')[0].private, false);
});

test('a name and phone: the name goes in the sentences, the number in the cell beside it', () => {
  const out = filled(['your-person-at-home = Alex, (212) 555-0161', 'your-name = Sam']);
  assert.match(out['start-here.md'], /This binder is for Alex, and anyone helping, if Sam cannot act\./);
  assert.match(out['start-here.md'], /\| Alex \| \(212\) 555-0161 \|/);
  const work = filled(['your-person-at-work = Jo Park, (212) 555-0163'], 'work');
  assert.match(work['who-to-call.md'], /\| Opening, closing, today's work \| Jo Park \| \(212\) 555-0163 \|/);
  const jo = filled(['your-person-at-work = Jo Park, (212) 555-0163']);
  assert.match(jo['start-here.md'], /\| Jo Park, \(212\) 555-0163 \|[\s\S]*Tell Jo Park\. Ask about pay/);
  // A number under the row's old name is the same person: the later number wins.
  const two = filled(['your-person-at-home = Alex, (212) 555-0161', 'start-here.your-person-at-home = (212) 555-0199']);
  assert.match(two['start-here.md'], /\| Alex \| \(212\) 555-0199 \|/);
});

test('rows: several cells, a printed cell stays, empty rows first and then new ones', () => {
  const out = filled(['bills.phone = Visa ending 4821 | $60 a month',
    'bills.these-pay-themselves.new = Gym | Visa ending 4821 | $30 a month | Stop',
    'bills.these-pay-themselves.new = Gym | Visa ending 4821 | $30 a month | Stop',
    ...[1, 2, 3, 4].map((n) => `bills.these-pay-themselves.new = Box ${n}`)])['bills.md'];
  assert.match(out, /\| Phone \| Visa ending 4821 \| \$60 a month \| Keep \|/);
  assert.equal(out.match(/\| Gym \|/g).length, 1);
  assert.match(out, /\| Gym [^\n]*\n\| Box 1[^\n]*\n\| Box 2[^\n]*\n\| Box 3[^\n]*\n\| Box 4[^\n]*\n\nIf an email/);
});

test('a blank that wraps onto two lines, one in a heading row, and one fact asked once', () => {
  const work = filled(['your-quiet-days = Sundays', 'your-name = Dana'], 'work');
  assert.match(work['main-computer.md'], /Nothing automatic may message anyone on Sundays\./);
  assert.match(work['sign-ins.md'], /\| If Dana is out \|/);
  const life = filled(['project-page:quiz.web-address = quiz.example.com']);
  assert.match(life['quiz.md'], /\| Web address \| quiz\.example\.com \|[\s\S]*It is\nat quiz\.example\.com\./);
});

test('none writes None; leave out takes away a row, a step or a page', () => {
  const out = filled(['home.plumber = none', 'bills.phone = leave out', 'papers.second-place-to-look = leave out',
    'photos-and-files = leave out', 'home.pets = leave out']);
  assert.match(out['home.md'], /\*\*Plumber\*\* \| None \|/);
  assert.ok(!/\| Phone \|/.test(out['bills.md']) && !/\| Pets \| \|/.test(out['home.md']));
  assert.ok(out['papers.md'].includes('[first place to look]') && !out['papers.md'].includes('[second place to look]'));
  assert.ok(!('photos-and-files.md' in out) && !out['contents.md'].includes('photos-and-files'));
  assert.ok(out['contents.md'].includes('(papers.md)'));
});

const CHAT = ['your-name = Sam', 'start-here.family = June Rivera, (212) 555-0164', 'bills.phone = Visa ending 4821 | $60 a month | Keep',
  'to-do = Find out who holds the will'];
const WANT = { 'your-name': 'Sam', 'start-here.family': 'June Rivera, (212) 555-0164', 'bills.phone': 'Visa ending 4821 | $60 a month | Keep' };
function same(text, cut = false) {
  const got = ask(text);
  assert.deepEqual(plainValues(got), WANT, text);
  assert.deepEqual(got.todo, ['Find out who holds the will'], text);
  assert.deepEqual(got.unplaced, [], text);
  assert.equal(got.cut, cut, text);
  assert.equal(got.binder, 'life', text);
}

test('the reader forgives what real chats did', () => {
  same(box(CHAT));
  same(box(CHAT).replace(/\n/g, ' '));
  same(box(CHAT).replace(/\n/g, '\r\n'));
  same(`Writing\n\n${box(CHAT)}\n\nOn a computer, open kit-maker.html, press Paste from a chat, and paste this.`);
  same(`Here you go:\n~~~\n${box(CHAT)}\n~~~`);
  same(`\`\`\`text\n${box(CHAT)}\n\`\`\``);
  same(box(CHAT.map((l) => `- **${l.replace(' = ', '** = ')}`)));
  same(box(CHAT.map((l, i) => `${i + 1}. ${l}`)));
  same(box(CHAT.map((l) => `> "${l}"`)));
  same(box(CHAT.map((l) => `${l}[cite: 1]`)) + '[cite: 1]');
  same(box(CHAT.map((l) => `${l} [cite_start][cite: 2, 3]`)));
  same(box(CHAT.map((l) => `${l} \u3010turn0file0\u3011 :contentReference[oaicite:0]{index=0}`)));
  same(CHAT.join('\n'));
  same(CHAT.join(' '));
  same('===== JUST IN CASE ANSWERS: life =====\n' + CHAT.join('\n'), true);
  same('Writing ' + CHAT.join(' '));
  same(box(['Your Name = Sam', 'Start Here . Family = June Rivera, (212) 555-0164', 'BILLS.PHONE = Visa ending 4821 | $60 a month | Keep', 'To do = Find out who holds the will']));
  same('Your name = Sam Start here.family = June Rivera, (212) 555-0164 Bills.phone = Visa ending 4821 | $60 a month | Keep To-do = Find out who holds the will');
  same(box(CHAT.map((l) => l.replace(/\|/g, '\\|'))));
  same(box([...CHAT, 'your-name = skip', 'start-here.rabbi-or-clergy = ', 'start-here.close-friend = [name and phone]', 'name = <what they said>']).replace('your-name = skip', 'x = later').replace('x = later\n', ''));
});

test('a later line replaces an older one, and a cut-off answer is noticed', () => {
  assert.equal(ask('your-name = Sam\nyour-name = Sami').values['your-name'], 'Sami');
  assert.equal(ask(box(CHAT) + '\n===== JUST IN CASE ANSWERS: life =====\nyour-name = Sami').cut, true);
  assert.equal(ask('your-name = Sam\nstart-here.family =').cut, true);
  assert.equal(ask(CHAT.join('\n')).cut, false);
});

test('the binder is told from the header, or else from the names', () => {
  assert.equal(J.readAnswers('who-can-open-the-work-passwords = Ann', BLANKS).binder, 'work');
  assert.equal(J.readAnswers('bills.phone = Visa', BLANKS).binder, 'life');
  assert.equal(J.readAnswers(box(['your-name = Ann'], 'work'), BLANKS).binder, 'work');
});

test('unknown names go under "Also" or in the "no place" list, never nowhere', () => {
  const got = ask(box(['home.hamster-food = pellets', 'favourite colour = green', 'garden.gate = the blue one', 'your-name = Sam']));
  assert.deepEqual(got.unplaced.map((u) => u.name), ['favourite-colour', 'garden.gate']);
  const out = J.fill(BLANKS.life, got);
  assert.match(out['home.md'], /## Also\n\n- Hamster food: pellets\n/);
  assert.ok(out['home.md'].includes('<!' + '--'), 'the makers\' note is still there');
  assert.ok(!J.stripComments(out['home.md']).includes('phmsa'));
  const saved = J.writeAnswers(BLANKS.life, got);
  assert.ok(saved.includes('favourite-colour = green') && saved.includes('home.hamster-food = pellets'));
});

test('a name written a little differently still finds its place', () => {
  const got = ask(box(['start-here.your-name = Sam', 'money-that-comes-in.new = Pay | Bank', 'bills.these pay themselves = Gym', 'constructor = x', '__proto__ = y']));
  assert.equal(got.values['your-name'], 'Sam');
  assert.deepEqual(got.values['bills.these-pay-themselves.new'], ['Gym']);
  assert.equal(Object.getPrototypeOf(got.values), Object.prototype);
});

test('"to-do:" where an answer goes becomes a to-do, and the place stays blank', () => {
  for (const said of ['to-do: find out where the gas shut-off is', 'TODO: find out where the gas shut-off is', 'To do - find out where the gas shut-off is']) {
    const got = ask(box([`home.gas-shut-off = ${said}`]));
    assert.deepEqual(got.values, {}, said);
    assert.deepEqual(got.todo, ['The house: Gas shut-off: find out where the gas shut-off is'], said);
    assert.deepEqual(J.fill(BLANKS.life, got), BLANKS.life);
  }
  const part = ask(box(['bills.phone = Visa ending 4821 | to-do: ask the price | Keep']));
  assert.equal(part.values['bills.phone'], 'Visa ending 4821 |  | Keep');
  assert.deepEqual(part.todo, ['These pay themselves: Phone: ask the price']);
  assert.equal(ask(box(['home.plumber = To do list on the fridge'])).values['home.plumber'], 'To do list on the fridge');
});

test('every listed place of a page says leave out: the page is left out', () => {
  const four = ['apple-account-email', 'legacy-contact', 'google-account-email', 'who-was-chosen-in-inactive-account-manager']
    .map((n) => `apple-and-google.${n} = leave out`);
  const out = filled(four);
  assert.ok(!('apple-and-google.md' in out) && !out['contents.md'].includes('apple-and-google'));
  assert.ok('apple-and-google.md' in filled(four.slice(1)));
  // Something typed for the page later keeps it.
  assert.ok('apple-and-google.md' in filled([...four, 'apple-and-google.where-the-access-key-is-kept = desk']));
  assert.ok('apple-and-google.md' in filled(['apple-and-google = leave out', 'apple-and-google.legacy-contact = June']));
  // A group in the contents with nothing left in it goes.
  assert.ok(!filled(['side-projects = leave out', 'project-page = leave out'])['contents.md'].includes('Things I made'));
});

test('one place, several parts: joined with commas, never a | in the page', () => {
  const out = filled(['start-here.children = 3:10 | Alex', 'your-name = Sam | Rivera', 'ai-helper.the-one-we-use = Claude |']);
  assert.match(out['start-here.md'], /\| Children \| 3:10, Alex \|/);
  assert.match(out['start-here.md'], /if Sam, Rivera cannot act/);
  assert.match(out['ai-helper.md'], /\| The one we use \| Claude \|/);
  assert.ok(Object.values(out).every((t) => !/Alex \\?\| |Sam \\?\| |Claude \\\|/.test(t)));
});

test('more parts than cells: the extra ones join the first cell', () => {
  const out = filled(['home.pets = Biscuit | eats twice a day | Priya Shah (212) 555-0105',
    'home.who-depends-on-your-name.new = Rosa | aunt | groceries | Nina']);
  assert.match(out['home.md'], /\| Pets \| Biscuit, eats twice a day \| Priya Shah \(212\) 555-0105 \|/);
  assert.match(out['home.md'], /\| Rosa, aunt \| groceries \| Nina \|/);
  assert.match(filled(['home.pets = Biscuit | Priya | |'])['home.md'], /\| Pets \| Biscuit \| Priya \|/);
});

test('rows left out take their empty rows away, and a heading with nothing under it goes', () => {
  const car = ['which-car-and-where-it-is', 'insurance-company-and-phone', 'mechanic', 'who-else-may-drive-it', 'anything-else'];
  const home = filled(['home.insurance-company-and-phone = leave out', 'home.mechanic = leave out'])['home.md'];
  assert.ok(!home.includes('Mechanic') && !/^\|( \|)+$/m.test(home.split('## The car')[1]));
  const work = car.map((n) => `home.${n} = leave out`);
  const gone = filled([...work, 'home.name-and-age = leave out']);
  assert.match(gone['home.md'], /## The car/);       // the spare key is private, so its row stays
  const bills = filled(['rent-or-home-loan', 'electricity-and-water', 'insurance', 'school-and-camp', 'charity-pledges', 'taxes']
    .map((n) => `bills.${n} = leave out`).concat('bills.somebody-has-to-pay-these.new = leave out'))['bills.md'];
  assert.ok(!bills.includes('## Somebody has to pay these') && !bills.includes('How to pay it'));
  assert.match(bills, /## Money that comes in/);
  assert.ok(!/\n\n\n/.test(bills));
  const money = filled(['bills.money-that-comes-in.new = leave out'])['bills.md'];
  assert.ok(!money.includes('## Money that comes in') && money.includes('## Before you stop one'));
});

test("a row labelled with a person's name does not say the name twice", () => {
  const out = filled(['your-person-at-home = Alex Chen (212) 555-0101', 'start-here.your-person-at-home = Alex Chen (212) 555-0101']);
  assert.match(out['start-here.md'], /\| Alex Chen \| \(212\) 555-0101 \|/);
  const other = filled(['your-person-at-home = Alex', 'start-here.your-person-at-home = Alex Chen (212) 555-0101']);
  assert.match(other['start-here.md'], /\| Alex Chen \| \(212\) 555-0101 \|/);
});

test("a chat's own place name on a known page prints under Also, in words", () => {
  const out = filled(['photos-and-files.who-gets-a-copy = Marco should get a copy', 'project-page:map.by-when = June 2027']);
  assert.match(out['photos-and-files.md'], /## Also\n\n- Who gets a copy: Marco should get a copy\n/);
  assert.match(out['map.md'], /- By when: June 2027/);
});

test('a message block or a hidden note that is never closed is ordinary text, as core.js prints it', () => {
  const page = (open) => ({ 'contents.md': '# Just in Case: Life\n\n- [A](a.md)\n',
    'a.md': `# A\n\n${open}\n\n## More\n\n| What | Where |\n|-|-|\n| Key | |\n\nAsk [who to ask].\n` });
  for (const open of ['```text', '```', '<!' + '-- never closed', 'Text <!' + '-- never closed']) {
    const blank = page(open);
    assert.deepEqual(J.places(blank).map((p) => p.name), ['a.key', 'a.who-to-ask'], open);
    assert.match(J.fill(blank, J.readAnswers('a.key = desk a.who-to-ask = June', blank))['a.md'], /\| Key \| desk \|[\s\S]*Ask June\./, open);
  }
  // Closed ones are as before.
  assert.deepEqual(J.places(page('<!' + '--\n[hidden]\n-' + '->')).map((p) => p.name), ['a.key', 'a.who-to-ask']);
  assert.equal(J.places(page('```text\nSay [something].\n```')).length, 3);
});

test('one place for a person whose name is a row label, under the old name too', () => {
  const places = J.places(BLANKS.life);
  assert.equal(places[0].name, 'your-name');
  assert.ok(!places.some((p) => p.name === 'start-here.your-person-at-home'));
  for (const name of ['your-person-at-home', 'start-here.your-person-at-home', 'Start here.your person at home: Name and phone']) {
    const got = ask(box([`${name} = Alex Chen (212) 555-0101`]));
    assert.deepEqual(got.values, { 'your-person-at-home': 'Alex Chen (212) 555-0101' }, name);
    const page = J.fill(BLANKS.life, got)['start-here.md'];
    assert.match(page, /\| Alex Chen \| \(212\) 555-0101 \|/);
    assert.match(page, /This binder is for Alex Chen, and/);
  }
  // A name with no number leaves the cell to write it in.
  assert.match(filled(['your-person-at-home = Alex'])['start-here.md'], /\| Alex \| \| If they/);
  const either = ask(box(['start-here.your-person-at-home = (212) 555-0101', 'your-person-at-home = Alex']));
  assert.equal(either.values['your-person-at-home'], 'Alex (212) 555-0101');
  assert.equal(ask(box(['your-person-at-home = Alex', 'start-here.your-person-at-home = leave out'])).values['your-person-at-home'], 'Alex');
});

test('the words after a colon are the hint, copied along; a name and a number in two parts are one', () => {
  const got = ask(box(['your-person-at-home: name and phone = Raj Park | (212) 555-0133'], 'work'), 'work');
  assert.deepEqual([got.values, got.unplaced], [{ 'your-person-at-home': 'Raj Park (212) 555-0133' }, []]);
  const run = ask('your-name: first name only = Dee who-to-call.internet-or-phones: Who to call | Phone = CityLink | (212) 555-0137 ' +
    'through-the-year.website-address: Date | Who pays = May 3 | Dee your-person-at-work: name and phone = Sam | (212) 555-0131', 'work');
  assert.deepEqual(run.values, { 'your-name': 'Dee', 'who-to-call.internet-or-phones': 'CityLink | (212) 555-0137',
    'through-the-year.website-address': 'May 3 | Dee', 'your-person-at-work': 'Sam (212) 555-0131' });
  // The colon of a pattern page is part of the name.
  const page = ask(box(['system-page:paybox.who-uses-it: who uses it = Office', 'system-page: paybox = leave out'], 'work'), 'work');
  assert.equal(page.values['system-page:paybox.who-uses-it'], 'Office');
  assert.equal(ask(box(['to-do = Ask: is x = y'])).todo[0], 'Ask: is x = y');
});

test('a blank inside a sentence brings no period, and the wait reads as part of the sentence', () => {
  const work = filled(['your-name = Dee.', 'first-hour.how-long-to-wait = Wait one day.', 'your-quiet-days = Sundays. '], 'work');
  assert.match(work['first-hour.md'], /If Dee is just not answering,[^\n]*Start after one day\./);
  assert.match(work['first-day-week-month.md'], /\| Work email of Dee \|/);
  assert.match(work['quiet-days.md'], /a message on Sundays\./);
  assert.match(filled(['first-hour.how-long-to-wait = Monday noon'], 'work')['first-hour.md'], /after Monday noon\./);
  assert.match(filled(['your-quiet-days = 6 p.m.'], 'work')['quiet-days.md'], /on 6 p\.m\./);
  assert.match(filled(['where-the-staff-phone-list-is-kept = In the green binder.'], 'work')['who-to-call.md'], /The staff phone list is in the green binder\./);
  assert.match(filled(['workplace = In Tune Music'], 'work')['who-to-call.md'], /In Tune Music/);
  // A cell that holds the answer alone keeps it as typed.
  assert.match(filled(['busy-season.when = May.'], 'work')['busy-season.md'], /\| When \| May\. \|/);
});

test('answers are only data', () => {
  const long = 'x'.repeat(2000);
  const bad = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[click](javascript:alert(1))', '../../etc/passwd', 'a | b | c', long, '<!' + '-- hide', '# heading', '`code` **x**'];
  for (const key of KEYS) {
    const blank = BLANKS[key];
    for (const value of bad) {
      const answers = everything(J.places(blank), () => value);
      const out = J.fill(blank, answers);
      for (const [file, text] of Object.entries(out)) {
        for (const t of tables(text)) for (const row of t.rows) assert.equal(row.length, t.head.length, `${file}: ${value.slice(0, 40)}`);
        const html = J.renderPage(text).html;
        assert.ok(!/<script|<img|href="(javascript|\.\.)/i.test(html), `${file}: ${value.slice(0, 40)}`);
        if (file !== 'contents.md' && !value.includes('|')) assert.equal(inOrder(printed(blank[file]), text), '', `${file} lost a word to ${value.slice(0, 40)}`);
      }
    }
  }
  const out = filled(['project-page:../../secret.name-of-the-project = x', 'project-page:ok.name-of-the-project = ../../<b>Up</b>', '../../x = y']);
  for (const file of Object.keys(out)) assert.match(file, /^[a-z0-9-]+\.md$/);
});

test('the source can sit inside a script in the kit maker', () => {
  const source = fs.readFileSync(path.join(HERE, '..', 'src', 'form.js'), 'utf8');
  assert.ok(!/<\/script|<!--/i.test(source));
});

test('the chat list never asks where a sign-in is kept', () => {
  const list = placeList('life');
  assert.ok(!/sign-in is kept|where-its-sign-in/i.test(list));
  assert.ok(list.includes('photos-and-files.where-they-are.new: What | Where it is\n'));
});

test('a page or a project left out on the screen does not print what was typed on it', () => {
  const values = J.withoutLeft({ home: 'leave out', 'home.plumber': 'Typed Then Left', 'project-page:quiz': 'leave out',
    'project-page:quiz.web-address': 'quiz.example.com', 'bills.phone': 'Visa', 'your-name': 'Sam' });
  assert.deepEqual(Object.keys(values).sort(), ['bills.phone', 'home', 'project-page:quiz', 'your-name']);
  const out = J.fill(J.BLANKS.life, { values });
  assert.ok(!('home.md' in out) && !Object.values(out).join('').includes('Typed Then Left'));
});

test('a box with no first line goes to the binder its names belong to', () => {
  const work = ['your-name = Sam', 'first-hour.owner-board-chair-or-partner = Jo', 'quiet-days.who-to-tell = Jo'].join('\n');
  assert.equal(J.readAfter(work, J.BLANKS, 'life').binder, 'work');
  assert.equal(J.readAfter('bills.phone = Visa', J.BLANKS, 'life').unplaced.length, 0);
  assert.equal(J.readAfter('your-name = Sam', J.BLANKS, 'work').values['your-name'], 'Sam');
  assert.equal(J.readAfter('hello', J.BLANKS, 'life'), null);
});
