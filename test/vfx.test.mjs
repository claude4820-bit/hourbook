// The depth and light touches (vfx.js) are looks only: they never touch money, and reduced motion turns them off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/ui/vfx.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');

test('vfx only draws: it imports nothing that knows about money, games or saving', () => {
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['./dom.js', './fx.js']);
  for (const bad of ['fetch(', 'localStorage', 'db()', 'S.me', 'wallet', 'XMLHttpRequest']) assert.ok(!src.includes(bad), `vfx.js has no ${bad}`);
});

test('reduced motion turns every effect off in the stylesheet too', () => {
  assert.match(css, /prefers-reduced-motion: reduce\)\s*{\s*\.motes, \.pfly, \.edgeglow { display: none !important; }/);
});

let JSDOM;
try { ({ JSDOM } = await import('jsdom')); } catch { /* not installed */ }

test('press tilt, the flight into the balance and the game growing from the tap', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dom = new JSDOM('<!doctype html><html><body><header class="top"><button class="bal"><span id="hb-bal">10 T</span></button></header><div class="ltile"></div><div class="gview"></div></body></html>', { pretendToBeVisual: true });
  const w = dom.window;
  let reduce = false;
  w.matchMedia = () => ({ matches: reduce });
  for (const k of ['window', 'document', 'Node', 'HTMLElement', 'matchMedia']) {
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  }
  globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 1);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const box = (el, left, top, width, height) => { el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height }); };

  const { startVfx, payFlight, growFrom, ambient, lastTap, markWin, forgetWin } = await import('../js/ui/vfx.js');
  const wins = await import('../js/ui/wins.js');
  assert.equal(ambient(), null, 'no canvas to draw on, so no motes and no error');
  startVfx();
  const $ = (s) => w.document.querySelector(s);
  const tile = $('.ltile');
  box(tile, 0, 0, 200, 160);
  box($('.bal'), 300, 10, 80, 30);

  // No win yet: money coming in shows the plain way.
  assert.equal(payFlight(40, () => {}), false);

  // Press the top-right of a tile: it leans that way, then springs back on release.
  tile.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 20 }));
  assert.ok(tile.classList.contains('tilt'));
  assert.ok(parseFloat(tile.style.getPropertyValue('--ry')) > 0, 'leans right');
  assert.ok(parseFloat(tile.style.getPropertyValue('--rx')) > 0, 'leans back at the top');
  assert.deepEqual([lastTap().x, lastTap().y], [180, 20]);
  w.document.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
  assert.ok(!tile.classList.contains('tilt'));

  // Money back that isn't a win never flies, even right after a press: part of a stake back
  // (a 0.5x Plinko ball), a push, or anything that isn't a game's win.
  wins._reset();
  wins.settle({ stake: 10, payout: 5 });
  assert.equal(payFlight(5, () => {}), false, 'part of the stake back is no win');
  wins.settle({ stake: 10, payout: 10 });
  assert.equal(payFlight(10, () => {}), false, 'a push is no win');

  // A win: the money flies from the press to the balance and the app hears when it lands.
  const runs = [];
  w.HTMLElement.prototype.animate = function (frames, opts) {
    const run = { frames, opts, onfinish: null, oncancel: null };
    runs.push(run);
    setTimeout(() => run.onfinish?.(), 5);
    return run;
  };
  let landed = 0;
  wins.settle({ stake: 10, payout: 12 });
  assert.equal(payFlight(0, () => {}), false, 'nothing to fly for no gain');
  assert.equal(payFlight(150, () => { landed++; }, { seed: () => 0.5 }), true);
  assert.equal(payFlight(150, () => {}), false, 'one flight per win');
  const bits = w.document.querySelectorAll('.pfly');
  assert.ok(bits.length >= 5 && bits.length <= 16, `a handful of lights (${bits.length})`);
  assert.ok(w.document.querySelector('.pfly.gold'), 'a big win mixes in gold');
  const end = runs[0].frames.at(-1).transform;
  assert.equal(end, 'translate(340px, 25px) scale(.35)', 'ends on the middle of the balance');
  await sleep(40);
  assert.equal(landed, 1, 'lands once');
  assert.equal(w.document.querySelectorAll('.pfly').length, 0, 'lights are cleaned up');
  assert.ok(w.document.querySelector('.edgeglow.gold'), 'a big win glows round the edge');

  // A win from a while ago doesn't count.
  markWin(Date.now() - 20e3);
  assert.equal(payFlight(40, () => {}), false);
  // Nor one the app already showed.
  markWin(); forgetWin();
  assert.equal(payFlight(40, () => {}), false);
  // A win with no recent press (a bet that won in the background) flies from the middle.
  const later = Date.now() + 60e3;
  markWin(later);
  runs.length = 0;
  assert.equal(payFlight(40, () => {}, { now: later, seed: () => 0.5 }), true);
  assert.equal(runs[0].frames[0].transform, 'translate(195px, 440px) scale(.4)');
  await sleep(40);

  // A game opened from that press grows out of the spot.
  const view = $('.gview');
  box(view, 0, 100, 400, 600);
  tile.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 140 }));
  w.document.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
  growFrom(view);
  assert.ok(view.classList.contains('zoom'));
  await sleep(10);
  assert.equal(view.style.transformOrigin, '50px 40px');

  // Reduced motion: no lean, no flight, no grow.
  reduce = true;
  tile.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
  assert.ok(!tile.classList.contains('tilt'));
  markWin();
  assert.equal(payFlight(40, () => {}), false);
  const calm = w.document.createElement('div');
  growFrom(calm);
  assert.ok(!calm.classList.contains('zoom'));
});
