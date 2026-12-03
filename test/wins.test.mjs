// Gemini's win overlay (winfx.js) and our rules for when it plays (wins.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = await import('jsdom')); } catch { /* not installed */ }

const keepAlive = setTimeout;
const sleep = (ms) => new Promise((r) => keepAlive(r, ms));

test("Gemini's win overlay is looks only: no imports, network or saving, randomness only in confetti", async () => {
  const src = await readFile(new URL('../js/ui/winfx.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\bimport\b|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|cookie|crypto|eval\(|new Function|db\(\)|firebase|https?:|url\(/, 'winfx.js stays on the page');
  assert.doesNotMatch(src, /<(main|header|footer|section|nav|aside)\b/, 'no page landmarks inside the app');
  assert.doesNotMatch(src, /[–—]/, 'no dashes in its words');
  const exported = [...src.matchAll(/^export\s+(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(exported, ['mount']);
  // Math.random only inside the confetti engine, which draws on a canvas and writes no text.
  const engine = src.slice(src.indexOf('function createParticleCanvas'), src.indexOf('export function mount'));
  const outside = src.replace(engine, '');
  assert.doesNotMatch(outside, /Math\.random/, 'no randomness outside the confetti');
  assert.doesNotMatch(engine, /textContent|innerHTML/, 'the confetti writes no words or numbers');
  const start = src.indexOf('style.textContent = `') + 'style.textContent = `'.length;
  const css = src.slice(start, src.indexOf('document.head.appendChild(style)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/^([^\s@}][^{]*)\{/gm)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.wfx-|^\d+%|^from|^to/, `selector ${sel.trim()}`);
  }
});

test('the overlay plays for 3x and up, shows the payout as money back, and never stacks', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const vc = new VirtualConsole(); // jsdom has no canvas; the overlay runs without one
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  for (const k of ['window', 'document', 'HTMLElement', 'navigator']) {
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  }
  globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  const W = await import('../js/ui/wins.js');
  const $ = (sel) => w.document.querySelector(sel);
  const card = () => $('.wfx-card');

  // Losses, even money and small wins stay on the game's own banner.
  assert.equal(W.settle({ stake: 10, payout: 0 }), null);
  assert.equal(W.settle({ stake: 10, payout: 10 }), null, 'a push is never a celebration');
  assert.equal(W.settle({ stake: 10, payout: 25 }), null, '2.5x stays on the table');
  assert.equal($('.wfx-overlay'), null, 'nothing built until something big lands');
  assert.equal(W._state().run, 1, 'the 2.5x counts toward the streak');

  // 3x: "Nice hit", the payout as money back, the gain underneath.
  const m = W.settle({ stake: 10, payout: 30, what: 'Plinko' });
  assert.equal(m.mult, 3);
  await sleep(40);
  assert.ok(card()?.classList.contains('wfx-card-medium'));
  assert.match(card().textContent, /Nice hit/);
  assert.match(card().textContent, /Plinko · 3x · \+20 T on 10 T/);
  await sleep(900);
  assert.equal(card().querySelector('[data-el="amt"]').textContent, '30 T back', 'counts up to the exact payout');

  // A smaller win while it plays leaves it alone; a bigger one replaces it.
  assert.equal(W.settle({ stake: 10, payout: 30 }), null, 'an equal win waits its turn');
  assert.ok(W.settle({ stake: 10, payout: 160 }), 'a bigger win takes over');
  await sleep(40);
  assert.ok(card().classList.contains('wfx-card-big'));
  assert.match(card().textContent, /Big win/);
  assert.match(card().textContent, /16x · \+150 T on 10 T/);
  assert.equal(w.document.querySelectorAll('.wfx-card').length, 1, 'one card at a time');

  // The streak: wins above the stake in a row, shown on Play only, reset by a loss or push.
  assert.equal(W._state().run, 4);
  assert.ok(!$('.wfx-streak').classList.contains('wfx-streak-show'), 'hidden off Play');
  W.onPlay(true);
  assert.ok($('.wfx-streak').classList.contains('wfx-streak-show'));
  assert.equal($('.wfx-streak-count').textContent, '4');
  W.settle({ stake: 10, payout: 10 });
  assert.equal(W._state().run, 0, 'a push resets the streak');
  assert.ok(!$('.wfx-streak').classList.contains('wfx-streak-show'));

  // The Vault jackpot gets its own moment, and the spin's own win doesn't cover it.
  await sleep(2200);
  assert.ok(W.jackpot({ amount: 512.4, stake: 25, payout: 0 }));
  assert.equal(W.settle({ stake: 25, payout: 512.4 }), null, 'no second moment over the jackpot');
  await sleep(40);
  assert.ok(card().classList.contains('wfx-card-jackpot'));
  assert.match(card().textContent, /Jackpot/);
  assert.match(card().textContent, /Vault Rush shared jackpot · \+487\.4 T on this spin/);
  await sleep(1900);
  assert.equal(card().querySelector('[data-el="amt"]').textContent, '+512.4 T');
  W._reset();
  assert.equal($('.wfx-overlay'), null, 'destroy takes it off the page');
});
