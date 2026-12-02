import test from 'node:test';
import assert from 'node:assert/strict';
import { rtp, slotOdds, drop, MULTS } from '../js/core/plinko.js';
import { boxScore, houseTake } from '../js/core/recap.js';

test('plinko returns 85.6% and is symmetric', () => {
  assert.equal(rtp().toFixed(4), '0.8556');
  assert.equal(slotOdds().reduce((a, b) => a + b, 0).toFixed(12), '1.000000000000');
  assert.deepEqual(MULTS, [...MULTS].reverse());
});

test('drop is driven only by the random bits', () => {
  assert.equal(drop(10, () => 0).slot, 0);
  assert.equal(drop(10, () => 0).payout, 160);
  assert.equal(drop(10, () => 0xfff).slot, 12);
  assert.equal(drop(10, () => 0b111111).mult, 0.3);
  assert.equal(drop(10, () => 0b111111).kind, 'low');
  assert.equal(drop(10, () => 0b1111111).kind, 'ldw');
  // large sample stays near the true return
  let s = 0, n = 200000, x = 12345;
  const lcg = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0);
  for (let i = 0; i < n; i++) s += drop(1, lcg).payout;
  assert.ok(Math.abs(s / n - 0.8556) < 0.01, String(s / n));
});

test('box score and house meter', () => {
  const r = boxScore({
    bets: [{ stake: 100, payout: 171.43, status: 'won', legs: [{}] }, { stake: 50, payout: 0, status: 'lost', legs: [{}, {}, {}] }, { stake: 20, status: 'open', legs: [{}] }],
    plinko: { drops: 10, staked: 100, returned: 70 },
    wallet: { start: 1000, end: 3000 }, steady: { start: 1200, end: 4500 }, earned: 3240,
  });
  assert.equal(r.record, '1-1');
  assert.equal(r.net, Math.round(171.43 + 70 - 250));
  assert.equal(r.steadyGap, 1300);
  assert.equal(r.earnedHours, '405h'); // 3,240 T at 8 T an hour
  assert.equal(houseTake({ betStaked: 150, betReturned: 171.43, plinkoStaked: 100, plinkoReturned: 70 }), 9);
});
