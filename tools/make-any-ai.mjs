// Makes any-ai/life.txt and any-ai/work.txt: one file a person gives to any AI chat.
// Hand-written words and the rounds of questions come from tools/any-ai/. The list of places is read
// from the blank pages in templates/, by the same code the kit maker fills them with.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KITS = { life: 'Life', work: 'Work' };

const require = createRequire(import.meta.url);
for (const name of ['core.js', 'folder.js', 'form.js']) require(`./src/${name}`);
const J = globalThis.JIC;

const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8').replace(/\r\n?/g, '\n');

// HTML comments are notes for the kit's makers. They never reach the chat.
const clean = (text) => text.replace(/<!--[\s\S]*?-->/g, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

export function blankPages(key) {
  const dir = path.join(ROOT, 'templates', key);
  return Object.fromEntries(fs.readdirSync(dir).filter((name) => name.endsWith('.md')).map((name) => [name, read('templates', key, name)]));
}

function blocks(text) {
  const out = {};
  for (const part of clean(text).split(/^@@ /m).slice(1)) {
    const [name, ...rest] = part.split('\n');
    out[name.trim()] = rest.join('\n').trim();
  }
  return out;
}

// A chat file holds plain characters only, so a plain text box cannot spoil it.
const ascii = (text) => text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

// Never asked for: the pages fill these themselves, they name a page, or they are written on the day.
export const UNLISTED = ['who-to-call.news-about-your-name', 'first-day-week-month.staff-hours-reach-the-person-paying',
  'first-day-week-month.orders-forms-or-requests-arrive', 'if-we-must-close.day-and-date', 'if-we-must-close.reason',
  'if-we-must-close.time', 'if-we-must-close.day-and-date-we-open-again'];

// What fits in a place that stands inside a sentence, two to six words each.
const WORDS = {
  'one name only': ['who-decides-on-messages', 'how-to-get-in.who-can-open-the-work-passwords', 'who-else-opens-work-passwords',
    'first-hour.who-handles-staff-matters', 'first-hour.owner-board-chair-or-partner', 'quiet-days.who-to-tell',
    'quiet-days.who-may-message-everybody', 'ai-helper.who-can-help-open-it', 'ai-helper.who-helps-with-computers',
    'bills-to-keep-paid.who-pays-the-bills', 'start-here.who-else-opens-work-passwords'],
  'its name only': ['workplace', 'how-to-get-in.the-work-password-manager', 'busy-season.the-big-yearly-job',
    'system-page.name-of-the-system', 'project-page.name-of-the-project'],
  'phone number only': ['main-phone', 'first-hour.their-phone-number'],
};

// Clearer words for a chat than the page's own table heads. The pages keep theirs.
const HINTS = {
  ...Object.fromEntries(Object.entries(WORDS).flatMap(([hint, names]) => names.map((name) => [name, hint]))),
  'your-name': 'first name only',
  'first-hour.how-long-to-wait': 'time only, like one day',
  'start-here.how-long-to-wait': 'time only, like one day',
  'who-is-in-charge-of-the-accounts': 'one name only, who says yes before an account changes',
  'first-hour.the-locked-place-it-is-kept': 'a place, like the safe',
  'where-the-staff-phone-list-is-kept': 'where, starting with in or on',
  'which-work-computer': 'short name, like office computer',
  'where-that-computer-is': 'room only, like the office',
  'your-quiet-days': 'days only, like Sundays',
  'how-to-get-in.where-to-open-it': 'web address or app only',
  'how-to-get-in.who-else-can': 'the second name only',
  'how-to-get-in.where-sign-in-codes-go': 'which phone, few words',
  'how-to-get-in.work-email-address': 'the address only',
  'how-to-get-in.what-uses-this-email': 'what, in a few words',
  'who-decides.an-amount': 'amount only, like $300',
  'bills-to-keep-paid.where-bill-notices-arrive': 'a place, like work email',
  'if-we-must-close.another-way-to-reach-them': 'how, in few words',
  'if-we-must-close.what-to-press': 'what to press, briefly',
  'if-we-must-close.what-to-press-after': 'what to press, briefly',
  'ai-helper.the-kit-folder-on-that-computer': 'folder name only',
  'ai-helper.how-to-open-the-folder-in-it': 'one short step',
  'system-page.address-or-place': 'address or place only',
  'system-page.what-you-should-see': "few words, like today's lessons",
  'system-page.the-latest-entry-such-as-todays-order': 'few words only',
  'project-page.address-or-place': 'address or place only',
  'project-page.what-you-should-see': 'few words only',
  'project-page.web-address': 'the web address only',
  'main-computer.light-or-screen': 'what to look for',
  'main-computer.what-it-did-last-such-as-last': "what it did, few words",
  'main-computer.where-the-button-is': 'where on the computer',
  'main-computer.programs-that-must-run': 'program names only',
  'main-computer.where-the-backup-is-kept': 'a place only',
  'main-computer.where-it-is-kept': 'a place only',
  'side-projects.projects.new': 'What | Who uses it | keep, hand over to whom, or close | By when',
  'project-page.what-should-happen': 'keep, hand over to whom, or close',
  'photos-and-files.the-drive-for-copies': 'an empty drive kept for copies',
  // The pages have a third column, where the sign-in is kept. That one is typed at home, not in a chat.
  ...Object.fromEntries(['photos-on-the-phone', 'online-photo-albums', 'family-videos', 'important-documents',
    'old-drives-cameras-and-phones'].map((name) => [`photos-and-files.${name}`, 'Where it is'])),
  'photos-and-files.where-they-are.new': 'What | Where it is',
  'home.pets': 'Pet and what it needs | Who steps in',
  'bills.rent-or-home-loan': 'How to pay it, with the amount | When it is due',
  'start-here.do-not-close-these-yet.new': 'What | Why it must stay (also the account or card the job or the family depends on)',
};
// A question with no place on a page: its answer is printed under "Also" on that page.
export const EXTRAS = {
  'side-projects.company-or-trusted-information': 'a company of their own, or information people trusted them with',
};

// What goes in a place, when its name does not already say it.
function what(place) {
  if (HINTS[place.name]) return HINTS[place.name];
  const columns = place.columns.filter(Boolean).join(' | ');
  if (place.kind === 'new') return columns || place.hint.replace(/, /g, ' | ');
  if (place.kind === 'row') return columns;
  if (place.kind === 'cell') return columns || place.hint;
  if (/person at/.test(place.label)) return 'name and phone';
  return place.label.split(/\s+/).length > 7 ? place.label : '';
}

export function placeList(key) {
  const pages = blankPages(key);
  const all = J.places(pages).filter((place) => !place.private && !UNLISTED.includes(place.name));
  const out = [];
  const lines = (places, name) => {
    // Places in a row that take the same parts are listed under one line that says which.
    for (let i = 0; i < places.length;) {
      const same = what(places[i]);
      let end = i + 1;
      while (same && end < places.length && what(places[end]) === same) end++;
      if (end - i > 2) out.push(`Each indented one takes: ${same}`, ...places.slice(i, end).map((p) => `  ${name(p)}`));
      else out.push(...places.slice(i, end).map((p) => (same ? `${name(p)}: ${same}` : name(p))));
      i = end;
    }
  };
  out.push('Used on many pages:');
  lines(all.filter((p) => p.shared), (p) => p.name);
  for (const slug of [...new Set(all.filter((p) => !p.shared).map((p) => p.page))]) {
    const here = all.filter((p) => !p.shared && p.page === slug);
    const pattern = here[0].pattern;
    out.push('', pattern ? `Page ${slug}, one set of lines for each one they have. Put a short name of your own in place of NAME.` : `Page ${slug}`);
    lines(here, (p) => (pattern ? p.name.replace(slug, `${slug}:NAME`) : p.name));
    for (const [name, note] of Object.entries(EXTRAS)) if (name.startsWith(`${slug}.`)) out.push(`${name}: ${note}`);
  }
  return ascii(out.join('\n'));
}

export function build(key) {
  const own = blocks(read('tools', 'any-ai', `${key}.md`));
  const first = J.parseContents(blankPages(key)['contents.md']).groups[0].items[0].title;
  const values = { ...own, Kit: KITS[key], key, firstpage: first, places: placeList(key) };
  const out = clean(read('tools', 'any-ai', 'shared.md')).replace(/\{\{(\w+)\}\}/g, (all, name) => {
    if (!(name in values)) throw new Error(`nothing to put in ${all}`);
    return values[name];
  });
  return out.replace(/\n{3,}/g, '\n\n') + '\n';
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(ROOT, 'any-ai'), { recursive: true });
  for (const key of Object.keys(KITS)) {
    const text = build(key);
    fs.writeFileSync(path.join(ROOT, 'any-ai', `${key}.txt`), text);
    console.log(`any-ai/${key}.txt  ${text.split(/\s+/).filter(Boolean).length} words`);
  }
}
