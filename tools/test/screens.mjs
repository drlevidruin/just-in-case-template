// CHROME_RENDER=/path/to/a-chrome-command node tools/test/screens.mjs
// Runs the real kit-maker.html, then the locked file it makes, opened from the disk with no network.
// The command takes Chrome's own arguments and returns when its screenshot is written.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { OUT } from '../build.mjs';
import { folder, HERE } from './load.mjs';

const chrome = process.env.CHROME_RENDER;
if (!chrome) throw new Error('set CHROME_RENDER to the command that runs Chrome');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jic-screens-'));
const locked = path.join(scratch, 'For Robin.html');
const fixture = folder(path.join(HERE, 'fixture'), 'my-kit/');
const bytes = fs.readFileSync;

let report = null, words = null, holding = [], done = false;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (body, type = 'text/plain') => {
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(body);
  };
  const parts = [];
  req.on('data', (part) => parts.push(part));
  req.on('end', () => {
    const body = Buffer.concat(parts);
    if (url.pathname === '/maker') return send(bytes(OUT), 'text/html; charset=utf-8');
    if (url.pathname === '/check') return send(bytes(path.join(HERE, 'check-maker.html')), 'text/html; charset=utf-8');
    if (url.pathname === '/common') return send(bytes(path.join(HERE, 'check-common.js')), 'text/javascript');
    if (url.pathname === '/list') return send(JSON.stringify(fixture.map((f) => f.path)), 'application/json');
    if (url.pathname === '/file') return send(bytes(fixture.find((f) => f.path === url.searchParams.get('path')).file), 'application/octet-stream');
    if (url.pathname === '/locked') { fs.writeFileSync(locked, body); words = url.searchParams.get('words'); return send('ok'); }
    if (url.pathname === '/hold') return done ? send('') : void holding.push(() => send(''));
    if (url.pathname === '/done') {
      report = body.toString();
      done = true;
      holding.forEach((go) => go());
      holding = [];
      return send('ok');
    }
    res.writeHead(404);
    res.end();
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

let failed = false;
async function run(title, url, flags = []) {
  report = null; done = false;
  const child = spawn(chrome, [...flags, '--window-size=1500,900', `--screenshot=${path.join(scratch, 'check.png')}`, url],
    { stdio: 'ignore', env: { ...process.env, CHROME_RENDER_TIMEOUT: '300' } });
  await new Promise((ok) => child.on('close', ok));
  console.log(`\n== ${title}\n${report ?? 'FAIL  the page never reported'}`);
  if (report === null || /^FAIL|CRASHED/m.test(report)) failed = true;
}

await run('Kit maker', `${base}/check`);
if (words) {
  await run('Locked file, from the disk with no network',
    `${pathToFileURL(path.join(HERE, 'check-reader.html'))}?${new URLSearchParams({ file: String(pathToFileURL(locked)), back: base, words })}`,
    ['--allow-file-access-from-files', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']);
} else failed = true;

server.close();
server.closeAllConnections();
if (process.env.KEEP) console.log(`\nkept: ${scratch}  words: ${words}`);
else fs.rmSync(scratch, { recursive: true, force: true });
console.log(failed ? '\nA check failed' : '\nEvery check passed');
process.exitCode = failed ? 1 : 0;
