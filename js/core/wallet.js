// The time wallet. Pay accrues every moment, savings earn 5% a week,
// debt costs 3% a day, and pay clears debt first. Everything is closed form,
// so a balance can be brought up to date after months away in one call.
import { nextLocalMidnight, isWeekend, HOUR, DAY } from './time.js';

export const PAY_WEEKDAY = 8;             // T per hour
export const PAY_WEEKEND = 16;            // T per hour, Saturday and Sunday local
// Pay dropped from 15 and 30 T an hour on Dec 2, 2026 (midnight in New York).
// Time before then still pays the old rates, so nothing already earned changes.
export const RATE_CHANGE_AT = Date.UTC(2026, 11, 2, 5, 0);
export const OLD_PAY_WEEKDAY = 15;
export const OLD_PAY_WEEKEND = 30;
export const START_BALANCE = 100;       // reset to 100 T for both players on Dec 3, 2026
export const CREDIT_LIMIT = 1800;         // balance may go down to -1800
export const T_MINUTES = 60 / PAY_WEEKDAY; // 1 T = 7.5 minutes of work (8 T is an hour)
export const SAVE_RATE = Math.log(1.05) / (7 * DAY);   // per ms, continuous
export const DEBT_RATE = Math.log(1.03) / DAY;         // per ms, continuous

/** A fresh wallet. */
export function newWallet(nowMs) {
  return { b: START_BALANCE, t: nowMs, earned: 0, saveInt: 0, debtInt: 0 };
}

/** dB/dt = r*B + a over dt ms, starting at b. */
function grow(b, a, r, dt) {
  const g = Math.exp(r * dt);
  return (b + a / r) * g - a / r;
}

/** Advance one stretch with a constant pay rate a (T per ms). */
function stretch(w, a, dt) {
  let { b } = w;
  let left = dt;
  let earned = 0, saveInt = 0, debtInt = 0;
  if (b < 0) {
    // Time for pay to clear the debt, if it does within this stretch.
    const k = b + a / DEBT_RATE;
    let tZero = Infinity;
    if (a > 0 && k > 0) tZero = Math.log((a / DEBT_RATE) / k) / DEBT_RATE;
    const tDebt = Math.min(left, tZero);
    const nb = tZero <= left ? 0 : grow(b, a, DEBT_RATE, tDebt);
    earned += a * tDebt;
    debtInt += (b + a * tDebt) - nb; // what pay would have reached minus where it is
    b = nb;
    left -= tDebt;
  }
  if (left > 0) {
    const nb = grow(b, a, SAVE_RATE, left);
    earned += a * left;
    saveInt += nb - b - a * left;
    b = nb;
  }
  return { b, earned: w.earned + earned, saveInt: w.saveInt + saveInt, debtInt: w.debtInt + debtInt };
}

/** Bring a wallet up to toMs. Splits at local midnights so weekend pay is exact,
 *  and at the day the pay rates changed. */
export function accrue(w, toMs, tz) {
  if (!(toMs > w.t)) return { ...w };
  let cur = { ...w };
  let t = w.t;
  while (t < toMs) {
    const end = Math.min(nextLocalMidnight(t, tz), toMs, t < RATE_CHANGE_AT ? RATE_CHANGE_AT : Infinity);
    const perHour = payRate(t, tz);
    const next = stretch(cur, perHour / HOUR, end - t);
    cur = { ...cur, ...next, t: end };
    t = end;
  }
  cur.t = toMs;
  return cur;
}

/** Most that can be staked right now. */
export function maxStake(w) {
  return Math.max(0, Math.floor(w.b + CREDIT_LIMIT));
}

/** Apply a change (stake is negative, payout positive) at nowMs. */
export function applyDelta(w, delta, nowMs, tz) {
  const up = accrue(w, nowMs, tz);
  const b = up.b + delta;
  if (delta < 0 && b < -CREDIT_LIMIT - 1e-9) {
    throw new Error('OVER_LIMIT');
  }
  return { ...up, b };
}

/** "Steady You": the same person who never bets, from the same start. */
export function steady(startMs, toMs, tz) {
  return accrue(newWallet(startMs), toMs, tz);
}

/** T to hours and minutes of work, e.g. 72 T -> "9h". */
export function tToHours(t) {
  const mins = Math.round(Math.abs(t) * T_MINUTES);
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Pay rate at an instant, in T per hour. */
export function payRate(ms, tz) {
  const old = ms < RATE_CHANGE_AT;
  if (isWeekend(ms, tz)) return old ? OLD_PAY_WEEKEND : PAY_WEEKEND;
  return old ? OLD_PAY_WEEKDAY : PAY_WEEKDAY;
}
