// A phone that saved an old copy of the page moves itself to the newest version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { builtVersion, shouldReload, freshUrl, startUpdates } from '../js/ui/update.js';
import { build } from '../tools/build-site.mjs';

test('reads the build version from a module address', () => {
  assert.equal(builtVersion('https://x.github.io/hourbook/js/ui/update.js?v=ab12cd34'), 'ab12cd34');
  assert.equal(builtVersion('file:///repo/js/ui/update.js'), null);
});

test('moves only into a newer version, never mid-slip, and never loops', () => {
  const base = { current: 'old', latest: 'new', busy: false, tried: null, now: 100e3 };
  assert.equal(shouldReload(base), true);
  assert.equal(shouldReload({ ...base, latest: 'old' }), false, 'same version');
  assert.equal(shouldReload({ ...base, latest: null }), false, 'check failed');
  assert.equal(shouldReload({ ...base, current: null }), false, 'unbuilt copy');
  assert.equal(shouldReload({ ...base, busy: true }), false, 'slip open');
  assert.equal(shouldReload({ ...base, tried: { v: 'new', at: 80e3 } }), false, 'just tried this one');
  assert.equal(shouldReload({ ...base, tried: { v: 'new', at: 10e3 } }), true, 'a minute later is fine');
});

test('keeps the rest of the address, demo mode included', () => {
  assert.equal(freshUrl('https://x.github.io/hourbook/?demo', 'n1'), 'https://x.github.io/hourbook/?demo=&v=n1');
  assert.equal(freshUrl('https://x.github.io/hourbook/?v=glass#w', 'n1'), 'https://x.github.io/hourbook/?v=n1#w');
});

function fakeWindow() {
  const listeners = {};
  const store = {};
  const win = {
    replaced: null,
    location: { href: 'https://x.github.io/hourbook/', replace(u) { win.replaced = u; } },
    sessionStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); },
    removeEventListener: () => {},
    document: { hidden: false, addEventListener: (t, f) => { (listeners[t] ||= []).push(f); }, removeEventListener: () => {} },
  };
  return win;
}
const serve = (v) => async () => ({ ok: true, json: async () => ({ v }) });

test('waits while a bet is being made, then moves once it is quiet', async () => {
  const win = fakeWindow();
  let busy = true;
  const u = startUpdates({ isBusy: () => busy, win, fetchFn: serve('new'), current: 'old' });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(win.replaced, null);
  busy = false;
  await u.check();
  assert.equal(win.replaced, 'https://x.github.io/hourbook/?v=new');
  u.stop();
});

test('stays put when the live version is the one running', async () => {
  const win = fakeWindow();
  const u = startUpdates({ isBusy: () => false, win, fetchFn: serve('same'), current: 'same' });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(win.replaced, null);
  u.stop();
});

test('the build publishes the same version the page loads', () => {
  build({});
  const { v } = JSON.parse(readFileSync(new URL('../_site/version.json', import.meta.url), 'utf8'));
  const html = readFileSync(new URL('../_site/index.html', import.meta.url), 'utf8');
  assert.match(v, /^[0-9a-f]{8}$/);
  assert.ok(html.includes(`js/app.js?v=${v}`));
  const mod = readFileSync(new URL('../_site/js/app.js', import.meta.url), 'utf8');
  assert.ok(mod.includes(`./ui/update.js?v=${v}`));
});
