import test from 'node:test';
import assert from 'node:assert/strict';
import { deal, act, moves, handValue, extraFor } from '../js/core/blackjack.js';
import { newShoe, rank } from '../js/core/cards.js';
import { seeded, randInt } from '../js/core/rng.js';

// Ranks to card numbers (spades): A=1 ... K=13. Deal order is player, dealer, player, dealer, then draws.
const shoe = (...ranks) => ({ cards: ranks.map((r) => r - 1), pos: 0, cut: 999 });

test('hand values count aces soft and hard', () => {
  assert.deepEqual(handValue([0, 5]), { total: 17, soft: true });      // A 6
  assert.deepEqual(handValue([0, 5, 9]), { total: 17, soft: false });  // A 6 10
  assert.deepEqual(handValue([0, 0, 8]), { total: 21, soft: true });   // A A 9
});

test('blackjack pays 3:2, and two blackjacks push', () => {
  const r = deal(10, shoe(1, 9, 13, 7));
  assert.equal(r.phase, 'done'); assert.equal(r.hands[0].result, 'blackjack'); assert.equal(r.payout, 25);
  const both = deal(10, shoe(1, 1, 13, 12));
  assert.equal(both.hands[0].result, 'push'); assert.equal(both.payout, 10);
});

test('the dealer peeks under an ace and ends the hand on blackjack', () => {
  const r = deal(10, shoe(10, 1, 9, 13));
  assert.equal(r.phase, 'done'); assert.equal(r.hands[0].result, 'lose'); assert.equal(r.payout, 0);
});

test('the dealer stands on soft 17', () => {
  let r = deal(10, shoe(10, 1, 8, 6));
  r = act(r, 'stand');
  assert.equal(r.dealer.length, 2);
  assert.equal(r.hands[0].result, 'win'); assert.equal(r.payout, 20);
});

test('double takes one card and doubles the bet', () => {
  let r = deal(10, shoe(5, 9, 6, 7, 10, 10));
  assert.equal(extraFor(r, 'double'), 10);
  r = act(r, 'double');
  assert.equal(r.hands[0].cards.length, 3); assert.equal(r.staked, 20);
  assert.equal(r.hands[0].result, 'win'); assert.equal(r.payout, 40);
});

test('split eights, double after the split', () => {
  let r = deal(10, shoe(8, 6, 8, 10, 3, 10, 10, 10));
  assert.ok(moves(r).split);
  r = act(r, 'split');
  assert.equal(r.hands.length, 2);
  r = act(r, 'double');          // 8 3 + 10 = 21
  r = act(r, 'stand');           // 8 10 = 18
  assert.equal(r.phase, 'done');  // dealer 16 draws 10 and busts
  assert.deepEqual(r.hands.map((x) => x.result), ['win', 'win']);
  assert.equal(r.staked, 30); assert.equal(r.payout, 60);
});

test('split aces get one card each, and 21 there is not blackjack', () => {
  let r = deal(10, shoe(1, 9, 1, 7, 13, 5, 2));
  r = act(r, 'split');
  assert.equal(r.phase, 'done');
  assert.deepEqual(r.hands.map((x) => x.result), ['win', 'lose']); // 21 vs 18 pays 1:1, soft 16 loses
  assert.equal(r.payout, 20);
});

test('a bust ends it without the dealer drawing', () => {
  let r = deal(10, shoe(10, 9, 6, 7, 10, 10));
  r = act(r, 'hit');
  assert.equal(r.hands[0].result, 'bust'); assert.equal(r.dealer.length, 2); assert.equal(r.payout, 0);
});

test('a six-deck shoe holds 312 cards, 24 of each rank', () => {
  const s = newShoe(6, 0.75, seeded(7));
  assert.equal(s.cards.length, 312);
  const counts = {};
  for (const c of s.cards) counts[rank(c)] = (counts[rank(c)] || 0) + 1;
  assert.ok(Object.values(counts).every((n) => n === 24));
  assert.equal(s.cut, 234);
});

test('random whole numbers have no bias at the edges', () => {
  const u = seeded(3);
  const seen = new Array(6).fill(0);
  for (let i = 0; i < 60000; i++) seen[randInt(6, u)]++;
  assert.ok(seen.every((n) => n > 9500 && n < 10500), seen.join(','));
});

test('a simple strategy loses a few percent over many hands', () => {
  const u = seeded(11);
  let shoeNow = null, staked = 0, back = 0;
  for (let i = 0; i < 20000; i++) {
    let r = deal(10, shoeNow, u);
    while (r.phase === 'player') r = act(r, handValue(r.hands[r.active].cards).total < 17 ? 'hit' : 'stand');
    shoeNow = r.shoe; staked += r.staked; back += r.payout;
  }
  const rtp = back / staked;
  assert.ok(rtp > 0.9 && rtp < 0.99, String(rtp));
});
