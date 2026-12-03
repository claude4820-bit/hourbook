// A blackjack payout is held off the balance until the dealer's cards show it. The balance must
// not dip while the payment is on its way, and must not show the result early once it lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, liveWallet, holdPay } from '../js/ui/state.js';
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
