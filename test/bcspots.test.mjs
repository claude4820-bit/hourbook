// The baccarat table's spot names and cards against the engine's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromTable, toTable, tableBets, face } from '../js/ui/bcspots.js';
import * as BC from '../js/core/baccarat.js';
import { label, red } from '../js/core/cards.js';

test('the seven table spots map to the engine and back; anything else is turned away', () => {
  const pairs = { player: 'player', banker: 'banker', tie: 'tie', panda8: 'panda', dragon7: 'dragon', playerPair: 'ppair', bankerPair: 'bpair' };
  for (const [t, e] of Object.entries(pairs)) {
    assert.equal(fromTable(t), e);
    assert.equal(toTable(e), t);
    assert.ok(Object.hasOwn(BC.SPOTS, e));
  }
  assert.deepEqual(Object.keys(BC.SPOTS).sort(), Object.values(pairs).sort(), 'every engine spot has a table spot');
  for (const junk of ['panda', 'dragon', 'ppair', 'Player', 'tiger', 'big', '__proto__', 'constructor', 'toString', '', null, undefined, 7, {}, ['player']]) {
    assert.equal(fromTable(junk), null, `table spot ${String(junk)}`);
  }
  assert.equal(toTable('panda8'), null);
  assert.deepEqual(tableBets({ banker: 10, dragon: 5, tie: 0, junk: 5 }), [{ spot: 'banker', amount: 10 }, { spot: 'dragon7', amount: 5 }]);
});

test('every engine payout label is what the engine pays', () => {
  const ratio = (s) => { const [a, b] = BC.SPOTS[s].pays.split(':').map(Number); return a / b; };
  const card = (r) => r - 1; // spades, rank r (1 = ace)
  // Player wins with a three-card 8 (Panda 8) and both pairs.
  const panda = BC.outcome(null, [card(4), card(4), card(10)], [card(3), card(3), card(10)]);
  const dragon = BC.outcome(null, [card(5), card(10), card(10)], [card(3), card(1), card(3)]);
  const tie = BC.outcome(null, [card(9), card(10)], [card(9), card(13)]);
  const plain = BC.outcome(null, [card(2), card(10)], [card(9), card(10)]);
  assert.ok(panda.panda && panda.ppair && panda.bpair && dragon.dragon && tie.winner === 'tie' && plain.winner === 'banker');
  assert.equal(BC.back('player', 1, panda), 1 + ratio('player'));
  assert.equal(BC.back('panda', 1, panda), 1 + ratio('panda'));
  assert.equal(BC.back('ppair', 1, panda), 1 + ratio('ppair'));
  assert.equal(BC.back('bpair', 1, panda), 1 + ratio('bpair'));
  assert.equal(BC.back('dragon', 1, dragon), 1 + ratio('dragon'));
  assert.equal(BC.back('banker', 1, dragon), 1, 'a Banker win on a three-card 7 pushes');
  assert.equal(BC.back('banker', 1, plain), 1 + ratio('banker'));
  assert.equal(BC.back('tie', 1, tie), 1 + ratio('tie'));
  assert.equal(BC.back('player', 1, tie), 1, 'Player pushes on a tie');
});

test('every card reaches the table as its real rank and suit', () => {
  for (let c = 0; c < 52; c++) {
    const f = face(c);
    assert.equal(`${f.rank}${{ S: '♠', H: '♥', D: '♦', C: '♣' }[f.suit]}`, label(c));
    assert.equal(f.suit === 'H' || f.suit === 'D', red(c));
  }
});
