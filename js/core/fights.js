// Fight props priced from long-run UFC and boxing base rates, then the same
// house share as everything else. The winner price comes from the market.
import { ourDecimal } from './odds.js';

// UFC, long-run shares of how fights end (KO/TKO incl. DQ, submission, decision).
export const UFC_METHOD = { ko: 0.33, sub: 0.20, dec: 0.47 };
// Share of all fights ending in each round, by scheduled length.
export const UFC_ROUNDS = {
  3: { 1: 0.25, 2: 0.16, 3: 0.10, dist: 0.49 },
  5: { 1: 0.22, 2: 0.14, 3: 0.08, 4: 0.05, 5: 0.03, dist: 0.48 },
};
export const BOX_DISTANCE = 0.45; // share of boxing bouts that go the distance

/** Price list for a UFC fight given the winner probabilities pA, pB. */
export function ufcMarkets(pA, pB, rounds = 3) {
  const out = { method: [], round: [] };
  for (const [side, p] of [['a', pA], ['b', pB]]) {
    for (const [method, share] of Object.entries(UFC_METHOD)) {
      const prob = p * share;
      out.method.push({ side, method, prob, fair: 1 / prob, dec: ourDecimal(prob) });
    }
  }
  const table = UFC_ROUNDS[rounds] || UFC_ROUNDS[3];
  for (const [pick, prob] of Object.entries(table)) {
    out.round.push({ pick: pick === 'dist' ? 'dist' : Number(pick), prob, fair: 1 / prob, dec: ourDecimal(prob) });
  }
  return out;
}

export function boxingMarkets() {
  return {
    distance: [
      { pick: 'yes', prob: BOX_DISTANCE, fair: 1 / BOX_DISTANCE, dec: ourDecimal(BOX_DISTANCE) },
      { pick: 'no', prob: 1 - BOX_DISTANCE, fair: 1 / (1 - BOX_DISTANCE), dec: ourDecimal(1 - BOX_DISTANCE) },
    ],
  };
}
