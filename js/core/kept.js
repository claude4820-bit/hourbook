// "Kept it": what real dollars would be worth if they'd been kept and invested
// instead of bet. 10% a year, compounded, which is about the US stock market's
// long-run average. It's a what-if, not a promise: some years the market falls.
import { DAY } from './time.js';

export const KEPT_RATE = 0.10;               // per year
export const YEAR = 365.25 * DAY;

/** What `dollars` grows to after `years` at KEPT_RATE, compounded. */
export function grow(dollars, years, rate = KEPT_RATE) {
  return dollars * (1 + rate) ** Math.max(0, years);
}

/** Pocket entries (kind 'here': dollars kept by playing a bet here instead), each grown from its own date.
 *  `aheadYears` looks into the future from `now`. */
export function keptValue(entries, now = Date.now(), aheadYears = 0, rate = KEPT_RATE) {
  let kept = 0, worth = 0;
  for (const e of entries || []) {
    const d = Number(e?.dollars);
    if (!(d > 0)) continue;
    const at = Number.isFinite(e.at) ? Math.min(e.at, now) : now;
    kept += d;
    worth += grow(d, (now - at) / YEAR + aheadYears, rate);
  }
  return { kept, worth };
}

/** Putting away `perWeek` dollars every week for `years`, growing at `rate` a year. */
export function weekly(perWeek, years, rate = KEPT_RATE) {
  const n = Math.round(Math.max(0, years) * 52);
  if (!(perWeek > 0) || !n) return { put: 0, worth: 0 };
  const r = (1 + rate) ** (1 / 52) - 1;
  return { put: perWeek * n, worth: perWeek * (((1 + r) ** n - 1) / r) * (1 + r) };
}
