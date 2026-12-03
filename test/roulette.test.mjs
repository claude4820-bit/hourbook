import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBet, settle, spin, insideKind, WHEEL, DOUBLE_ZERO, color, POCKETS } from '../js/core/roulette.js';
import { seeded } from '../js/core/rng.js';

test('one American wheel: 38 pockets, 0 and 00 once each', () => {
  assert.equal(WHEEL.length, 38);
  assert.equal(new Set(WHEEL).size, 38);
  assert.equal(color(0), 'green'); assert.equal(color(DOUBLE_ZERO), 'green');
  assert.equal(color(1), 'red'); assert.equal(color(2), 'black');
});

test('inside bets are checked against the layout', () => {
  assert.equal(insideKind([17]), 'straight');
  assert.equal(insideKind([17, 20]), 'split');
  assert.equal(insideKind([17, 18]), 'split');
  assert.equal(insideKind([18, 19]), null);         // different rows
  assert.equal(insideKind([0, DOUBLE_ZERO]), 'split');
  assert.equal(insideKind([13, 14, 15]), 'street');
  assert.equal(insideKind([14, 15, 16]), null);
  assert.equal(insideKind([17, 18, 20, 21]), 'corner');
  assert.equal(insideKind([18, 19, 21, 22]), null);
  assert.equal(insideKind([31, 32, 33, 34, 35, 36]), 'line');
  assert.equal(insideKind([5, 7]), null);
});

test('payouts: straight 35:1, split 17:1, street 11:1, corner 8:1, line 5:1, dozens and columns 2:1, even money 1:1', () => {
  const bets = [makeBet([17], 1), makeBet([17, 20], 1), makeBet([16, 17, 18], 1), makeBet([17, 18, 20, 21], 1), makeBet([13, 14, 15, 16, 17, 18], 1), makeBet('dozen2', 1), makeBet('col2', 1), makeBet('black', 1), makeBet('odd', 1), makeBet('low', 1)];
  const r = settle(bets, 17);
  assert.deepEqual(r.lines.map((l) => l.back), [36, 18, 12, 9, 6, 3, 3, 2, 2, 2]);
  assert.equal(r.staked, 10);
});

test('0 and 00 lose every outside bet', () => {
  for (const p of [0, DOUBLE_ZERO]) {
    const r = settle(['red', 'black', 'odd', 'even', 'low', 'high', 'dozen1', 'col3'].map((s) => makeBet(s, 5)), p);
    assert.equal(r.payout, 0);
  }
  assert.equal(settle([makeBet([DOUBLE_ZERO], 2)], DOUBLE_ZERO).payout, 72);
});

test('every bet returns 36/38 over the wheel', () => {
  for (const spec of [[7], [7, 8], [7, 8, 9], [7, 8, 10, 11], [7, 8, 9, 10, 11, 12], 'red', 'dozen3', 'col1', [0, DOUBLE_ZERO], [0, 1, 2]]) {
    let back = 0;
    for (let p = 0; p < POCKETS; p++) back += settle([makeBet(spec, 1)], p).payout;
    assert.ok(Math.abs(back / POCKETS - 36 / 38) < 1e-12, String(spec));
  }
});

test('spins land on every pocket evenly', () => {
  const u = seeded(5), seen = new Array(38).fill(0);
  for (let i = 0; i < 76000; i++) seen[spin(u)]++;
  assert.ok(seen.every((n) => n > 1750 && n < 2250), seen.join(','));
});
