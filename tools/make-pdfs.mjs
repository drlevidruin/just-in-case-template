// CHROME_RENDER=/path/to/a-chrome-command node tools/make-pdfs.mjs
// Prints the blank and the example binders to print/ by running the real kit-maker.html:
// it loads the folder, presses Print, and Chrome prints what the kit maker put on the page.
// It also prints four single pages, each on its own, from the blank binders.
// The command takes Chrome's own arguments, such as --print-to-pdf=out.pdf and a page address.
// It stops if any page of a binder takes more than two sheets; reading them needs pdftotext (poppler).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withMaker, ROOT } from './drive.mjs';
import { folder } from './test/load.mjs';

// node tools/make-pdfs.mjs [folder]   writes them somewhere else, to look at before replacing print/.
const OUT_DIR = path.resolve(process.argv[2] || path.join(ROOT, 'print'));
fs.mkdirSync(OUT_DIR, { recursive: true });

// Chrome writes its whole browser string as the maker of a PDF. The new words take exactly the same
// room, filled out with spaces, so that nothing else in the file moves.
function sign(file) {
  const pdf = fs.readFileSync(file, 'latin1');
  const signed = pdf.replace(/\/Creator \((?:\\.|[^\\)])*\)/, (was) => {
    const now = '/Creator (Just in Case)\n/Author (Just in Case)';
    return now.length > was.length ? was : now.padEnd(was.length, ' ');
  });
  fs.writeFileSync(file, signed, 'latin1');
}

// Every sheet of a binder is headed with its page's number. The cover and the contents are not.
function twoSheetsAtMost(file) {
  const count = {};
  for (const sheet of execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).split('\f')) {
    const head = /^\s*(\d+\.\s+.+?)\s+(?:Life|Work)\s*$/.exec(sheet.split('\n').find((line) => line.trim()) || '');
    if (head) count[head[1]] = (count[head[1]] || 0) + 1;
  }
  if (!Object.keys(count).length) throw new Error(`No page headings could be read in ${file}.`);
  const long = Object.entries(count).filter(([, n]) => n > 2);
  if (long.length) {
    throw new Error(`${path.basename(file)}: ${long.map(([page, n]) => `"${page}" takes ${n} sheets`).join(', ')}. The most is 2.`);
  }
}
for (const [from, name] of [['templates', (b) => `${b}-blank.pdf`], ['example', (b) => `example-${b}.pdf`]]) {
  const files = folder(path.join(ROOT, from)).filter((f) => /^[^/]+\/(life|work)\/[^/]+\.md$/.test(f.path));
  for (const key of ['life', 'work']) {
    const out = path.join(OUT_DIR, name(key));
    const html = await withMaker({ files, step: 'print', binder: key });
    await withMaker.pdf(html, out);
    sign(out);
    twoSheetsAtMost(out);
    console.log(out);
  }
}

// One page by itself: a binder of one, printed with no cover and no number.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jic-one-'));
for (const [key, page, name] of [['life', 'start-here.md', 'life-start-here'], ['work', 'first-hour.md', 'work-first-hour'],
  ['work', 'system-page.md', 'work-one-system'], ['life', 'project-page.md', 'life-one-project']]) {
  const contents = path.join(scratch, `${key}.md`);
  fs.writeFileSync(contents, `# Just in Case\n\n- [page](${page})\n`);
  const files = [{ path: `one/${key}/contents.md`, file: contents }, { path: `one/${key}/${page}`, file: path.join(ROOT, 'templates', key, page) }];
  const out = path.join(OUT_DIR, `${name}.pdf`);
  await withMaker.pdf(await withMaker({ files, step: 'print', binder: key, one: true }), out);
  sign(out);
  console.log(out);
}
fs.rmSync(scratch, { recursive: true, force: true });
