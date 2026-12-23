// The reader of pages: the Markdown it knows, blanks, contents, folders and hostile text.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { folder, HERE, J, texts } from './load.mjs';

const render = (md, o) => J.renderPage(md, o);
const fixture = () => J.organize(folder(path.join(HERE, 'fixture')));

test('every part of the page format', () => {
  const made = render(['# Title', '', '> Checked [date]', '', '## Section', 'One line is one paragraph.', 'And another.', '',
    '1. First', '2. Second', '', '- Dash', '- [ ] To do', '', '| A | B |', '|---|---|', '| one | two |', '',
    '| | |', '|---|---|', '| Label | Fact |', '', '### It will not open', 'Press it again.', '',
    '```text', 'Read this', 'and that.', '', 'Then stop.', '```', '',
    '**bold** and *italic* and `code` and [words](https://example.org/a).'].join('\n'));
  for (const part of ['<h1>Title</h1>', 'class="meta"', '<h2>Section</h2>', '<p>One line is one paragraph.</p>', '<p>And another.</p>',
    '<ol start="1"', '<li>Second</li>', '<li>Dash</li>', 'class="check"', 'class="box"', 'class="data cols-2"', '<th scope="col">A</th>',
    'class="facts cols-2"', 'class="ask"><h3>It will not open</h3><p>Press it again.</p>', '<p>Read this and that.</p><p>Then stop.</p>',
    '<strong>bold</strong>', '<em>italic</em>', '<code>code</code>', 'href="https://example.org/a"']) {
    assert.ok(made.html.includes(part), part);
  }
  assert.deepEqual(made.messages, ['Read this and that.\n\nThen stop.']);
  assert.equal(made.title, 'Title');
});

test('phone numbers, web addresses and email addresses can be tapped', () => {
  const html = render('# T\nCall (212) 555-0142 or +44 20 7946 0958. See www.example.com, orders.example.com. Write to office@example.com.').html;
  for (const href of ['tel:2125550142', 'tel:+442079460958', 'https://www.example.com', 'https://orders.example.com', 'mailto:office@example.com']) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
  assert.ok(!/href[^>]*contents/.test(render('# T\nOpen contents.md and life/first-hour.md on March 1.').html));
});

test('links between pages', () => {
  const link = (url) => (url === 'who.md' ? '#/life/who' : null);
  assert.ok(render('# T\n[Who](who.md) [Gone](gone.md)', { link }).html.includes('<a href="#/life/who">Who</a> Gone'));
});

test('blanks are counted, ticks and links are not', () => {
  assert.equal(render('# T\n[your name] and [words](https://example.com)\n- [ ] one\n- [x] two\n`[not this]`').blanks, 1);
  assert.equal(render('# T\n```text\nHelp [your name] with [the sheet].\n```').blanks, 2);
  assert.equal(render('# T\n| A | B |\n|---|---|\n| x | |\n| | |').blanks, 1, 'a spare row is not counted');
  assert.equal(render('# T\n| A | B |\n|---|---|\n| | |\n| | |').blanks, 4, 'an empty table is all blanks');
  assert.equal(render('# T\n<!-- [hidden] -->\n<!--\n[also hidden]\n-->\nShown.').blanks, 0);
});

test('the contents file', () => {
  const c = J.parseContents('# Just in Case: Life\n\n## Start\n- [One](one.md)\n- [Two](./two.md)\n\n## Later\n1. [Three](three.md)\n');
  assert.equal(c.title, 'Just in Case: Life');
  assert.deepEqual(c.groups.map((g) => [g.name, g.items.map((i) => i.file)]), [['Start', ['one.md', 'two.md']], ['Later', ['three.md']]]);
});

test('the folder: pages in order, a missing page, a page not listed, dot files and the checklist', () => {
  const found = fixture();
  assert.deepEqual(Object.keys(found.binders).sort(), ['life', 'work']);
  assert.deepEqual(found.files.map((f) => f.name), ['letter.txt', 'photo.bin']);
  const life = J.checkBinder(texts(found.binders.life));
  assert.deepEqual(life.pages.map((p) => p.slug), ['first-hour', 'who-to-call', 'money']);
  assert.deepEqual(life.missing.map((m) => m.file), ['not-yet.md']);
  assert.deepEqual(life.extra, ['spare.md']);
  assert.deepEqual(life.secrets, []);
  assert.equal(life.pages[0].blanks, 4 + 1);
});

test('the folder: picked alone, the whole repo, and nothing useful', () => {
  const list = (...paths) => paths.map((p) => ({ path: p, file: p }));
  assert.ok(J.organize(list('life/contents.md', 'life/a.md')).binders.life);
  const repo = J.organize(list('repo/templates/life/contents.md', 'repo/my-kit/life/contents.md', 'repo/my-kit/files/a', 'repo/example/life/contents.md'));
  assert.equal(repo.binders.life.texts['contents.md'], 'repo/my-kit/life/contents.md');
  assert.equal(repo.files.length, 1);
  assert.match(J.organize(list('r/templates/life/contents.md', 'r/example/life/contents.md')).error, /more than one/);
  assert.match(J.organize(list('photos/a.jpg')).error, /No life or work/);
});

test('hostile text stays harmless', () => {
  const nasty = ['# <script>alert(1)</script>', '> <img src=x onerror=alert(1)>', '## </script><script>alert(2)</script>',
    '[a](javascript:alert(3)) [b](JaVaScRiPt:alert(4)) [c](data:text/html,x) [d](vbscript:x) [e]( javascript:x )',
    '[f](https://example.com/"onmouseover="alert(5))', '<a href="javascript:alert(6)">g</a>', '| <b> | x |', '|---|---|',
    '| </style> | [<i>] |', '```text', '</script><script>alert(7)</script>', '```', '- [ ] <iframe>'].join('\n');
  const html = render(nasty).html;
  assert.ok(!/<(script|img|iframe|b|i|style)\b/i.test(html), html);
  assert.ok(!/<\/(script|style)/i.test(html));
  for (const [, href] of html.matchAll(/href="([^"]*)"/g)) assert.match(href, /^(https?:|mailto:|tel:|#)/);
  assert.ok(!/<[^>]*\son[a-z]+="/i.test(html));
  const binder = J.readBinder({ 'contents.md': '# x"}</style><script>\n## <b>\n- [t](p"><.md)', 'p"><.md': '# a"}@import "x";</style>' });
  const doc = J.binderDoc('life', binder);
  assert.ok(!/<\/style|<script/i.test(doc.css + doc.html));
  assert.ok(!/"}@import/.test(doc.css));
  assert.equal(J.fileName('../..\\a<b>:c'), 'For a b c.html');
});

// Broken Markdown: nothing written on a page may vanish from print without a word.
test('a note that is never closed stays on the page, and its line is reported', () => {
  const md = '# T\n<!-- ask Sam\n## Power\nCall (212) 555-0142.\n\n<!--\nsource\n-->\nEnd.';
  const lines = [];
  const kept = J.stripComments(md, lines);
  assert.deepEqual(lines, [2]);
  assert.equal(kept.split('\n').length, md.split('\n').length);
  assert.ok(!kept.includes('source'), 'the closed note is still hidden');
  const html = render(md).html;
  for (const part of ['ask Sam', '<h2>Power</h2>', '555-0142', 'End.']) assert.ok(html.includes(part), part);
  assert.ok(render('# T\nType `<!--` here.\n## Next\nKept.\n-->').html.includes('Kept.'), 'inside backticks it is only text');
  assert.ok(!render('# T\nShown <!-- hidden --> too.').html.includes('hidden'));
});

test('a message block that is never closed swallows nothing and shows no hidden note', () => {
  for (const tail of ['', '\n\n```text\nSecond message.\n```']) {
    const made = render('# T\n```text\nHelp me.\n## Who\n| | |\n|---|---|\n| Lee | 555-0151 |\n<!-- private -->' + tail);
    for (const part of ['Help me.', '<h2>Who</h2>', '<table', '555-0151']) assert.ok(made.html.includes(part), part);
    assert.ok(!made.html.includes('private'));
    assert.equal(made.messages.length, tail ? 1 : 0);
  }
  assert.ok(render('# T\n```Call Pat first```\nThen wait.').html.includes('Call Pat first'));
});

test('a cell too many joins the last cell, and two dashes still make a table', () => {
  const html = render('# T\n| What | Phone |\n|--|--|\n| Router | 555-0142 | tap Restart |').html;
  assert.ok(html.includes('class="data cols-2"'));
  assert.ok(html.includes('555-0142 | tap Restart'));
  assert.ok(render('# T\n| A |\n|-|\n| x | |').html.includes('>x</td>'));
});

test('a phone number, address or file written as a link is still printed', () => {
  const html = (md) => render('# T\n' + md).html;
  assert.ok(html('[Call Sam](305-555-0100)').includes('Call Sam (305-555-0100)'));
  assert.ok(html('[The map](maps/door.png) ![The key](key.jpg)').includes('The map (maps/door.png) !The key (key.jpg)'));
  assert.ok(html('[Sam](tel:305-555-0100)').includes('data-short="305-555-0100"'));
  assert.ok(html('[Write](mailto:office@example.com)').includes('data-short="office@example.com"'));
  assert.ok(!html('[(212) 555-0100](tel:+12125550100) [office@example.com](mailto:office@example.com) [example.com](https://example.com)').includes('data-short'));
  assert.ok(!html('[Who](who.md) [top](#top)').includes('who.md'));
});

test('indented lines stay indented, and each line of a message keeps its own line', () => {
  const html = render('# T\n1. Choose:\n  - this\n  - that\n- [ ] one\n  - [ ] under').html;
  assert.equal((html.match(/<li class="sub">/g) || []).length, 3);
  assert.ok(render('# T\n```text\nDo these:\n- one\n- two\n```').html.includes('Do these:\n- one\n- two'));
  const css = fs.readFileSync(path.join(HERE, '..', 'src', 'doc.css'), 'utf8');
  assert.match(css, /\.doc \.msg p \{ white-space: pre-line; \}/);
  assert.match(css, /\.doc li\.sub \{/);
});

test('blanks: said to be empty, never wider than their place, full width when alone', () => {
  const html = render('# T\n### [what goes wrong]\n[what to do]\n\n| A | B |\n|---|---|\n| [who] | x |').html;
  assert.ok(html.includes('role="img" aria-label="Blank: what to do" style="min-width:min(11ch,100%)"'));
  for (const part of ['<h3 class="whole">', '<p class="whole">', '<td class="whole">']) assert.ok(html.includes(part), part);
});

test('the sheet of words says it needs a computer, and takes a date', () => {
  const words = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.match(J.wordsDoc(words, 'For Robin.html').html, /<h1>For Robin\.html<\/h1><p>Opens on a computer, not on a phone\.<\/p>/);
  assert.match(J.wordsDoc(words, 'For Robin.html', 'May 2, 2030').html, /For Robin\.html<br>May 2, 2030<\/h1>/);
});

test('a phone number stays on one line, as a link, in a link label and in a message', () => {
  const html = render('# T\n[Call (212) 555-0142](https://example.com)\n```text\nCall (212) 555-0151.\n```').html;
  assert.ok(html.includes('<span class="nw">(212) 555-0142</span>'));
  assert.ok(html.includes('<span class="nw">(212) 555-0151</span>'));
  const css = fs.readFileSync(path.join(HERE, '..', 'src', 'doc.css'), 'utf8');
  assert.match(css, /\.doc \.nw, \.doc a\[href\^="tel:"\] \{ white-space: nowrap;/);
});

test('a search result is cut between words, and cells are kept apart', () => {
  const text = 'Alphabetical '.repeat(6) + 'electrician, call (212) 555-0142 about the panel in the basement ' + 'afterwards '.repeat(8);
  const cut = J.snippet(text, 'electr');
  assert.match(cut, /^\.\.\.Alphabetical .*electrician.*\.\.\.$/);
  for (const word of cut.slice(3, -3).split(' ')) assert.ok(text.split(/[\s,]+/).includes(word.replace(/,$/, '').split('\u00a0').pop()), word);
  assert.equal(J.snippet('Short line.', 'short'), 'Short line.');
  assert.equal(J.rowsWithCommas('<tr><th>Who</th><th>Phone</th></tr><tr><td>Lee</td><td></td></tr>'),
    '<tr><th>Who,</th><th>Phone</th></tr><tr><td>Lee</td><td></td></tr>');
});

test('a blank alone in its cell is written on the row line, and names and numbers get long lines', () => {
  const css = fs.readFileSync(path.join(HERE, '..', 'src', 'doc.css'), 'utf8');
  assert.match(css, /td\.whole > \.blank::before \{ border-bottom: 0;/);
  const html = render('# T\n[name and phone] [who has keys] [your name]').html;
  assert.ok(html.includes('class="blank long"') && html.includes('class="blank mid"') && html.includes('<span class="blank" role="img" aria-label="Blank: your name"'));
});

test('the printed cover has a line for the name, or the name', () => {
  const cover = (text) => J.binderDoc('life', J.readBinder({ 'contents.md': '# K\n- [S](start-here.md)', 'start-here.md': text })).html.split('</article>')[0];
  assert.match(cover('# S\nThis is for Robin, and anyone helping, if Dana cannot act.'), /<p class="whole owner">Dana<\/p>/);
  assert.match(cover('# S\nThis is for [a], and anyone helping, if [your name] cannot act.'), /<p class="whole owner"><span class="blank"/);
});
