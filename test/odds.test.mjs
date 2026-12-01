import test from 'node:test';
import assert from 'node:assert/strict';
import { americanToDecimal, decimalToAmerican, noVig, ourDecimal, parlayDecimal, LINE_DEC, HOUSE, fmtAmerican } from '../js/core/odds.js';
import { marketsFor, toLeg } from '../js/core/markets.js';
import { settleBet, gradeLeg, checkSlip } from '../js/core/settle.js';

const now = Date.UTC(2026, 11, 1, 18);
const game = (over = {}) => ({
  id: 'nfl-1', sport: 'nfl', start: now + 3600e3, status: 'pre',
  home: { abbr: 'NYG' }, away: { abbr: 'DAL' },
  odds: { ml: { home: -258, away: 212 }, spread: { line: -6.5 }, total: { line: 44.5 } }, ...over,
});

test('american/decimal round trips', () => {
  assert.equal(americanToDecimal(-140).toFixed(4), '1.7143');
  assert.equal(decimalToAmerican(LINE_DEC), -140);
  assert.equal(decimalToAmerican(2.5), 150);
  assert.ok(Number.isNaN(americanToDecimal(50)));
});

test('moneylines match the plan examples', () => {
  const ex = [[-258, 212, '-420', '+178'], [-192, 161, '-280', '+133'], [-362, 290, '-727', '+248']];
  for (const [h, a, eh, ea] of ex) {
    const p = noVig([h, a]);
    assert.equal(fmtAmerican(ourDecimal(p[0])), eh);
    assert.equal(fmtAmerican(ourDecimal(p[1])), ea);
  }
  assert.equal(ourDecimal(0.9), null); // off the board
});

test('every outcome returns the same share', () => {
  for (const o of marketsFor(game(), now)) assert.ok(Math.abs(o.dec / o.fair - HOUSE) < 1e-12, o.label);
  assert.equal(marketsFor(game({ start: now - 1 }), now).length, 0);
  const p3 = parlayDecimal([2, 2, 2]);
  assert.ok(Math.abs(p3 - 8 * HOUSE) < 1e-12);
  assert.ok(parlayDecimal([2, 2, 2], true) < 8); // boost never beats fair
});

test('UFC and boxing markets', () => {
  const ufc = { id: 'ufc-1', sport: 'ufc', start: now + 1e6, status: 'pre', a: { name: 'Kotko' }, b: { name: 'Ray' }, fight: { rounds: 3, odds: { a: -150, b: 130 } } };
  const m = marketsFor(ufc, now);
  assert.equal(m.filter((x) => x.market === 'fight_ml').length, 2);
  assert.equal(m.filter((x) => x.market === 'method').length, 6);
  assert.equal(m.filter((x) => x.market === 'round').length, 4);
  for (const o of m) assert.ok(Math.abs(o.dec / o.fair - HOUSE) < 1e-12);
  const box = { id: 'box-1', sport: 'boxing', start: now + 1e6, status: 'pre', a: { name: 'A' }, b: { name: 'B' }, fight: { odds: { a: -400, b: 300 } } };
  assert.deepEqual(marketsFor(box, now).map((x) => x.market).sort(), ['distance', 'distance', 'fight_ml', 'fight_ml']);
});

const legOf = (g, market, side) => toLeg(marketsFor(g, now).find((o) => o.market === market && o.side === side));

test('grading team bets: win, loss, push on the line', () => {
  const g = game();
  const fin = (h, a) => ({ ...g, status: 'final', score: { home: h, away: a } });
  const sp = legOf(g, 'spread', 'home'); // NYG -6.5
  assert.equal(gradeLeg(sp, fin(27, 20), now, now), 'win');
  assert.equal(gradeLeg(sp, fin(26, 20), now, now), 'loss');
  const g2 = game({ odds: { spread: { line: -7 }, total: { line: 44 }, ml: { home: -150, away: 130 } } });
  const sp7 = legOf(g2, 'spread', 'away'); // DAL +7
  assert.equal(gradeLeg(sp7, { ...g2, status: 'final', score: { home: 27, away: 20 } }, now, now), 'push');
  const ov = legOf(g2, 'total', 'over');
  assert.equal(gradeLeg(ov, { ...g2, status: 'final', score: { home: 24, away: 20 } }, now, now), 'push');
  assert.equal(gradeLeg(ov, { ...g2, status: 'final', score: { home: 24, away: 21 } }, now, now), 'win');
  const ml = legOf(g, 'ml', 'away');
  assert.equal(gradeLeg(ml, fin(20, 20), now, now), 'push'); // tie refunds
  assert.equal(gradeLeg(ml, { ...g, status: 'in' }, now, now), 'pending');
  assert.equal(gradeLeg(ml, { ...g, status: 'canceled' }, now, now), 'void');
  assert.equal(gradeLeg(ml, { ...g, status: 'postponed' }, now, now + 47 * 3600e3), 'pending');
  assert.equal(gradeLeg(ml, { ...g, status: 'postponed' }, now, now + 50 * 3600e3), 'void');
  // placed after the real start
  assert.equal(gradeLeg(ml, fin(10, 20), g.start + 1, now), 'void');
});

test('parlays: a push drops a leg, one loss loses, near miss flagged', () => {
  const g1 = game({ id: 'a', odds: { spread: { line: -3 }, total: { line: 40 }, ml: { home: -150, away: 130 } } });
  const g2 = game({ id: 'b' });
  const g3 = game({ id: 'c' });
  const legs = [legOf(g1, 'spread', 'home'), legOf(g2, 'total', 'over'), legOf(g3, 'ml', 'home')];
  assert.equal(checkSlip(legs, now), null);
  const fairs = legs.map((l) => l.fair);
  const bet = { stake: 100, placedAt: now, legs, dec: parlayDecimal(fairs), boosted: false };
  const games = {
    a: { ...g1, status: 'final', score: { home: 23, away: 20 } }, // push on -3
    b: { ...g2, status: 'final', score: { home: 30, away: 20 } }, // over 44.5 wins
    c: { ...g3, status: 'final', score: { home: 21, away: 17 } }, // NYG win
  };
  const r = settleBet(bet, games, now);
  assert.equal(r.status, 'won');
  assert.equal(r.payout, Math.round(100 * parlayDecimal([legs[1].fair, legs[2].fair]) * 100) / 100);
  games.c = { ...g3, status: 'final', score: { home: 10, away: 17 } };
  games.a = { ...g1, status: 'final', score: { home: 30, away: 20 } };
  const lost = settleBet(bet, games, now);
  assert.equal(lost.status, 'lost');
  assert.ok(lost.nearMiss);
  games.b = { ...g2, status: 'in' };
  assert.equal(settleBet(bet, games, now).status, 'lost'); // a loss settles at once
  const single = { stake: 50, placedAt: now, legs: [legs[0]], dec: legs[0].dec };
  assert.equal(settleBet(single, { a: { ...g1, status: 'final', score: { home: 23, away: 20 } } }, now).payout, 50);
  assert.equal(checkSlip([legs[0], legs[0]], now), 'One pick per game in a parlay.');
});

test('fight grading', () => {
  const f = { id: 'u', sport: 'ufc', start: now + 1e6, status: 'pre', a: { name: 'A' }, b: { name: 'B' }, fight: { rounds: 3, odds: { a: -150, b: 130 } } };
  const m = marketsFor(f, now).map(toLeg);
  const pick = (market, side, method) => m.find((x) => x.market === market && x.side === side && (method == null || x.method === method));
  const done = (result) => ({ ...f, status: 'final', fight: { ...f.fight, result } });
  const koR2 = done({ winner: 'a', method: 'ko', round: 2 });
  assert.equal(gradeLeg(pick('fight_ml', 'a'), koR2, now, now), 'win');
  assert.equal(gradeLeg(pick('method', 'a', 'ko'), koR2, now, now), 'win');
  assert.equal(gradeLeg(pick('method', 'a', 'sub'), koR2, now, now), 'loss');
  assert.equal(gradeLeg(pick('round', '2'), koR2, now, now), 'win');
  assert.equal(gradeLeg(pick('round', 'dist'), koR2, now, now), 'loss');
  const dec = done({ winner: 'b', method: 'dec', round: 3 });
  assert.equal(gradeLeg(pick('round', '3'), dec, now, now), 'loss');
  assert.equal(gradeLeg(pick('round', 'dist'), dec, now, now), 'win');
  assert.equal(gradeLeg(pick('fight_ml', 'a'), done({ winner: null, method: 'draw', round: 3 }), now, now), 'push');
  assert.equal(gradeLeg(pick('fight_ml', 'a'), done({ winner: null, method: 'nc', round: 1 }), now, now), 'void');
  assert.equal(gradeLeg(pick('method', 'b', 'ko'), done({ winner: 'b', method: 'dq', round: 1 }), now, now), 'win');
});
