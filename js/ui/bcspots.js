// Translates between the baccarat table's names (js/ui/bctable.js) and the engine's (js/core/baccarat.js).
// Anything the table sends that isn't one of these seven spots is turned away.
import { rank, suit } from '../core/cards.js';

const SPOT = Object.freeze({
  player: 'player', banker: 'banker', tie: 'tie',
  panda8: 'panda', dragon7: 'dragon', playerPair: 'ppair', bankerPair: 'bpair',
});
const TABLE = Object.freeze(Object.fromEntries(Object.entries(SPOT).map(([k, v]) => [v, k])));

/** The engine's spot for a table spot, or null. */
export const fromTable = (s) => (typeof s === 'string' && Object.hasOwn(SPOT, s) ? SPOT[s] : null);

/** The table's spot for an engine spot, or null. */
export const toTable = (s) => (typeof s === 'string' && Object.hasOwn(TABLE, s) ? TABLE[s] : null);

/** Bets like { player: 10, panda: 1 } as the table's list [{ spot: 'player', amount: 10 }, …]. */
export const tableBets = (bets) => Object.entries(bets)
  .filter(([s, v]) => toTable(s) && v > 0)
  .map(([s, v]) => ({ spot: toTable(s), amount: v }));

const NAMES = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
/** An engine card (0..51) as the table's { rank, suit }. */
export const face = (c) => ({ rank: NAMES[rank(c)], suit: 'SHDC'[suit(c)] });
