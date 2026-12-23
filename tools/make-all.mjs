// CHROME_RENDER=/path/to/a-chrome-command node tools/make-all.mjs
// Makes everything that is made from the pages, in order, then runs every test. It stops at the first
// thing that goes wrong and says which. Needs Node, a Chrome command, and poppler (pdftoppm, pdftotext).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => path.join(ROOT, ...parts);

function step(name, work) {
  console.log(`\n== ${name}`);
  try {
    work();
  } catch (e) {
    console.error(`\nStopped at: ${name}.\n${e.status === undefined ? e.message : 'What went wrong is just above.'}`);
    process.exit(1);
  }
}
const node = (...args) => execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });

// How many sheets a PDF from Chrome has.
const sheets = (file) => (fs.readFileSync(file, 'latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;

step('Checking what is needed', () => {
  if (!process.env.CHROME_RENDER) throw new Error('Set CHROME_RENDER to the command that runs Chrome.');
  for (const tool of ['pdftoppm', 'pdftotext']) {
    try { execFileSync(tool, ['-v'], { stdio: 'ignore' }); } catch { throw new Error(`Install poppler first: ${tool} was not found.`); }
  }
});
step('The chat files', () => node('tools/make-any-ai.mjs'));
step('The kit maker', () => node('tools/build.mjs'));
step('The PDFs', () => node('tools/make-pdfs.mjs'));
step('The single pages fit on two sheets', () => {
  for (const name of ['life-start-here', 'work-first-hour', 'work-one-system', 'life-one-project']) {
    const n = sheets(at('print', `${name}.pdf`));
    console.log(`print/${name}.pdf  ${n}`);
    if (n < 1 || n > 2) throw new Error(`print/${name}.pdf has ${n} sheets. The most is 2.`);
  }
});
step('The sheet counts in the README', () => {
  const file = at('README.md');
  const text = fs.readFileSync(file, 'utf8').replace(/(<!-- sheets ([\w-]+) -->)[^<]*(<!-- \/sheets -->)/g, (all, open, name, close) => {
    const n = sheets(at('print', `${name}.pdf`));
    if (!n) throw new Error(`No sheets counted in print/${name}.pdf.`);
    console.log(`${name}  ${n}`);
    return `${open}${n} ${n === 1 ? 'sheet' : 'sheets'}${close}`;
  });
  fs.writeFileSync(file, text);
});
step('The locked example', () => node('tools/make-example.mjs'));
step('The pictures', () => node('tools/make-pictures.mjs'));
step('The tests', () => node('--test', ...fs.readdirSync(at('tools', 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => `tools/test/${f}`)));
step('The screens', () => node('tools/test/screens.mjs'));
console.log('\nEverything is made and every check passed.');
