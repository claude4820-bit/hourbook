// When a casino result gets a full-screen moment, and the run of wins in a row.
// Our engines decide every result and the wallet holds every balance; this only reads the
// stake and the payout a game already settled, and hands them to Gemini's overlay (winfx.js).
//
// - 3x the stake and up gets the overlay. Smaller wins, even money back and losses stay on
//   each game's own banner, which already says them ("Not this hand.", "Even this spin.").
// - The overlay shows the payout as "160 T back", with the gain under it, so the big number
//   never reads as more than was won.
// - One moment at a time: while one plays, only a bigger win replaces it.
// - The Vault Rush jackpot gets its own moment.
// - The streak counts wins above the stake in a row, across games, and shows on Play only.
import { mount } from './winfx.js';
import { reduced } from './fx.js';
import { markWin } from './vfx.js';

export const BIG = 3;

const r2 = (x) => Math.round(x * 100) / 100;
const T2 = (x) => `${r2(x).toLocaleString('en-US', { maximumFractionDigits: 2 })} T`;
const LENGTH = (m) => (m >= 50 ? 2500 : m >= 10 ? 2050 : 1650);

let fx;             // undefined until first needed, null if it can't be built
let run = 0;        // wins above the stake in a row
let shown = false;  // streak badge allowed (Play is open)
let until = 0, playingMult = 0;

function layer() {
  if (fx === undefined) {
    try { fx = globalThis.document?.body ? mount(document.body) : null; } catch (e) { console.error(e); fx = null; }
  }
  if (fx) fx.setReducedMotion(reduced());
  return fx;
}

function paintStreak() {
  if (!fx && !(shown && run >= 3)) return; // nothing to show, and no need to build the overlay for it
  layer()?.streak(shown ? run : 0);
}

/** Free to start a moment of this size now? Takes the slot if so. */
function take(mult, ms) {
  const now = Date.now();
  if (now < until && mult <= playingMult) return false;
  until = now + ms; playingMult = mult;
  return true;
}

/**
 * A round a game has just settled and shown. stake and payout are the totals for the round,
 * exactly as the engine paid them. what is a short name for the result ("17 Black").
 */
export function settle({ stake, payout, what = '' }) {
  stake = r2(Number(stake) || 0); payout = r2(Number(payout) || 0);
  if (!(stake > 0)) return null;
  run = payout > stake ? run + 1 : 0;
  paintStreak();
  if (payout <= stake) return null;
  markWin(); // money above the stake came in: it may fly into the balance
  const mult = payout / stake;
  if (mult < BIG || !take(mult, LENGTH(mult))) return null;
  const f = layer();
  if (!f) return null;
  const label = [what, `${r2(mult)}x · +${T2(payout - stake)} on ${T2(stake)}`].filter(Boolean).join(' · ');
  f.celebrate({ amount: payout, stake, mult, prefix: '', suffix: ' back', label });
  return { mult, label };
}

/** The shared Vault jackpot landed: amount is what this spin won from the pot. */
export function jackpot({ amount, stake, payout = 0, what = 'Vault Rush' }) {
  amount = r2(Number(amount) || 0);
  if (!(amount > 0)) return null;
  markWin();
  take(Infinity, 3500);
  const f = layer();
  if (!f) return null;
  const net = r2(amount + (Number(payout) || 0) - (Number(stake) || 0));
  const label = `${what} shared jackpot · +${T2(net)} on this spin`;
  f.jackpot({ amount, label });
  return { label };
}

/** Play is open (or not): the streak badge shows only there. */
export function onPlay(open) {
  if (shown === !!open) return;
  shown = !!open;
  paintStreak();
}

/** For tests. */
export const _state = () => ({ run, until, playingMult, built: !!fx });
export function _reset() { run = 0; until = 0; playingMult = 0; shown = false; try { fx?.destroy(); } catch {} fx = undefined; }
