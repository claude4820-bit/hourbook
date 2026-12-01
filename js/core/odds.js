// Prices. The house keeps 1/7 (about 14.3%, "about 15%") of every fair price,
// the same on every bet type, and the slip shows it honestly.
export const HOUSE = 6 / 7;          // share of a fair price paid back
export const LINE_DEC = 2 * HOUSE;    // spreads and totals: 1.714x, -140
export const MIN_DEC = 1.05;          // below this a market is taken off the board
export const BOOST = 0.10;            // daily parlay profit boost
export const MAX_LEGS = 6;

export function americanToDecimal(a) {
  a = Number(a);
  if (!Number.isFinite(a) || a === 0 || Math.abs(a) < 100) return NaN;
  return a > 0 ? 1 + a / 100 : 1 + 100 / -a;
}

export function decimalToAmerican(d) {
  if (!(d > 1)) return NaN;
  return d >= 2 ? Math.round((d - 1) * 100) : -Math.round(100 / (d - 1));
}

export function fmtAmerican(d) {
  const a = decimalToAmerican(d);
  if (!Number.isFinite(a)) return '';
  return a > 0 ? `+${a}` : `${a}`;
}

/** Remove the bookmaker's margin from a two- or three-way market. */
export function noVig(americans) {
  const imp = americans.map((a) => 1 / americanToDecimal(a));
  if (imp.some((x) => !Number.isFinite(x))) return null;
  const s = imp.reduce((x, y) => x + y, 0);
  return imp.map((x) => x / s);
}

/** Our decimal for an outcome with true probability p, or null if off the board. */
export function ourDecimal(p) {
  if (!(p > 0 && p < 1)) return null;
  const d = HOUSE / p;
  return d >= MIN_DEC ? d : null;
}

/** Fair decimal of a leg (what it would pay with no house cut). */
export function fairOf(leg) {
  return leg.fair; // stored on the leg when the bet is placed
}

/** Price of a parlay from its legs' fair prices. One leg = a straight bet. */
export function parlayDecimal(fairs, boosted = false) {
  if (fairs.length === 0) return 1;
  const d = HOUSE * fairs.reduce((x, y) => x * y, 1);
  return boosted ? 1 + (d - 1) * (1 + BOOST) : d;
}

/** What the house keeps on a price, as a share of the stake's expected return. */
export function houseShare(dec, fair) {
  return 1 - dec / fair;
}

/** Display a spread/total line: -3.5, +7, o220.5 */
export function fmtLine(x) {
  if (x === 0) return 'PK';
  return x > 0 ? `+${x}` : `${x}`;
}
