// Six-deck blackjack: blackjack pays 3:2, dealer stands on soft 17 and peeks for blackjack,
// double on any two cards (also after a split), split up to four hands, split aces get one card each.
import { rank, draw, newShoe, needsShuffle } from './cards.js';
import { cryptoU32 } from './rng.js';

export const DECKS = 6;
export const MAX_HANDS = 4;
export const STAKES = [5, 10, 25, 50, 100];

const val = (c) => Math.min(10, rank(c));

/** { total, soft } with aces counted 11 when that doesn't bust. */
export function handValue(cards) {
  let total = 0, aces = 0;
  for (const c of cards) { total += val(c); if (rank(c) === 1) aces++; }
  let soft = false;
  if (aces && total + 10 <= 21) { total += 10; soft = true; }
  return { total, soft };
}

export const isBlackjack = (hand) => hand.cards.length === 2 && !hand.split && handValue(hand.cards).total === 21;
const dealerBJ = (cards) => cards.length === 2 && handValue(cards).total === 21;

/** Start a round. Returns the round; round.phase is 'player' or 'done'. */
export function deal(bet, shoe, u32 = cryptoU32) {
  if (needsShuffle(shoe)) shoe = newShoe(DECKS, 0.75, u32);
  const p = [draw(shoe)], d = [draw(shoe)];
  p.push(draw(shoe)); d.push(draw(shoe));
  const r = { shoe, bet, hands: [{ cards: p, bet, doubled: false, split: false, aces: false, done: false }], dealer: d, active: 0, phase: 'player' };
  const up = val(d[0]);
  // The dealer checks for blackjack under an ace or a ten, so a dealer blackjack ends the hand at once.
  if ((up === 1 || up === 10) && dealerBJ(d)) return finish(r);
  if (isBlackjack(r.hands[0])) return finish(r);
  return r;
}

export function moves(r) {
  if (r.phase !== 'player') return { hit: false, stand: false, double: false, split: false };
  const hd = r.hands[r.active];
  const two = hd.cards.length === 2;
  const pair = two && val(hd.cards[0]) === val(hd.cards[1]);
  return {
    hit: !hd.aces, stand: true,
    double: two && !hd.aces,
    split: pair && r.hands.length < MAX_HANDS && !hd.aces,
  };
}

/** Extra stake the move needs. */
export function extraFor(r, move) {
  return move === 'double' || move === 'split' ? r.hands[r.active].bet : 0;
}

function next(r) {
  while (r.active < r.hands.length && r.hands[r.active].done) r.active++;
  if (r.active >= r.hands.length) return finish(r);
  const hd = r.hands[r.active];
  if (handValue(hd.cards).total >= 21) { hd.done = true; return next(r); }
  return r;
}

export function act(r, move) {
  const m = moves(r);
  if (!m[move]) throw new Error(`can't ${move} now`);
  const hd = r.hands[r.active];
  if (move === 'hit') {
    hd.cards.push(draw(r.shoe));
    if (handValue(hd.cards).total >= 21) hd.done = true;
  } else if (move === 'stand') {
    hd.done = true;
  } else if (move === 'double') {
    hd.bet *= 2; hd.doubled = true;
    hd.cards.push(draw(r.shoe));
    hd.done = true;
  } else if (move === 'split') {
    const aces = rank(hd.cards[0]) === 1;
    const a = { cards: [hd.cards[0], draw(r.shoe)], bet: hd.bet, doubled: false, split: true, aces, done: aces };
    const b = { cards: [hd.cards[1], draw(r.shoe)], bet: hd.bet, doubled: false, split: true, aces, done: aces };
    r.hands.splice(r.active, 1, a, b);
  }
  return next(r);
}

/** Dealer plays (unless every hand busted), then each hand is paid. */
function finish(r) {
  r.phase = 'done';
  const live = r.hands.some((hd) => handValue(hd.cards).total <= 21 && !isBlackjack(hd));
  const peeked = dealerBJ(r.dealer);
  if (live && !peeked) {
    for (;;) {
      const v = handValue(r.dealer);
      if (v.total >= 17) break; // stands on all 17s, soft 17 included
      r.dealer.push(draw(r.shoe));
    }
  }
  const dv = handValue(r.dealer).total;
  const dbj = dealerBJ(r.dealer);
  let total = 0;
  for (const hd of r.hands) {
    const pv = handValue(hd.cards).total;
    const bj = isBlackjack(hd);
    let res, pay;
    if (pv > 21) { res = 'bust'; pay = 0; }
    else if (bj && dbj) { res = 'push'; pay = hd.bet; }
    else if (bj) { res = 'blackjack'; pay = hd.bet * 2.5; }
    else if (dbj) { res = 'lose'; pay = 0; }
    else if (dv > 21 || pv > dv) { res = 'win'; pay = hd.bet * 2; }
    else if (pv === dv) { res = 'push'; pay = hd.bet; }
    else { res = 'lose'; pay = 0; }
    hd.result = res; hd.payout = Math.round(pay * 100) / 100;
    total += hd.payout;
  }
  r.payout = Math.round(total * 100) / 100;
  r.staked = r.hands.reduce((s, hd) => s + hd.bet, 0);
  return r;
}
