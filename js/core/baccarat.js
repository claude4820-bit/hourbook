// EZ Baccarat from an 8-deck shoe, standard third-card rules.
// Player pays 1:1. Banker pays 1:1 with no commission, except a Banker win on a three-card 7 pushes.
// Tie 8:1. Side bets: Panda 8 (Player wins with a three-card 8) 25:1, Dragon 7 (Banker wins with a
// three-card 7) 40:1, Player Pair and Banker Pair (first two cards of the same rank) 11:1.
import { cryptoU32 } from './rng.js';
import { newShoe, draw, needsShuffle, rank } from './cards.js';

export const DECKS = 8;
export const STAKES = [1, 5, 10, 25, 50];
export const SPOTS = {
  player: { name: 'Player', pays: '1:1' },
  banker: { name: 'Banker', pays: '1:1' },
  tie: { name: 'Tie', pays: '8:1' },
  panda: { name: 'Panda 8', pays: '25:1' },
  dragon: { name: 'Dragon 7', pays: '40:1' },
  ppair: { name: 'Player Pair', pays: '11:1' },
  bpair: { name: 'Banker Pair', pays: '11:1' },
};

/** Baccarat value of a card: ace 1, 2-9 face value, tens and pictures 0. */
export const value = (c) => { const r = rank(c); return r >= 10 ? 0 : r; };
export const total = (cards) => cards.reduce((s, c) => s + value(c), 0) % 10;

/** Does the Player take a third card, given both two-card totals? */
export const playerDraws = (p, b) => !(p >= 8 || b >= 8) && p <= 5;

/** Does the Banker take a third card? p3 is the Player's third card value, or null if the Player stood. */
export function bankerDraws(b, p3, p) {
  if (b >= 8 || (p != null && p >= 8)) return false;
  if (p3 == null) return b <= 5;
  if (b <= 2) return true;
  if (b === 3) return p3 !== 8;
  if (b === 4) return p3 >= 2 && p3 <= 7;
  if (b === 5) return p3 >= 4 && p3 <= 7;
  if (b === 6) return p3 === 6 || p3 === 7;
  return false;
}

/** Deal one hand from the shoe (a fresh 8-deck shoe once the cut card comes out). */
export function deal(shoe, u32 = cryptoU32) {
  if (needsShuffle(shoe)) shoe = newShoe(DECKS, 0.9, u32);
  const player = [draw(shoe)], banker = [draw(shoe)];
  player.push(draw(shoe)); banker.push(draw(shoe));
  const p2 = total(player), b2 = total(banker);
  let p3 = null;
  if (playerDraws(p2, b2)) { const c = draw(shoe); player.push(c); p3 = value(c); }
  if (bankerDraws(b2, p3, p2)) banker.push(draw(shoe));
  return outcome(shoe, player, banker);
}

export function outcome(shoe, player, banker) {
  const p = total(player), b = total(banker);
  const winner = p > b ? 'player' : b > p ? 'banker' : 'tie';
  return {
    shoe, player, banker, p, b, winner,
    panda: winner === 'player' && p === 8 && player.length === 3,
    dragon: winner === 'banker' && b === 7 && banker.length === 3,
    ppair: rank(player[0]) === rank(player[1]),
    bpair: rank(banker[0]) === rank(banker[1]),
  };
}

/** What each bet returns (stake included; a push returns the stake; a loss returns 0). */
export function back(spot, stake, o) {
  switch (spot) {
    case 'player': return o.winner === 'player' ? stake * 2 : o.winner === 'tie' ? stake : 0;
    case 'banker': return o.winner === 'banker' ? (o.dragon ? stake : stake * 2) : o.winner === 'tie' ? stake : 0;
    case 'tie': return o.winner === 'tie' ? stake * 9 : 0;
    case 'panda': return o.panda ? stake * 26 : 0;
    case 'dragon': return o.dragon ? stake * 41 : 0;
    case 'ppair': return o.ppair ? stake * 12 : 0;
    case 'bpair': return o.bpair ? stake * 12 : 0;
    default: throw new Error('spot');
  }
}

/** Settle a hand for bets like { player: 10, panda: 1 }. */
export function settle(bets, o) {
  const lines = Object.entries(bets).filter(([, s]) => s > 0).map(([spot, stake]) => ({ spot, stake, back: back(spot, stake, o) }));
  return { lines, staked: lines.reduce((s, l) => s + l.stake, 0), payout: lines.reduce((s, l) => s + l.back, 0) };
}
