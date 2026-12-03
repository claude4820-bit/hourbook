// Cards are numbers 0..51: rank = c % 13 + 1 (1 = ace, 11-13 = J Q K), suit = floor(c / 13).
import { shuffle, cryptoU32 } from './rng.js';

export const SUITS = ['♠', '♥', '♦', '♣'];
const NAMES = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const rank = (c) => (c % 52) % 13 + 1;
export const suit = (c) => Math.floor((c % 52) / 13);
export const red = (c) => suit(c) === 1 || suit(c) === 2;
export const label = (c) => `${NAMES[rank(c)]}${SUITS[suit(c)]}`;

/** A shuffled shoe: { cards, pos, cut }. Reshuffle once pos passes cut. */
export function newShoe(decks, penetration = 0.75, u32 = cryptoU32) {
  const cards = [];
  for (let d = 0; d < decks; d++) for (let c = 0; c < 52; c++) cards.push(c);
  shuffle(cards, u32);
  return { decks, cards, pos: 0, cut: Math.floor(cards.length * penetration) };
}

export function draw(shoe) {
  if (shoe.pos >= shoe.cards.length) throw new Error('shoe empty');
  return shoe.cards[shoe.pos++];
}

export const needsShuffle = (shoe) => !shoe || shoe.pos >= shoe.cut;
