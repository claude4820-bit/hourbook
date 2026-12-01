// Plinko: 12 rows, 13 slots. The path is drawn from a secure random source at
// drop time, so the odds are exactly binomial; the animation just replays it.
export const ROWS = 12;
export const MULTS = [16, 6, 3, 1.4, 1.1, 0.6, 0.3, 0.6, 1.1, 1.4, 3, 6, 16];
export const MAX_BALLS = 3;
export const STAKES = [5, 10, 25, 50, 100];

function choose(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }

/** Chance of each slot. */
export function slotOdds() {
  const total = 2 ** ROWS;
  return MULTS.map((_, k) => choose(ROWS, k) / total);
}

/** Expected return per T staked (0.8556). */
export function rtp() {
  return slotOdds().reduce((s, p, k) => s + p * MULTS[k], 0);
}

/** 12 random bits from a source that returns a uint32. */
export function drawPath(randU32) {
  const r = randU32();
  const path = [];
  for (let i = 0; i < ROWS; i++) path.push((r >>> i) & 1);
  return path;
}

export function cryptoU32() {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0];
}

/** One drop. kind: 'big' (3x+), 'win' (>1x), 'ldw' (paid back less than staked but lights up), 'low'. */
export function drop(stake, randU32 = cryptoU32) {
  const path = drawPath(randU32);
  const slot = path.reduce((s, x) => s + x, 0);
  const mult = MULTS[slot];
  const payout = Math.round(stake * mult * 100) / 100;
  const kind = mult >= 3 ? 'big' : mult > 1 ? 'win' : mult >= 0.6 ? 'ldw' : 'low';
  const nearMiss = slot === 1 || slot === ROWS - 1; // 6x, right next to the 16x
  return { path, slot, mult, payout, kind, nearMiss };
}
