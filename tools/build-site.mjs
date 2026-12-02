// Builds the static site into _site/ and writes js/config.js from the FIREBASE_CONFIG secret.
// FIREBASE_CONFIG may be plain JSON or the `const firebaseConfig = { ... };` block Firebase shows.
// With no config the site still builds and runs as a local demo.
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, '_site');
const FILES = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const DIRS = ['css', 'js'];
const NEEDED = ['apiKey', 'authDomain', 'projectId', 'appId'];

/** Turn the pasted config into an object, or explain what's wrong without printing it. */
export function parseConfig(text) {
  // Phones swap in curly quotes and odd spaces when copying, so put plain ones back.
  let raw = String(text || '')
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!raw) return null;
  try { return check(JSON.parse(raw)); } catch (e) { if (e.code === 'CONFIG') throw e; }
  // Just the lines inside the braces, with no braces around them.
  if (!raw.includes('{') && /\bapiKey\s*:/.test(raw)) raw = `{${raw.replace(/;\s*$/, '')}}`;
  const at = raw.search(/firebaseConfig\s*=/);
  const a = raw.indexOf('{', at < 0 ? 0 : at);
  let depth = 0, b = -1;
  for (let i = a; a >= 0 && i < raw.length; i++) {
    if (raw[i] === '{') depth++;
    else if (raw[i] === '}' && --depth === 0) { b = i; break; }
  }
  if (a < 0 || b < 0) throw fail('FIREBASE_CONFIG has no { ... } block in it.');
  let s = raw.slice(a, b + 1)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:"'])\/\/.*$/gm, '$1');
  s = s.replace(/'((?:[^'\\]|\\.)*)'/g, (_, x) => JSON.stringify(x.replace(/\\'/g, "'")));
  s = s.replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":');
  s = s.replace(/,\s*}/g, '}');
  let obj;
  try { obj = JSON.parse(s); } catch { throw fail('FIREBASE_CONFIG could not be read. Paste the firebaseConfig block from Project settings again.'); }
  return check(obj);
}

function check(obj) {
  if (!obj || typeof obj !== 'object') throw fail('FIREBASE_CONFIG is not an object.');
  const missing = NEEDED.filter((k) => typeof obj[k] !== 'string' || !obj[k]);
  if (missing.length) throw fail(`FIREBASE_CONFIG is missing ${missing.join(', ')}.`);
  if (/[\u2022\u25CF\u00B7*]|\.{3}|…/.test(obj.apiKey)) {
    throw fail('FIREBASE_CONFIG has a hidden apiKey (dots instead of letters). Copy the config again so the whole key shows.');
  }
  if (!/^AIza[\w-]{35}$/.test(obj.apiKey)) console.warn('Warning: the apiKey in FIREBASE_CONFIG does not look like a Firebase web key. Sign-in may fail.');
  const keep = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
  return Object.fromEntries(keep.filter((k) => obj[k]).map((k) => [k, String(obj[k])]));
}

function walk(dir) {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

function fail(msg) { const e = new Error(msg); e.code = 'CONFIG'; return e; }

export function build(env = process.env) {
  const cfg = parseConfig(env.FIREBASE_CONFIG || env.FIREBASE);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const f of FILES) if (existsSync(join(ROOT, f))) cpSync(join(ROOT, f), join(OUT, f));
  for (const d of DIRS) cpSync(join(ROOT, d), join(OUT, d), { recursive: true });
  writeFileSync(join(OUT, 'js', 'config.js'),
    `// Written by tools/build-site.mjs\nexport default ${JSON.stringify({ firebase: cfg }, null, 2)};\n`);
  // Bust the browser cache for the entry files on every deploy.
  const v = createHash('sha1').update(String(Date.now())).digest('hex').slice(0, 8);
  const html = readFileSync(join(OUT, 'index.html'), 'utf8')
    .replace('css/app.css', `css/app.css?v=${v}`)
    .replace('js/app.js', `js/app.js?v=${v}`);
  writeFileSync(join(OUT, 'index.html'), html);
  // Same version on every relative module import, so a deploy never mixes old and new files.
  for (const f of walk(join(OUT, 'js'))) {
    if (!f.endsWith('.js')) continue;
    const src = readFileSync(f, 'utf8');
    const out = src.replace(/(\bfrom\s*|\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"]+?\.js)\2/g, `$1$2$3?v=${v}$2`);
    if (out !== src) writeFileSync(f, out);
  }
  // The app reads this to notice that a newer version is live.
  writeFileSync(join(OUT, 'version.json'), JSON.stringify({ v }) + '\n');
  writeFileSync(join(OUT, '.nojekyll'), '');
  return { mode: cfg ? 'firebase' : 'demo', project: cfg?.projectId || null };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const r = build();
    console.log(r.mode === 'firebase' ? `Built _site for Firebase project ${r.project}.` : 'Built _site in demo mode (no FIREBASE_CONFIG).');
  } catch (e) {
    console.error(e.code === 'CONFIG' ? e.message : e);
    process.exit(1);
  }
}
