// The page's own source files, loaded into Node the way the browser loads them.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blankPages } from '../build.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
for (const name of ['core.js', 'folder.js', 'checks.js', 'lock.js', 'doc.js', 'form.js']) require(path.join(HERE, '..', 'src', name));
export const J = globalThis.JIC;
J.BLANKS = blankPages();

// Every file under a folder, as the page receives it from a folder picker.
export function folder(root, prefix = path.basename(root) + '/') {
  const out = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) out.push(...folder(full, prefix + entry.name + '/'));
    else out.push({ path: prefix + entry.name, file: full });
  }
  return out;
}

export function texts(binder) {
  return Object.fromEntries(Object.entries(binder.texts).map(([name, file]) => [name, fs.readFileSync(file, 'utf8')]));
}
