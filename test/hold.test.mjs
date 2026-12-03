// A blackjack payout is held off the balance until the dealer's cards show it. The balance must
// not dip while the payment is on its way, and must not show the result early once it lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, liveWallet, holdPay, playStarted, playsHeld } from '../js/ui/state.js';
import { newWallet, applyDelta } from '../js/core/wallet.js';

const tz = 'America/New_York';
const shown = () => Math.round(liveWallet().b * 10) / 10;

test('a won hand: the balance holds still before and after the payment lands', () => {
  const now = Date.now();
  S.me = { tz, wallet: applyDelta(newWallet(now), 400, now, tz) };
  S.hidden = 0;
  const before = shown();
  holdPay(20); // the hand is over; its 20 T is on its way
  assert.equal(shown(), before, 'no dip while the payment is on its way');
  S.me = { ...S.me, wallet: applyDelta(S.me.wallet, 20, Date.now(), tz) }; // the payment lands
  assert.equal(shown(), before, 'no early win once it lands');
  holdPay(0); // the dealer's cards are up
  assert.equal(shown(), Math.round((before + 20) * 10) / 10, 'the win shows once the cards do');
  assert.equal(S.held, null);
});

test('a natural: the stake leaves at once, the payout waits for the cards', () => {
  const now = Date.now();
  S.me = { tz, wallet: applyDelta(newWallet(now), 400, now, tz) };
  S.hidden = 0;
  const before = shown();
  holdPay(25, 25 - 10); // a 10 T natural pays 25 T; the save moves the wallet by 15 T
  assert.equal(shown(), Math.round((before - 10) * 10) / 10, 'the stake is gone before the save lands');
  S.me = { ...S.me, wallet: applyDelta(S.me.wallet, 15, Date.now(), tz) };
  assert.equal(shown(), Math.round((before - 10) * 10) / 10, 'still only the stake gone after it lands');
  holdPay(0);
  assert.equal(shown(), Math.round((before + 15) * 10) / 10);
});

// Roulette, baccarat, slots and Plinko save first and show the result when it lands. On the signed-in
// site the save's answer and the wallet's new copy can reach the phone in either order.
const at = (x) => Math.round(x * 10) / 10;
function fresh() {
  const now = Date.now();
  S.me = { tz, wallet: applyDelta(newWallet(now), 400, now, tz), stats: {} };
  S.hidden = 0; S.held = null;
}
function walletGets(delta, key) {
  const stats = { ...S.me.stats, [key]: (S.me.stats[key] || 0) + 1 };
  S.me = { ...S.me, wallet: applyDelta(S.me.wallet, delta, Date.now(), tz), stats };
}

for (const [what, stake, payout] of [['a win', 10, 35], ['a loss', 10, 0]]) {
  test(`${what}: the answer first, then the wallet`, () => {
    fresh();
    const before = shown();
    const play = playStarted('rouletteRounds', stake, payout);
    assert.equal(shown(), at(before - stake), 'the stake leaves at once');
    play.saved();
    assert.equal(shown(), at(before - stake), 'no dip and no stake back while the wallet is on its way');
    walletGets(payout - stake, 'rouletteRounds');
    assert.equal(shown(), at(before - stake), 'no early result once it lands');
    play.reveal();
    assert.equal(shown(), at(before - stake + payout), 'the result shows when the ball is down');
    assert.equal(playsHeld(), 0);
  });

  test(`${what}: the wallet first, then the answer`, () => {
    fresh();
    const before = shown();
    const play = playStarted('baccaratRounds', stake, payout);
    walletGets(payout - stake, 'baccaratRounds');
    assert.equal(shown(), at(before - stake), 'only the stake gone, though the wallet already has the result');
    play.saved();
    assert.equal(shown(), at(before - stake));
    play.reveal();
    assert.equal(shown(), at(before - stake + payout));
    assert.equal(playsHeld(), 0);
  });

  test(`${what}: the cards are up before the wallet arrives`, () => {
    fresh();
    const before = shown();
    const play = playStarted('fruitRounds', stake, payout);
    play.saved();
    play.reveal();
    assert.equal(shown(), at(before - stake + payout), 'the result shows though the wallet is still on its way');
    walletGets(payout - stake, 'fruitRounds');
    assert.equal(shown(), at(before - stake + payout), 'and stays put when it lands');
    assert.equal(playsHeld(), 0);
  });
}

test('a ball that lands before its save shows nothing until the save is in', () => {
  fresh();
  const before = shown();
  const play = playStarted('drops', 10, 20);
  play.reveal();
  assert.equal(shown(), at(before - 10), 'only the stake gone');
  play.saved();
  assert.equal(shown(), at(before + 10), 'then the result');
  walletGets(10, 'drops');
  assert.equal(shown(), at(before + 10));
  assert.equal(playsHeld(), 0);
});

test('three balls at once, the middle one fails to save', () => {
  fresh();
  const before = shown();
  const a = playStarted('drops', 10, 0), b = playStarted('drops', 10, 50), c = playStarted('drops', 10, 5);
  assert.equal(shown(), at(before - 30), 'three stakes gone');
  a.saved(); walletGets(-10, 'drops');
  b.failed();
  assert.equal(shown(), at(before - 20), 'the failed ball gives its stake back');
  c.saved();
  assert.equal(shown(), at(before - 20), 'nothing shows early');
  a.reveal();
  assert.equal(shown(), at(before - 20));
  walletGets(-5, 'drops');
  assert.equal(shown(), at(before - 20), 'the last ball reaches the wallet: still nothing early');
  c.reveal();
  assert.equal(shown(), at(before - 15), 'both results show');
  assert.equal(playsHeld(), 0);
});

test('a Vault Rush jackpot is held with the spin', () => {
  fresh();
  const before = shown();
  const play = playStarted('vaultRounds', 25, 0);
  walletGets(500 - 25, 'vaultRounds'); // the wallet copy arrives with the jackpot in it
  play.saved(500);
  assert.equal(shown(), at(before - 25), 'the jackpot waits for the reels');
  play.reveal();
  assert.equal(shown(), at(before + 475));
  assert.equal(playsHeld(), 0);
});
