// node tools/test/browsers.mjs chrome|edge|firefox|safari
// Opens the locked file and the kit maker from the disk in a real browser, through the driver that
// GitHub's own test machines carry. No packages. Made for .github/workflows/browsers.yml.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WHICH = process.argv[2];
const WINDOWS = process.platform === 'win32';
const WORDS = 'spoon lemon ladder corner cloud basket';
const WRONG = 'lemon spoon ladder corner cloud basket';
const NAMES = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', safari: 'Safari' };
if (!NAMES[WHICH]) throw new Error('say which browser: chrome, edge, firefox or safari');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jic-' + WHICH + '-'));
// Safari takes no download folder from its driver, so its downloads are looked for where it puts them.
const downloads = WHICH === 'safari' ? path.join(os.homedir(), 'Downloads') : path.join(scratch, 'downloads');
fs.mkdirSync(downloads, { recursive: true });
const before = new Set(fs.readdirSync(downloads));
// Where the files to be opened are put: for Safari, inside Downloads, where a person's copy would be.
const opening = WHICH === 'safari' ? fs.mkdtempSync(path.join(downloads, 'jic-open-')) : path.join(scratch, 'open');

// ── The table ──

const rows = [];
let version = 'unknown', skipRest = '', note = '';
class NotTried extends Error {}
const one = (text) => String(text).replace(/\s+/g, ' ').replace(/\|/g, '/').trim().slice(0, 400);
function record(step, result, why = '') {
  rows.push({ step: step + note, result, why: one(why) });
  console.log(`${result.toUpperCase().padEnd(9)} ${step + note}${why ? '  (' + one(why) + ')' : ''}`);
}
/* A part is a run of steps that need each other: after one fails, the rest of it cannot be tried. */
function part() { skipRest = ''; }
async function step(name, fn, needed = true) {
  if (skipRest) return record(name, 'not tried', skipRest);
  try {
    const said = await fn();
    record(name, 'worked', typeof said === 'string' ? said : '');
  } catch (e) {
    if (e instanceof NotTried) record(name, 'not tried', e.message);
    else {
      record(name, 'failed', e.message);
      await snapshot();
    }
    if (needed) skipRest = 'an earlier step did not work';
  }
}
function expect(ok, why) { if (!ok) throw new Error(why); }
function report() {
  const table = [`### ${NAMES[WHICH]} ${version} on ${WINDOWS ? 'Windows' : 'Mac'}`, '', '| Step | Result | Note |', '| --- | --- | --- |',
    ...rows.map((r) => `| ${r.step} | ${r.result} | ${r.why} |`), ''].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + '\n');
  const count = (word) => rows.filter((r) => r.result === word).length;
  console.log(`\n${NAMES[WHICH]} ${version}: ${count('worked')} worked, ${count('failed')} failed, ${count('not tried')} not tried`);
}

// ── The driver ──

function program() {
  if (WHICH === 'safari') return '/usr/bin/safaridriver';
  const [folder, file] = { chrome: ['CHROMEWEBDRIVER', 'chromedriver'], edge: ['EDGEWEBDRIVER', 'msedgedriver'], firefox: ['GECKOWEBDRIVER', 'geckodriver'] }[WHICH];
  const name = file + (WINDOWS ? '.exe' : '');
  return process.env[folder] ? path.join(process.env[folder], name) : name;
}
const freePort = () => new Promise((ok) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});

let base = '', session = '', driver = null, driverSaid = '';

async function send(method, url, body, ms = 45000) {
  const res = await fetch(base + url, {
    method, signal: AbortSignal.timeout(ms),
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const { value } = await res.json();
  if (!res.ok) throw new Error(`${value?.error}: ${String(value?.message).split('\n')[0]}`);
  return value;
}
const wd = (method, url, body) => send(method, `/session/${session}${url}`, body);
const run = (script, ...args) => wd('POST', '/execute/sync', { script, args });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* Asks again and again until the answer is yes. */
async function until(what, ask, ms = 20000) {
  const end = Date.now() + ms;
  let last = '';
  for (;;) {
    try { const got = await ask(); if (got) return got; } catch (e) { last = e.message; }
    if (Date.now() > end) throw new Error(`waited for ${what}${last ? ': ' + last : ''}`);
    await sleep(100);
  }
}
const seen = (what, script, ...args) => until(what, () => run(script, ...args));
const text = (css) => run('var e = document.querySelector(arguments[0]); return e ? e.textContent : "";', css);
const count = (css) => run('return document.querySelectorAll(arguments[0]).length;', css);
const shows = (css) => run('var e = document.querySelector(arguments[0]); return !!(e && e.getClientRects().length);', css);

async function element(selector) {
  const using = selector.startsWith('//') ? 'xpath' : 'css selector';
  const found = await until(selector, async () => (await wd('POST', '/elements', { using, value: selector }))[0]);
  return Object.values(found)[0];
}
/* The driver scrolls only when a button is outside the window, and the form keeps a bar along the bottom
   that may lie over one. So it is brought to the middle first, as a person scrolling would. */
async function click(selector) {
  for (let again = 0; ; again++) {
    try {
      const id = await element(selector);
      await run('arguments[0].scrollIntoView({ block: "center" }); return true;', { 'element-6066-11e4-a52e-4f735466cecf': id });
      return await wd('POST', `/element/${id}/click`, {});
    } catch (e) {
      // A page draws its list again when the address changes, so what was found may be gone. Found again.
      if (again >= 5 || !/stale element/i.test(e.message)) throw e;
      await sleep(100);
    }
  }
}
const type = async (selector, words) => wd('POST', `/element/${await element(selector)}/value`, { text: words });
const button = (words) => `//button[normalize-space()='${words}']`;

async function start() {
  const port = await freePort();
  const args = WHICH === 'firefox' ? ['--port', String(port)] : WHICH === 'safari' ? ['-p', String(port)] : [`--port=${port}`];
  driver = spawn(program(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const keep = (part) => { driverSaid = (driverSaid + part).slice(-1500); };
  driver.stdout.on('data', keep);
  driver.stderr.on('data', keep);
  driver.on('error', (e) => keep(e.message));
  base = `http://127.0.0.1:${port}`;
  await until('the driver', async () => (await fetch(base + '/status', { signal: AbortSignal.timeout(2000) })).ok);
  const prefs = { 'download.default_directory': downloads, 'download.prompt_for_download': false };
  const chromium = { args: ['--no-first-run', '--no-default-browser-check'], prefs };
  const want = {
    chrome: { browserName: 'chrome', 'goog:chromeOptions': chromium, 'goog:loggingPrefs': { performance: 'ALL', browser: 'ALL' } },
    edge: { browserName: 'MicrosoftEdge', 'ms:edgeOptions': chromium, 'ms:loggingPrefs': { performance: 'ALL', browser: 'ALL' } },
    firefox: { browserName: 'firefox', 'moz:firefoxOptions': { prefs: {
      'browser.download.folderList': 2, 'browser.download.dir': downloads, 'browser.download.useDownloadDir': true,
      'browser.download.always_ask_before_handling_new_types': false,
      'browser.helperApps.neverAsk.saveToDisk': 'text/plain,text/html,application/octet-stream' } } },
    safari: { browserName: 'safari' },
  }[WHICH];
  const made = await send('POST', '/session', { capabilities: { alwaysMatch: want } }, 60000);
  session = made.sessionId;
  version = made.capabilities.browserVersion;
  try { await wd('POST', '/window/rect', { width: 1440, height: 900 }); } catch { /* the window it has will do */ }
}

async function snapshot() {
  try { console.log('  the page: ' + one(await run('return location.href + " :: " + document.body.innerText;'))); } catch { /* no page */ }
}

// The system's print box would stop the browser, so print is made to do nothing. Firefox hands a script a
// wrapped window, and the page only sees what is set on the real one.
const noPrintBox = () => run('var w = window.wrappedJSObject || window; w.print = w.Object; return true;');

// ── Opening a file as a double-click would ──

let server = null, probes = [], site = '';
async function serve() {
  server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url.startsWith('/probe')) { probes.push(url); res.writeHead(204); return res.end(); }
    const file = path.join(opening, path.basename(url));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${server.address().port}`;
}

let overHttp = false;
const address = (file, hash = '') => (overHttp ? `${site}/${encodeURIComponent(path.basename(file))}` : pathToFileURL(file).href) + hash;
async function open(file, selector) {
  // A blank page in between, so that opening the same file again loads it again.
  await wd('POST', '/url', { url: 'about:blank' });
  await wd('POST', '/url', { url: address(file) });
  await seen(path.basename(file) + ' to show', 'return !!document.querySelector(arguments[0]);', selector);
  await noPrintBox();
}

/* What the page asked for. Then a picture from this machine is put into it, which its own rule must refuse. */
const asked = [];
async function network(what) {
  const got = await run('return performance.getEntriesByType("resource").map(function (e) { return e.name; });');
  got.forEach((name) => asked.push({ what, name }));
  const tag = encodeURIComponent(what) + '-' + asked.length;
  await run('var i = new Image(); i.src = arguments[0]; document.body.appendChild(i); return true;', `${site}/probe/${tag}`);
  await sleep(700);
}

// ── Files on the disk ──

/* A file that was not there before, whole: its size has stopped changing. */
async function landed(pattern) {
  let size = -1;
  return until('the file in ' + downloads, async () => {
    const name = fs.readdirSync(downloads).find((n) => !before.has(n) && pattern.test(n));
    if (!name) return null;
    const now = fs.statSync(path.join(downloads, name)).size;
    const same = now > 0 && now === size;
    size = now;
    if (!same) await sleep(300);
    return same ? path.join(downloads, name) : null;
  }, 25000);
}

async function words(six) {
  await type('#words', six);
  await click('#go');
}
const opened = () => seen('the file to open', 'return document.getElementById("gate").hidden && !!document.querySelector("#main h1");');
const title = () => text('#main h1');

// ── 1. The locked file of the example ──

async function reader(file) {
  part();
  await step('Locked example: opens from the disk', async () => {
    try {
      await open(file, '#words');
    } catch (e) {
      if (WHICH !== 'safari') throw e;
      console.log('  from disk: ' + one(e.message));
      // Safari's driver may refuse files. What the window held is noted first, then the rest is tried
      // from this machine's own web server, and marked.
      let got = 'nothing that a script could read';
      try {
        got = await run('return [location.protocol, document.readyState, document.title || "no title", (document.body ? document.body.innerText.slice(0, 120) : "") || "no words", document.documentElement.outerHTML.length + " letters of page"].join(" / ");');
      } catch (x) { got = x.message; }
      overHttp = true;
      await open(file, '#words');
      overHttp = false;
      throw new NotTried('the driver would not show a file from the disk. The window held: ' + got);
    }
  }, false);
  if (rows.at(-1).result === 'not tried') { overHttp = true; note = ' (served by 127.0.0.1, not from disk)'; }
  await step('Locked example: wrong words are refused', async () => {
    await open(file, '#words');
    await words(WRONG);
    await seen('the refusal', 'return /don.t open this file/.test(document.getElementById("gate-error").textContent);');
    expect(await shows('#gate'), 'the gate went away');
  });
  await step('Locked example: the six words open it', async () => {
    await open(file, '#words');
    await words(WORDS);
    await opened();
  });
  await step('Locked example: Life and Work', async () => {
    await click("//div[@class='tabs']/a[normalize-space()='Work']");
    await seen('the Work list', 'var a = document.querySelector(".tabs a[aria-current]"); return !!a && a.textContent === "Work" && /#\\/work/.test(location.hash);');
    await click("//div[@class='tabs']/a[normalize-space()='Life']");
    await seen('the Life list', 'var a = document.querySelector(".tabs a[aria-current]"); return !!a && a.textContent === "Life" && /#\\/life/.test(location.hash);');
    expect(await count('#browse a.item') > 5, 'the list of pages is short');
  }, false);
  let first = '', second = '';
  await step('Locked example: one page', async () => {
    await click('#browse a.item[href="#/life/start-here"]');
    await seen('Start here', 'return location.hash === "#/life/start-here";');
    first = await title();
    await click('#browse a.item[href="#/life/bills"]');
    await seen('Bills', 'return location.hash === "#/life/bills" && document.querySelector("#main h1").textContent !== arguments[0];', first);
    second = await title();
    return `${first}, ${second}`;
  });
  await step('Locked example: back goes to the page before', async () => {
    await wd('POST', '/back', {});
    await seen('the page before', 'return location.hash === "#/life/start-here" && document.querySelector("#main h1").textContent === arguments[0];', first);
  }, false);
  await step('Locked example: search for a word', async () => {
    await type('#search', 'Robin');
    await seen('results', 'return document.querySelectorAll("#results li a").length > 0;');
    const found = await count('#results li a');
    await click('#results li a');
    await seen('a page from the results', 'return !!document.querySelector("#main h1");');
    return `${found} pages found`;
  }, false);
  await step('Locked example: Print Life makes the print pages', async () => {
    await noPrintBox();
    await run('var s = document.getElementById("search"); s.value = ""; s.dispatchEvent(new Event("input")); return true;');
    await click('[data-print="life"]');
    await seen('print pages', 'return document.body.classList.contains("has-print") && document.querySelectorAll("#print .sheet").length > 3;');
  }, false);
  await step('Locked example: nothing asked from the network', () => network('locked example'), false);
  await step('Locked example: a reload asks for the words again, then opens', async () => {
    const hash = await run('return location.hash;');
    await wd('POST', '/refresh', {});
    await seen('the gate', 'return !!document.getElementById("words") && !document.getElementById("gate").hidden;');
    await words(WORDS);
    await seen('the same page', 'return document.getElementById("gate").hidden && location.hash === arguments[0];', hash);
  }, false);
}

// ── 2 and 3. Fill it in, check, print, lock, save, and open what was saved ──

const TYPED = { 'your-name': 'Sam', 'start-here.family': 'June Rivera, (212) 555-0164', 'start-here.pets': 'Biscuit, a dog' };
const box = (name) => `#page textarea[data-n="${name}"]`;
const value = (name) => run('var e = document.querySelector(arguments[0]); return e ? e.value : null;', box(name));

async function maker(file) {
  part();
  let locked = '', answers = '', six = '';
  await step('Kit maker: opens from the disk', () => open(file, '#to-fill'));
  await step('Kit maker: nothing asked from the network, at the start', () => network('kit maker start'), false);
  await step('Kit maker: Fill it in here, Life', async () => {
    await click(button('Fill it in here'));
    await click("//div[@id='pick-binder']/a[normalize-space()='Life']");
    await element(box('your-name'));
  });
  await step('Kit maker: type into the boxes', async () => {
    for (const [name, words] of Object.entries(TYPED)) {
      await type(box(name), words);
      expect(await value(name) === words, `the box ${name} holds ${await value(name)}`);
    }
    await seen('Not saved', 'return document.getElementById("save-state").textContent === "Not saved";');
  });
  await step('Kit maker: next page and the back button', async () => {
    await click('#page-next');
    await seen('the next page', 'return location.hash === "#/fill/life/how-to-get-in";');
    await wd('POST', '/back', {});
    await seen('Start here', 'return location.hash === "#/fill/life/start-here";');
    await until('the typed words', async () => await value('start-here.family') === TYPED['start-here.family']);
  }, false);
  await step('Kit maker: Save my answers puts a file on the disk', async () => {
    await click('#save');
    await seen('the Saved line', 'return /^Saved my-answers-life-/.test(document.getElementById("save-state").textContent);');
    try {
      answers = await landed(/^my-answers-life-.*\.txt$/);
    } catch (e) {
      if (WHICH === 'safari') throw new NotTried('no file reached Downloads under the driver: ' + e.message);
      throw e;
    }
    const got = fs.readFileSync(answers, 'utf8');
    for (const words of Object.values(TYPED)) expect(got.includes(words), 'the saved file does not hold ' + words);
    return path.basename(answers);
  }, false);
  await step('Kit maker: Check and print', async () => {
    await click('#done');
    await seen('the check', 'return location.hash === "#/check" && /Start here/.test(document.getElementById("check").textContent);');
  });
  await step('Kit maker: print view, without the print box', async () => {
    await noPrintBox();
    await click('[data-print="life"]');
    await seen('the print view', 'return document.body.classList.contains("view-print") && document.querySelectorAll("#print .sheet").length > 3;');
    expect((await text('#print')).includes('June Rivera'), 'the typed answers are not in the print view');
    const sheets = await count('#print .sheet');
    await click('#back');
    await seen('Back', 'return !document.body.classList.contains("view-print");');
    return `${sheets} sheets`;
  }, false);
  await step('Kit maker: six words', async () => {
    await type('#who', 'Tester');
    await click('#pick .primary');
    await seen('six words', 'return document.querySelectorAll(".words li").length === 6;');
    six = await run('return Array.from(document.querySelectorAll(".words li")).map(function (li) { return li.textContent; }).join(" ");');
  });
  await step('Kit maker: type the words back and make the locked file', async () => {
    await click('[data-do="type"]');
    await type('#again', six);
    await click('#make');
    await until('the Saved line', async () => (await text('#lock .saved')) === 'Saved: For Tester.html', 45000);
  });
  await step('Kit maker: the locked file is on the disk', async () => {
    try {
      locked = await landed(/^For Tester.*\.html$/);
    } catch (e) {
      if (WHICH === 'safari') throw new NotTried('no file reached Downloads under the driver: ' + e.message);
      throw e;
    }
    const got = fs.readFileSync(locked, 'utf8');
    expect(!got.includes('June Rivera') && !got.includes(six), 'the file shows its inside');
    return `${path.basename(locked)}, ${Math.round(got.length / 1024)} KB`;
  });
  await step('Kit maker: nothing asked from the network, after making the file', () => network('kit maker end'), false);
  await step('Saved locked file: opens with its six words and holds the answers', async () => {
    if (!locked) throw new NotTried('there is no file');
    const here = path.join(opening, path.basename(locked));
    fs.copyFileSync(locked, here);
    await open(overHttp ? here : locked, '#words');
    await words(six);
    await opened();
    await click('#browse a.item[href="#/life/start-here"]');
    await seen('Start here', 'return location.hash === "#/life/start-here";');
    const got = await text('#main');
    for (const words of Object.values(TYPED)) expect(got.includes(words), 'not on the page: ' + words);
    await network('saved locked file');
  });
  part();
  await step('Saved answers: Open saved answers brings them back', async () => {
    if (!answers) throw new NotTried('there is no saved file');
    await open(file, '#to-fill');
    const copy = path.join(opening, path.basename(answers));
    fs.copyFileSync(answers, copy);
    // What the driver handed to the page is noted, so a driver's fault is told from the kit's.
    await run(`window.__got = 'nothing was chosen';
      document.addEventListener('change', function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        window.__got = f.size + ' bytes';
        f.text().then(function (t) { window.__got = f.size + ' bytes, read ' + t.length + ' letters'; },
          function (x) { window.__got = f.size + ' bytes, unreadable: ' + x.name; });
      }, true);
      return true;`);
    await upload('#saved-picker', copy);
    try {
      await seen('the answers', 'return /answers came in/.test(document.getElementById("came-title").textContent);');
    } catch (e) {
      const got = await run('return window.__got;');
      const real = fs.statSync(copy).size;
      const handed = got.startsWith(real + ' bytes, read ') && !got.endsWith(' read 0 letters');
      const why = `the file has ${real} bytes, the page was handed: ${got}`;
      if (WHICH === 'safari' && !handed) throw new NotTried('the driver could not hand over a file. ' + why);
      throw new Error(`${e.message}. ${why}`);
    }
    await click('#next');
    await seen('the form', 'return /^#\\/fill\\/life\\//.test(location.hash);');
    await run('location.hash = "#/fill/life/start-here"; return true;');
    await until('the typed words', async () => await value('start-here.family') === TYPED['start-here.family']);
    expect(await value('your-name') === 'Sam', 'the name did not come back');
  });
}

/* Hands a file to a file box, as choosing it in the system's window would. */
async function upload(selector, file) {
  await run('document.querySelector(arguments[0]).hidden = false; return true;', selector);
  try {
    await type(selector, file);
  } catch (e) {
    if (WHICH === 'safari') throw new NotTried('the driver cannot choose a file: ' + e.message);
    throw e;
  }
}

// ── 4. Paste from a chat, and a folder ──

const PASTED = ['Here you go.', '===== JUST IN CASE ANSWERS: life =====', 'your-name = Dana',
  'start-here.family = Lee Morgan, (212) 555-0142', 'to-do = Find out who holds the will', '===== END ====='].join('\n');

async function paste(file) {
  part();
  await step('Paste from a chat: the answers come in', async () => {
    await open(file, '#to-paste');
    await click(button('Paste from a chat'));
    await type('#pasted', PASTED);
    await click('#add');
    await seen('the count', 'return /^\\d+ answers? came in$/.test(document.getElementById("came-title").textContent);');
    const said = await text('#came-title');
    await click('#next');
    await seen('the form', 'return /^#\\/fill\\/life\\//.test(location.hash);');
    await click('#everything');
    await run('location.hash = "#/fill/life/start-here"; return true;');
    await until('the pasted words', async () => await value('start-here.family') === 'Lee Morgan, (212) 555-0142');
    expect(await value('your-name') === 'Dana', 'the name did not come in');
    await network('paste');
    return said;
  });
}

async function folder(file) {
  part();
  await step('Choose folder: a kit folder is read', async () => {
    if (WHICH === 'firefox' || WHICH === 'safari') throw new NotTried('this driver cannot choose a folder');
    const kit = path.join(scratch, 'my-kit');
    fs.cpSync(path.join(ROOT, 'example', 'life'), path.join(kit, 'life'), { recursive: true });
    await open(file, '#choose');
    await upload('#picker', kit);
    await seen('the check', 'return /Life\\d+ pages/.test(document.getElementById("check").textContent);');
    return one(await text('.binder.life summary'));
  }, false);
}

// ── A page left out ──

// In no blank page, so finding it can only mean that what was typed went in.
const MADE_UP = 'quibblewort';

/* Types the word on Life, Bills, leaves the page out, perhaps brings it back, locks, and searches the saved file. */
async function leftOut(file, who, bringBack) {
  await open(file, '#to-fill');
  await click(button('Fill it in here'));
  await click("//div[@id='pick-binder']/a[normalize-space()='Life']");
  await element(box('your-name'));
  await run('location.hash = "#/fill/life/bills"; return true;');
  const mine = box('bills.phone') + '[data-c="0"]';
  await type(mine, MADE_UP);
  await click('#page [data-leave="bills"]');
  await seen('the page to be left out', 'return !!document.querySelector(\'#page [data-back="bills"]\') && !document.querySelector(arguments[0]);', mine);
  if (bringBack) {
    await click('#page [data-back="bills"]');
    await until('the word to be back', async () => await run('var e = document.querySelector(arguments[0]); return !!e && e.value === arguments[1];', mine, MADE_UP));
  }
  await click('#done');
  await seen('the check', 'return location.hash === "#/check" && !!document.getElementById("who");');
  await type('#who', who);
  await click('#pick .primary');
  await seen('six words', 'return document.querySelectorAll(".words li").length === 6;');
  const six = await run('return Array.from(document.querySelectorAll(".words li")).map(function (li) { return li.textContent; }).join(" ");');
  await click('[data-do="type"]');
  await type('#again', six);
  await click('#make');
  await until('the Saved line', async () => (await text('#lock .saved')) === `Saved: For ${who}.html`, 45000);
  let locked;
  try {
    locked = await landed(new RegExp(`^For ${who}.*\\.html$`));
  } catch (e) {
    if (WHICH === 'safari') throw new NotTried('no file reached Downloads under the driver: ' + e.message);
    throw e;
  }
  const here = path.join(opening, path.basename(locked));
  fs.copyFileSync(locked, here);
  await open(overHttp ? here : locked, '#words');
  await words(six);
  await opened();
  await type('#search', MADE_UP);
  await seen('the search', 'return !!document.querySelector("#results li, #results .none");');
  return count('#results li a');
}

async function left(file) {
  part();
  await step('Left-out page: its words stay out of the locked file, and Bring it back puts them in', async () => {
    const out = await leftOut(file, 'Absent', false);
    expect(out === 0, `left out, yet the word is found on ${out} page(s) of the locked file`);
    const back = await leftOut(file, 'Present', true);
    expect(back > 0, 'brought back, yet the word is not in the locked file');
    return 'left out: not found; brought back: found';
  }, false);
}

// ── The network, all of it ──

async function traffic() {
  part();
  await step('The page\'s own rule refuses a request', async () => {
    expect(!probes.length, 'a request left the page: ' + probes.join(', '));
  }, false);
  await step('No request listed by the page', async () => {
    // Chrome and Edge list the pictures put in above even though they were refused. The step before proves that.
    const out = asked.filter((a) => !/^(data|blob|file):/.test(a.name) && !a.name.startsWith(site + '/probe') && !(overHttp && a.name.startsWith(site)));
    expect(!out.length, out.map((a) => a.what + ': ' + a.name).join(', '));
  }, false);
  await step('No request in the browser\'s network record', async () => {
    if (WHICH === 'firefox' || WHICH === 'safari') throw new NotTried('this driver keeps no network record');
    const log = await wd('POST', '/se/log', { type: 'performance' });
    const urls = log.map((e) => JSON.parse(e.message).message).filter((m) => m.method === 'Network.requestWillBeSent').map((m) => m.params.request.url);
    expect(urls.length, 'the record is empty');
    // The pictures put in on purpose are refused before they are sent, so they must not be here either.
    const out = urls.filter((u) => !/^(data|blob|file|about|chrome|edge|chrome-extension|devtools):/.test(u) && !u.startsWith(site + '/probe'));
    expect(!out.length, out.slice(0, 5).join(', '));
    return `${urls.length} requests, all from the disk or the page itself`;
  }, false);
}

// ── Run ──

function end(code) {
  report();
  driver?.kill();
  server?.close();
  server?.closeAllConnections();
  process.exit(code);
}
// One browser that hangs never takes the others' turn.
setTimeout(() => { record('The run finished in time', 'failed', 'stopped after 210 seconds'); end(1); }, 210000).unref();

const failed = () => rows.some((r) => r.result === 'failed');
try {
  fs.mkdirSync(opening, { recursive: true });
  // Copies, as if both files had just been downloaded.
  const locked = path.join(opening, 'For Robin.html');
  const kitMaker = path.join(opening, 'kit-maker.html');
  fs.copyFileSync(path.join(ROOT, 'example', 'For Robin.html'), locked);
  fs.copyFileSync(path.join(ROOT, 'kit-maker.html'), kitMaker);
  await serve();
  await start();
  await reader(locked);
  await maker(kitMaker);
  await left(kitMaker);
  await paste(kitMaker);
  await folder(kitMaker);
  await traffic();
  await send('DELETE', `/session/${session}`);
} catch (e) {
  record('The browser and its driver start', 'failed', e.message + ' ' + driverSaid);
}
end(failed() ? 1 : 0);
