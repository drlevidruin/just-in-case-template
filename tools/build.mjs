// node tools/build.mjs      puts tools/src together into kit-maker.html. No packages to install.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The places the screens do not ask about are the ones a chat is not asked about. One list for both.
import { UNLISTED } from './make-any-ai.mjs';

export const TOOLS = path.dirname(fileURLToPath(import.meta.url));
export const OUT = path.join(TOOLS, '..', 'kit-maker.html');
const read = (name) => fs.readFileSync(path.join(TOOLS, 'src', name), 'utf8').replace(/\r\n/g, '\n');

export const SHARED = ['core.js', 'folder.js', 'lock.js', 'doc.js'];

// The blank pages, as they are today, carried inside the kit maker: the form and the pasted answers go into them.
export function blankPages() {
  return Object.fromEntries(['life', 'work'].map((key) => {
    const dir = path.join(TOOLS, '..', 'templates', key);
    return [key, Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()
      .map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n')]))];
  }));
}

// data is set before the last file, which starts the page and may need it at once, as after a reload.
function script(names, data = '') {
  const text = '\n' + names.slice(0, -1).map(read).join('\n') + data + '\n' + read(names.at(-1));
  // Either of these inside a script would end it early or confuse the browser's reading of it.
  if (/<\/script|<!--/i.test(text)) throw new Error('a script source holds </script or an HTML comment');
  return text;
}

const policy = (js) => "default-src 'none'; " +
  `script-src 'sha256-${crypto.createHash('sha256').update(js, 'utf8').digest('base64')}'; ` +
  "style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

export function fonts() {
  const latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, ' +
    'U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
  return [['Montserrat', 'normal', '500 800', 'montserrat'], ['Lora', 'normal', '400 600', 'lora'], ['Lora', 'italic', '400 600', 'lora-italic']]
    .map(([family, style, weight, file]) => `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};` +
      `src:url(data:font/woff2;base64,${fs.readFileSync(path.join(TOOLS, 'src', 'fonts', `${file}.woff2`)).toString('base64')}) format('woff2');` +
      `unicode-range:${latin}}`).join('\n');
}

// Placeholders are filled in one pass, so nothing put in is ever read as a placeholder.
const fill = (template, values) => template.replace(/\{\{([A-Z]+)\}\}/g, (all, name) => (name in values ? values[name] : all));

const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

export function assemble() {
  const words = JSON.parse(read('words.json'));
  const readerJs = script([...SHARED, 'reader.js']);
  // {{TITLE}}, {{FONTS}} and {{DATA}} stay, for the kit maker to fill in.
  const reader = fill(read('reader.html'), {
    CSP: policy(readerJs), WORDS: json(words), STYLE: ['doc.css', 'base.css', 'reader.css'].map(read).join('\n'), SCRIPT: readerJs,
  });
  const makerJs = script([...SHARED.slice(0, 2), 'form.js', 'checks.js', ...SHARED.slice(2), 'maker.js'],
    `\nJIC.BLANKS = ${json(blankPages())};\nJIC.UNLISTED = ${json(UNLISTED)};\n`);
  return fill(read('maker.html'), {
    CSP: policy(makerJs), FONTS: fonts(), STYLE: ['doc.css', 'base.css', 'maker.css'].map(read).join('\n'),
    READER: json(reader), WORDS: json(words), SCRIPT: makerJs,
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = assemble();
  fs.writeFileSync(OUT, html);
  console.log(`kit-maker.html  ${Math.round(Buffer.byteLength(html) / 1024)} KB`);
}
