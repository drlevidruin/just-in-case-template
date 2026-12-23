// Runs the real kit-maker.html in Chrome, with a folder handed to it, for make-pdfs and make-example.
// A small server on this computer only serves the page and takes back what it made.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { OUT, TOOLS } from './build.mjs';

export const ROOT = path.join(TOOLS, '..');
const chrome = process.env.CHROME_RENDER;
if (!chrome) throw new Error('set CHROME_RENDER to the command that runs Chrome');

function run(args) {
  return new Promise((ok) => {
    const child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'inherit'], env: { CHROME_RENDER_TIMEOUT: '300', ...process.env } });
    child.on('close', ok);
  });
}

const DRIVER = `<!doctype html><meta charset="utf-8"><iframe width="1200" height="800"></iframe><img src="/hold" alt=""><script>
function failed(what) { fetch('/failed', { method: 'POST', body: String(what) }); }
onerror = function (message) { failed(message); };
(async function () {
  var job = await (await fetch('/job')).json();
  var list = await Promise.all(job.names.map(async function (name, i) {
    return { path: name, file: new File([await (await fetch('/file?i=' + i)).blob()], name.split('/').pop()) };
  }));
  var frame = document.querySelector('iframe');
  await new Promise(function (ok) { frame.onload = ok; frame.src = '/maker'; });
  var win = frame.contentWindow, doc = win.document;
  var $ = function (id) { return doc.getElementById(id); };
  var until = async function (test) { while (!test()) await new Promise(function (r) { setTimeout(r, 25); }); };
  var printed = false, saved = null;
  win.print = function () { printed = true; };
  win.JIC.save = function (blob) { saved = blob; };
  await win.JIC.maker.load(list);
  // The maker draws its own six words, so the ones asked for are handed to it.
  if (job.words) win.JIC.pickWords = function () { return job.words.split(' '); };
  var made;
  if (job.step === 'print') {
    win.JIC.onePage = !!job.one;
    doc.querySelector('[data-print=' + job.binder + ']').click();
    await until(function () { return printed; });
    // The page as the kit maker would hand it to the printer: its own styles and its own sheets.
    made = '<!doctype html><html lang="en"><meta charset="utf-8"><title>' + doc.title + '</title>' +
      Array.from(doc.querySelectorAll('style')).map(function (s) { return s.outerHTML; }).join('') +
      '<style>@page{size:letter}</style><body class="has-print view-print">' + $('print').outerHTML + '</body></html>';
  } else {
    $('who').value = job.who;
    doc.querySelector('#pick .primary').click();
    var words = Array.from(doc.querySelectorAll('.words li')).map(function (li) { return li.textContent; });
    if (job.words) words = job.words.split(' ');
    await fetch('/words', { method: 'POST', body: words.join(' ') });
    doc.querySelector('[data-do=type]').click();
    $('again').value = words.join(' ');
    $('make').click();
    await until(function () { return saved; });
    made = saved;
  }
  await fetch('/done', { method: 'POST', body: made });
})().catch(function (e) { failed(e.stack || e); });
</script>`;

/* job: { files: [{ path, file }], step: 'print' | 'lock', binder, who, words, pick }. Returns what was made, as bytes.
   pick, when given, is the word list the page draws from, so an example can get words that are easy to type. */
export async function withMaker(job) {
  let made = null, holding = [];
  let page = fs.readFileSync(OUT, 'utf8');
  if (job.pick) {
    page = page.replace(/(<script type="application\/json" id="word-list">)[\s\S]*?(<\/script>)/, (all, a, b) => a + JSON.stringify(job.pick) + b);
  }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (body, type = 'text/plain') => { res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    const parts = [];
    req.on('data', (part) => parts.push(part));
    req.on('end', () => {
      if (url.pathname === '/driver') return send(DRIVER, 'text/html');
      if (url.pathname === '/maker') return send(page, 'text/html; charset=utf-8');
      if (url.pathname === '/job') return send(JSON.stringify({ ...job, files: undefined, tell: undefined, names: job.files.map((f) => f.path) }), 'application/json');
      if (url.pathname === '/file') return send(fs.readFileSync(job.files[url.searchParams.get('i')].file), 'application/octet-stream');
      if (url.pathname === '/hold') return made ? send('') : void holding.push(() => send(''));
      if (url.pathname === '/failed') { console.error(Buffer.concat(parts).toString()); made = Buffer.alloc(0); send(''); holding.forEach((go) => go()); return; }
      if (url.pathname === '/words') { if (job.tell) job.tell(Buffer.concat(parts).toString()); return send(''); }
      if (url.pathname === '/done') { made = Buffer.concat(parts); send(''); holding.forEach((go) => go()); return; }
      res.writeHead(404);
      res.end();
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jic-drive-'));
  await run(['--window-size=1300,900', `--screenshot=${path.join(scratch, 's.png')}`, `http://127.0.0.1:${server.address().port}/driver`]);
  server.close();
  server.closeAllConnections();
  fs.rmSync(scratch, { recursive: true, force: true });
  if (!made) throw new Error('the kit maker never answered');
  return made;
}

withMaker.pdf = async function (html, out) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jic-pdf-'));
  const file = path.join(scratch, 'binder.html');
  fs.writeFileSync(file, html);
  fs.rmSync(out, { force: true });
  await run(['--no-pdf-header-footer', `--print-to-pdf=${out}`, String(pathToFileURL(file))]);
  fs.rmSync(scratch, { recursive: true, force: true });
  if (!fs.existsSync(out)) throw new Error(`no PDF: ${out}`);
};
