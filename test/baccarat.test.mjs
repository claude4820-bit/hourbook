import test from 'node:test';
import assert from 'node:assert/strict';
import * as BC from '../js/core/baccarat.js';
import { seeded } from '../js/core/rng.js';

// Cards by rank: ace of spades is 0, so rank r of spades is r - 1 (10 = 9, K = 12).
const c = (r) => r - 1;
const hand = (p, b) => BC.outcome(null, p.map(c), b.map(c));

test('card values and totals', () => {
  assert.equal(BC.value(c(1)), 1); assert.equal(BC.value(c(9)), 9);
  assert.equal(BC.value(c(10)), 0); assert.equal(BC.value(c(13)), 0);
  assert.equal(BC.total([c(7), c(8)]), 5);
});

test('third-card rules', () => {
  assert.equal(BC.playerDraws(5, 3), true);
  assert.equal(BC.playerDraws(6, 3), false);
  assert.equal(BC.playerDraws(2, 8), false, 'a natural ends the hand');
  assert.equal(BC.bankerDraws(5, null, 7), true, 'Player stood, Banker draws on 0-5');
  assert.equal(BC.bankerDraws(6, null, 7), false);
  assert.equal(BC.bankerDraws(3, 8, 2), false);
  assert.equal(BC.bankerDraws(3, 9, 2), true);
  assert.equal(BC.bankerDraws(4, 1, 2), false);
  assert.equal(BC.bankerDraws(4, 2, 2), true);
  assert.equal(BC.bankerDraws(5, 4, 2), true);
  assert.equal(BC.bankerDraws(5, 3, 2), false);
  assert.equal(BC.bankerDraws(6, 6, 2), true);
  assert.equal(BC.bankerDraws(6, 5, 2), false);
  assert.equal(BC.bankerDraws(7, 6, 2), false);
  assert.equal(BC.bankerDraws(2, 0, 2), true);
});

test('EZ payouts: Banker three-card 7 pushes and pays Dragon 7', () => {
  const o = hand([10, 5, 1], [3, 2, 2]); // Player 6, Banker 7 on three cards
  assert.equal(o.winner, 'banker'); assert.ok(o.dragon);
  assert.equal(BC.back('banker', 10, o), 10, 'push');
  assert.equal(BC.back('dragon', 1, o), 41);
  assert.equal(BC.back('player', 10, o), 0);
});

test('Panda 8, ties and pairs', () => {
  const pd = hand([2, 3, 3], [10, 6, 1]); // Player 8 on three cards, Banker 7
  assert.ok(pd.panda); assert.equal(BC.back('panda', 2, pd), 52);
  assert.equal(BC.back('player', 10, pd), 20);
  const tie = hand([4, 2], [3, 3]);
  assert.equal(tie.winner, 'tie');
  assert.equal(BC.back('tie', 5, tie), 45);
  assert.equal(BC.back('player', 5, tie), 5); assert.equal(BC.back('banker', 5, tie), 5);
  const pr = hand([12, 12], [13, 10]); // Q-Q is a pair, K-10 is not
  assert.ok(pr.ppair); assert.ok(!pr.bpair);
  assert.equal(BC.back('ppair', 1, pr), 12); assert.equal(BC.back('bpair', 1, pr), 0);
  const normal = hand([9, 10], [6, 10]);
  assert.equal(BC.back('banker', 10, hand([6, 10], [9, 10])), 20, 'Banker wins even money');
  assert.equal(normal.winner, 'player');
});

// Exact odds for one hand off the top of a full 8-deck shoe, over every card order.
function exact() {
  const n = [128, 32, 32, 32, 32, 32, 32, 32, 32, 32]; // cards of each value 0..9
  const ev = { player: 0, banker: 0, tie: 0, panda: 0, dragon: 0 };
  let N = 416;
  const pick = (v) => { const p = n[v] / N; n[v]--; N--; return p; };
  const put = (v) => { n[v]++; N++; };
  for (let a = 0; a < 10; a++) { const pa = pick(a);
    for (let b = 0; b < 10; b++) { const pb = pick(b);
      for (let x = 0; x < 10; x++) { const px = pick(x);
        for (let y = 0; y < 10; y++) { const py = pick(y);
          const w = pa * pb * px * py;
          const P2 = (a + x) % 10, B2 = (b + y) % 10;
          const finishBanker = (P, pl, p3, w2) => {
            if (BC.bankerDraws(B2, p3, P2)) {
              for (let z = 0; z < 10; z++) { const pz = pick(z); score(P, pl, (B2 + z) % 10, 3, w2 * pz); put(z); }
            } else score(P, pl, B2, 2, w2);
          };
          if (BC.playerDraws(P2, B2)) {
            for (let t = 0; t < 10; t++) { const pt = pick(t); finishBanker((P2 + t) % 10, 3, t, w * pt); put(t); }
          } else finishBanker(P2, 2, null, w);
          put(y); } put(x); } put(b); } put(a); }
  function score(P, pl, B, bl, w) {
    const win = P > B ? 'player' : B > P ? 'banker' : 'tie';
    const dragon = win === 'banker' && B === 7 && bl === 3;
    ev.player += w * (win === 'player' ? 1 : win === 'tie' ? 0 : -1);
    ev.banker += w * (win === 'banker' ? (dragon ? 0 : 1) : win === 'tie' ? 0 : -1);
    ev.tie += w * (win === 'tie' ? 8 : -1);
    ev.panda += w * (win === 'player' && P === 8 && pl === 3 ? 25 : -1);
    ev.dragon += w * (dragon ? 40 : -1);
  }
  return ev;
}

test('house edges match published EZ Baccarat figures for 8 decks', () => {
  const ev = exact();
  const near = (got, want, tol = 0.0002) => assert.ok(Math.abs(got - want) < tol, `${got} vs ${want}`);
  near(ev.banker, -0.010183);
  near(ev.player, -0.012351);
  near(ev.tie, -0.143596);
  near(ev.dragon, -0.076100);
  near(ev.panda, -0.101878);
  // Pairs: 31 of the other 415 cards match the first card's rank.
  near(12 * 31 / 415 - 1, -0.103614, 1e-6);
});

test('dealt hands follow the rules and reshuffle at the cut card', () => {
  const u = seeded(11);
  let shoe = null, n = 0, wins = { player: 0, banker: 0, tie: 0 };
  for (let i = 0; i < 4000; i++) {
    const o = BC.deal(shoe, u); shoe = o.shoe; n++;
    wins[o.winner]++;
    const p2 = BC.total(o.player.slice(0, 2)), b2 = BC.total(o.banker.slice(0, 2));
    assert.equal(o.player.length === 3, BC.playerDraws(p2, b2));
    const p3 = o.player.length === 3 ? BC.value(o.player[2]) : null;
    assert.equal(o.banker.length === 3, BC.bankerDraws(b2, p3, p2));
    assert.ok(shoe.pos <= shoe.cards.length);
  }
  assert.equal(shoe.cards.length, 416);
  // Expected shares: Banker 45.9%, Player 44.6%, Tie 9.5%.
  assert.ok(Math.abs(wins.banker / n - 0.4586) < 0.03 && Math.abs(wins.player / n - 0.4462) < 0.03 && Math.abs(wins.tie / n - 0.0952) < 0.015, JSON.stringify(wins));
});
