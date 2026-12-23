// CHROME_RENDER=/path/to/a-chrome-command node tools/make-pictures.mjs
// The three pictures in the README, made from the example: its printed "Start here" page, and its
// locked file before and after the six words. Run it after make-pdfs and make-example.
// Needs pdftoppm and pdftotext (from poppler) for the printed page.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './drive.mjs';

const chrome = process.env.CHROME_RENDER;
const OUT = path.join(ROOT, 'pictures');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jic-pictures-'));
fs.mkdirSync(OUT, { recursive: true });

// The printed page: the first sheet after the cover that is headed "1. Start here".
const pdf = path.join(ROOT, 'print', 'example-life.pdf');
const sheets = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).split('\f');
const first = sheets.findIndex((text) => /^\s*1\.\s+Start here\s+Life\b/.test(text));
if (first < 0) throw new Error('no Start here page in print/example-life.pdf');
execFileSync('pdftoppm', ['-png', '-r', '150', '-singlefile', '-f', String(first + 1), '-l', String(first + 1), pdf, path.join(OUT, 'start-here')]);

// The locked file, opened from the disk as a person opens it.
const words = /^`([a-z]+(?: [a-z]+){5})`$/m.exec(fs.readFileSync(path.join(ROOT, 'example', 'README.md'), 'utf8'))[1];
let ready = false, holding = [];
const server = http.createServer((req, res) => {
  const let_go = () => { res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); res.end(); };
  if (req.url === '/hold') return ready ? let_go() : void holding.push(let_go);
  ready = true;
  holding.forEach((go) => go());
  holding = [];
  let_go();
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const back = `http://127.0.0.1:${server.address().port}`;

for (const [name, opened] of [['words', false], ['open', true]]) {
  const page = path.join(scratch, `${name}.html`);
  const file = String(pathToFileURL(path.join(ROOT, 'example', 'For Robin.html')));
  fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}iframe{border:0;width:1000px;height:680px;display:block}</style>
<iframe></iframe><img src="${back}/hold" alt="" hidden><script>
var frame = document.querySelector('iframe');
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
frame.onload = async function () {
  var win = frame.contentWindow, doc = win.document;
  await wait(400);
  if (${opened}) {
    doc.getElementById('words').value = ${JSON.stringify(words)};
    doc.getElementById('go').click();
    while (!doc.getElementById('gate').hidden) await wait(50);
    win.location.hash = '#/work/online-orders';
    await wait(500);
  } else if (doc.activeElement) doc.activeElement.blur();
  await wait(300);
  fetch('${back}/ready');
};
frame.src = ${JSON.stringify(file)};
</script>`);
  const out = path.join(OUT, `${name}.png`);
  fs.rmSync(out, { force: true });
  ready = false;
  const child = spawn(chrome, ['--window-size=1000,680', '--force-device-scale-factor=1.6', '--allow-file-access-from-files',
    `--screenshot=${out}`, String(pathToFileURL(page))], { stdio: ['ignore', 'ignore', 'inherit'] });
  await new Promise((ok) => child.on('close', ok));
  if (!fs.existsSync(out)) throw new Error(`no picture: ${name}.png`);
}
server.close();
server.closeAllConnections();
fs.rmSync(scratch, { recursive: true, force: true });

for (const name of ['start-here', 'words', 'open']) {
  const size = fs.statSync(path.join(OUT, `${name}.png`)).size;
  if (size > 400 * 1024) throw new Error(`pictures/${name}.png is over 400 KB`);
  console.log(`pictures/${name}.png  ${Math.round(size / 1024)} KB`);
}
