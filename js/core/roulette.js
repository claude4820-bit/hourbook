// American roulette: one wheel with 0 and 00, 38 pockets. 00 is stored as 37.
// Every bet pays (36 / numbers covered - 1) to 1, so each one returns 36/38 = 94.7% over time.
import { randInt, cryptoU32 } from './rng.js';

export const DOUBLE_ZERO = 37;
export const POCKETS = 38;
export const WHEEL = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const STAKES = [1, 5, 10, 25, 50];

export const name = (n) => (n === DOUBLE_ZERO ? '00' : String(n));
export const color = (n) => (n === 0 || n === DOUBLE_ZERO ? 'green' : RED.has(n) ? 'red' : 'black');

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const OUTSIDE = {
  red: [...RED], black: range(1, 36).filter((n) => !RED.has(n)),
  odd: range(1, 36).filter((n) => n % 2), even: range(1, 36).filter((n) => !(n % 2)),
  low: range(1, 18), high: range(19, 36),
  dozen1: range(1, 12), dozen2: range(13, 24), dozen3: range(25, 36),
  col1: range(1, 36).filter((n) => n % 3 === 1), col2: range(1, 36).filter((n) => n % 3 === 2), col3: range(1, 36).filter((n) => n % 3 === 0),
};
export const OUTSIDE_NAMES = {
  red: 'Red', black: 'Black', odd: 'Odd', even: 'Even', low: '1–18', high: '19–36',
  dozen1: '1st 12', dozen2: '2nd 12', dozen3: '3rd 12', col1: 'Column 1', col2: 'Column 2', col3: 'Column 3',
};

const key = (nums) => [...nums].sort((a, b) => a - b).join(',');
const SPLIT_ZERO = new Set(['0,37', '0,1', '0,2', '2,37', '3,37']);
const TRIO = new Set(['0,1,2', '2,3,37']);

/** The kind of inside bet these numbers make, or null if they don't make one. */
export function insideKind(nums) {
  const s = [...new Set(nums)].sort((a, b) => a - b);
  if (s.length !== nums.length || s.some((n) => !(n >= 0 && n <= 37))) return null;
  const k = key(s);
  if (s.length === 1) return 'straight';
  if (s.length === 2) {
    if (SPLIT_ZERO.has(k)) return 'split';
    const [a, b] = s;
    if (a === 0) return null;
    if (b - a === 3) return 'split';
    if (b - a === 1 && Math.ceil(a / 3) === Math.ceil(b / 3)) return 'split';
    return null;
  }
  if (s.length === 3) {
    if (TRIO.has(k)) return 'street';
    return s[0] % 3 === 1 && s[1] === s[0] + 1 && s[2] === s[0] + 2 ? 'street' : null;
  }
  if (s.length === 4) {
    const a = s[0];
    return a >= 1 && a % 3 !== 0 && k === key([a, a + 1, a + 3, a + 4]) ? 'corner' : null;
  }
  if (s.length === 6) {
    const a = s[0];
    return a >= 1 && a % 3 === 1 && a <= 31 && k === key(range(a, a + 5)) ? 'line' : null;
  }
  return null;
}

export const PAYS = { straight: 35, split: 17, street: 11, corner: 8, line: 5, outside2: 2, outside1: 1 };

/** A bet: { kind, nums, stake, label }. Throws on a bet the table doesn't take. */
export function makeBet(spec, stake) {
  if (!(stake > 0)) throw new Error('stake');
  if (typeof spec === 'string') {
    const nums = OUTSIDE[spec];
    if (!nums) throw new Error('bet');
    return { kind: spec, nums, stake, pays: nums.length === 12 ? 2 : 1, label: OUTSIDE_NAMES[spec] };
  }
  const kind = insideKind(spec);
  if (!kind) throw new Error('bet');
  return { kind, nums: [...spec].sort((a, b) => a - b), stake, pays: PAYS[kind], label: `${kind[0].toUpperCase()}${kind.slice(1)} ${[...spec].sort((a, b) => a - b).map(name).join('-')}` };
}

export function spin(u32 = cryptoU32) { return randInt(POCKETS, u32); }

/** What each bet returns (stake + winnings, or 0) for the pocket. */
export function settle(bets, pocket) {
  const lines = bets.map((b) => ({ ...b, back: b.nums.includes(pocket) ? b.stake * (b.pays + 1) : 0 }));
  const staked = bets.reduce((s, b) => s + b.stake, 0);
  const payout = lines.reduce((s, b) => s + b.back, 0);
  return { pocket, lines, staked, payout };
}
