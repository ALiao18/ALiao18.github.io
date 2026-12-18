// Pre-commit checks for the site. Run: node scripts/check.mjs (the git hook in .githooks runs it).
// Exits non-zero, listing every failure, if a commit would publish something broken:
//   1. every assets/*.js parses
//   2. POSTS / BOOKS / PHOTOS in assets/library.js: unique ids, files exist, links point to real ids
//   3. every relative href/src in the HTML pages points to a file in the repo
//   4. resume.pdf exists and is a PDF
//   5. no junk (.DS_Store, editor or local tool files) is staged
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const fail = (msg) => failures.push(msg);
const at = (p) => join(ROOT, p);

// 1. scripts parse
for (const f of readdirSync(at('assets')).filter((f) => f.endsWith('.js'))) {
  try { new vm.Script(readFileSync(at(`assets/${f}`), 'utf8'), { filename: f }); }
  catch (e) { fail(`assets/${f}: ${e.message}`); }
}

// 2. content library
const sandbox = { window: {} };
try { vm.runInNewContext(readFileSync(at('assets/library.js'), 'utf8'), sandbox); } catch { /* reported above */ }
const lists = { POSTS: 'href', BOOKS: null, PHOTOS: 'src' };
const ids = new Set();
for (const [name, fileKey] of Object.entries(lists)) {
  for (const e of sandbox.window[name] ?? []) {
    if (!e.id) fail(`${name}: entry without an id (${e.t})`);
    else if (ids.has(e.id)) fail(`${name}: duplicate id '${e.id}'`);
    ids.add(e.id);
    if (fileKey && !e.placeholder && !existsSync(at(e[fileKey] ?? ''))) fail(`${name} '${e.id}': ${fileKey} '${e[fileKey]}' not found`);
  }
}
for (const name of Object.keys(lists)) {
  for (const e of sandbox.window[name] ?? []) {
    for (const l of e.links ?? []) if (!ids.has(l)) fail(`${name} '${e.id}': links to unknown id '${l}'`);
  }
}

// 3. relative links in pages
const pages = ['index.html', '404.html',
  ...readdirSync(at('writings')).filter((f) => f.endsWith('.html') && !f.startsWith('_')).map((f) => `writings/${f}`)];
for (const page of pages) {
  const html = readFileSync(at(page), 'utf8');
  for (const [, url] of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
    if (!url || /^(?:[a-z]+:|\/\/|#)/i.test(url)) continue;          // external, mailto, data, anchors
    const target = normalize(join(dirname(page), url.split(/[?#]/)[0]));
    if (!existsSync(at(target))) fail(`${page}: link '${url}' points to missing file ${target}`);
  }
}

// 4. resume
if (!existsSync(at('resume.pdf'))) fail('resume.pdf: missing (the CV links download it)');
else if (readFileSync(at('resume.pdf')).subarray(0, 5).toString() !== '%PDF-') fail('resume.pdf: not a PDF');

// 5. staged junk
const staged = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=AM'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter(Boolean);
for (const p of staged) {
  if (/(^|\/)(\.DS_Store|\._.*|Thumbs\.db)$|\.swp$|^\.(claude|vscode|idea)\//.test(p)) fail(`${p}: junk file is staged`);
}

if (failures.length) {
  console.log(`Site checks FAILED:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Site checks passed.');
