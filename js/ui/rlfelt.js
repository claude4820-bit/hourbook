// Translates between the roulette table's taps ({ betType, numbers: ['17', '00', ...] })
// and the bets js/core/roulette.js takes (an outside name like 'red', or a list of pockets with 00 as 37).
// Anything that isn't exactly a bet our engine pays is turned away.
import { makeBet, insideKind, name, DOUBLE_ZERO } from '../core/roulette.js';

const INSIDE = new Set(['straight', 'split', 'street', 'corner', 'line']);
const OUTSIDE = {
  low: ['low'], high: ['high'], even: ['even'], odd: ['odd'], red: ['red'], black: ['black'],
  dozen: ['dozen1', 'dozen2', 'dozen3'], column: ['col1', 'col2', 'col3'],
};
const FELT_TYPE = {
  low: 'low', high: 'high', even: 'even', odd: 'odd', red: 'red', black: 'black',
  dozen1: 'dozen', dozen2: 'dozen', dozen3: 'dozen', col1: 'column', col2: 'column', col3: 'column',
};

const pocket = (s) => {
  if (s === '00') return DOUBLE_ZERO;
  return typeof s === 'string' && /^(0|[1-9]|[12]\d|3[0-6])$/.test(s) ? Number(s) : null;
};
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** True for a bet the table has a spot for: 0 and 00 only as single numbers. */
export function onFelt(spec) {
  if (typeof spec === 'string') return spec in FELT_TYPE;
  if (!Array.isArray(spec)) return false;
  const kind = insideKind(spec);
  if (!INSIDE.has(kind)) return false;
  return spec.length === 1 || !spec.some((n) => n === 0 || n === DOUBLE_ZERO);
}

/** The engine's bet for a tap on the table, or null if our engine doesn't take it. */
export function fromFelt(betType, numbers) {
  if (!Array.isArray(numbers) || !numbers.length || numbers.length > 18) return null;
  const nums = numbers.map(pocket);
  if (nums.some((n) => n === null)) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  if (INSIDE.has(betType)) {
    if (insideKind(sorted) !== betType || !onFelt(sorted)) return null;
    return sorted;
  }
  for (const spec of OUTSIDE[betType] || []) {
    if (same(makeBet(spec, 1).nums.slice().sort((a, b) => a - b), sorted)) return spec;
  }
  return null;
}

/** How the table should draw one of our bets. */
export function toFelt(spec) {
  if (typeof spec === 'string') {
    const nums = makeBet(spec, 1).nums.slice().sort((a, b) => a - b);
    return { betType: FELT_TYPE[spec], numbers: nums.map(name) };
  }
  return { betType: insideKind(spec), numbers: [...spec].sort((a, b) => a - b).map(name) };
}
