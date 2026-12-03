// The Play lobby is looks only, and its motifs loop on one clock so a redraw never jumps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/ui/lobby.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

test('the lobby only opens games and reads the jackpot', () => {
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['./casino.js', './dom.js', './state.js'], 'no engine, wallet or network imports');
  const calls = [...src.matchAll(/db\(\)\??\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(calls)], ['watchJackpot'], 'the only store call reads the jackpot');
  assert.doesNotMatch(src, /fetch\(|localStorage|crypto|Math\.random|https?:/, 'no network, saving or randomness');
});

test('every lobby loop fits a whole number of times into the 24 s clock', () => {
  assert.match(src, /const CLOCK = 24000;/);
  const lobbyCss = css.slice(css.indexOf('/* ---------- Play lobby'));
  const loops = [...lobbyCss.matchAll(/animation:\s*(lt-[\w-]+)\s+([\d.]+)s[^;]*infinite/g)];
  assert.ok(loops.length >= 10, 'the motifs loop');
  for (const [, name, secs] of loops) assert.equal((24000 / (Number(secs) * 1000)) % 1, 0, `${name} (${secs}s) divides 24 s`);
  assert.match(lobbyCss, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.lobby \*[^}]*\.lstrip \*[^}]*animation: none !important/, 'reduced motion stops them');
});
