// Gemini's roulette table against our engine: every spot on the felt must be a bet js/core/roulette.js
// takes, at the price our paytable says, and anything else is turned away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBet, settle, insideKind, WHEEL, RED, POCKETS, name } from '../js/core/roulette.js';
import { fromFelt, toFelt, onFelt } from '../js/ui/rlfelt.js';

let JSDOM;
try { ({ JSDOM } = await import('jsdom')); } catch { /* not installed */ }

async function table() {
  const dom = new JSDOM('<!doctype html><html><body><div id="t"></div></body></html>', { pretendToBeVisual: true });
  const w = dom.window;
  for (const k of ['window', 'document']) Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w.document, configurable: true, writable: true });
  w.HTMLCanvasElement.prototype.getContext = () => null; // jsdom has no canvas
  globalThis.requestAnimationFrame = (f) => { const id = setTimeout(() => f(performance.now()), 16); id.unref?.(); return id; };
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  const mod = await import('../js/ui/rltable.js');
  const taps = [];
  const ui = mod.mount(w.document.getElementById('t'), { onBet: (t, n, a) => { taps.push([t, n, a]); return false; } }, { chips: [1, 5, 10, 25, 50] });
  return { w, mod, ui, taps };
}

test('the table uses our wheel: same pocket order and the same reds', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { mod } = await table();
  assert.deepEqual([...mod.AMERICAN_WHEEL_ORDER], WHEEL.map(name));
  assert.deepEqual([...mod.RED_NUMBERS].map(Number).sort((a, b) => a - b), [...RED].sort((a, b) => a - b));
});

test('every spot on the felt is a bet our engine takes, at our price', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, ui, taps } = await table();
  const spots = [...w.document.querySelectorAll('[data-spot-key]')];
  for (const el of spots) el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(taps.length, spots.length);
  const kinds = {};
  for (const [type, numbers, amount] of taps) {
    assert.equal(amount, 5, 'the 5 chip starts selected');
    const spec = fromFelt(type, numbers);
    assert.notEqual(spec, null, `${type} ${numbers}`);
    const bet = makeBet(spec, 1);
    if (Array.isArray(spec)) assert.equal(insideKind(spec), type);
    // Gemini's rule (36 / numbers covered) and our paytable agree on every pocket.
    for (let p = 0; p < POCKETS; p++) {
      const back = settle([bet], p).payout;
      assert.equal(back, bet.nums.includes(p) ? 36 / numbers.length : 0, `${type} ${numbers} on ${name(p)}`);
    }
    // Our bet draws back onto the same spot.
    const f = toFelt(spec);
    assert.equal(f.betType, type);
    assert.deepEqual([...f.numbers].sort(), [...numbers].sort());
    kinds[type] = (kinds[type] || 0) + 1;
  }
  assert.deepEqual(kinds, { straight: 38, split: 57, street: 12, corner: 22, line: 11, low: 1, high: 1, even: 1, odd: 1, red: 1, black: 1, dozen: 3, column: 3 });
  // And the table shows our bets on their spots.
  ui.setBets([{ ...toFelt([17]), amount: 5 }, { ...toFelt('red'), amount: 10 }, { ...toFelt([17, 18, 20, 21]), amount: 1 }]);
  assert.equal(w.document.querySelectorAll('.hbr-chip-badge').length, 3);
});

test('anything else is turned away', () => {
  for (const [type, numbers] of [
    ['straight', ['37']], ['straight', ['-1']], ['straight', ['17.0']], ['straight', [17]], ['straight', ['00', '00']],
    ['split', ['18', '19']], ['split', ['0', '00']], ['split', ['1', '1']], ['street', ['14', '15', '16']],
    ['corner', ['18', '19', '21', '22']], ['line', ['2', '3', '4', '5', '6', '7']],
    ['red', ['1', '3']], ['dozen', ['1', '2', '3']], ['column', ['1', '2', '3']], ['basket', ['0', '00', '1', '2', '3']],
    ['straight', []], ['corner', 'abcd'], ['split', undefined],
  ]) assert.equal(fromFelt(type, numbers), null, `${type} ${numbers}`);
  assert.equal(fromFelt('split', ['20', '17']).join(), '17,20', 'order on the felt does not matter');
  assert.equal(onFelt([0, 37]), false, '0-00 split has no spot here');
  assert.equal(onFelt([31, 32, 33, 34, 35, 36]), true);
});
