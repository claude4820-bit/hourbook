// Number and time formatting for the UI.
import { localParts, localDateKey, DAY } from '../core/time.js';
import { tToHours } from '../core/wallet.js';
import { fmtAmerican } from '../core/odds.js';

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// T is shown in whole numbers everywhere: pay comes in 8 or 16 T an hour.
/** The number part of a T amount: "1,240" or "−35". */
export const tNum = (x) => { const r = Math.round(Number(x) || 0); return `${r < 0 ? '−' : ''}${nf0.format(Math.abs(r))}`; };
export const T = (x) => `${tNum(x)} T`;
export const T1 = (x) => `${x < 0 ? '−' : ''}${nf1.format(Math.abs(x))} T`;
export const signedT = (x) => { const r = Math.round(Number(x) || 0); return `${r >= 0 ? '+' : '−'}${nf0.format(Math.abs(r))} T`; };
export const money = (x) => `$${nf0.format(Math.round(x))}`;
export const n0 = (x) => nf0.format(Math.round(x));
export const hours = tToHours;
/** A stretch of time as hours and minutes, like 97h 1m. Pay runs every hour, so this is
 *  also the hours of pay in that stretch, whatever the rate was then. */
export function span(ms) {
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h === 0) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
export const price = fmtAmerican;
export const mult = (d) => `${nf2.format(d)}x`;

export function clock(ms, tz) {
  const p = localParts(ms, tz);
  const h12 = ((p.h + 11) % 12) + 1;
  return `${h12}:${String(p.mi).padStart(2, '0')} ${p.h < 12 ? 'AM' : 'PM'}`;
}

export function dayLabel(ms, tz, now = Date.now()) {
  const d = localDateKey(ms, tz);
  if (d === localDateKey(now, tz)) return 'Today';
  if (d === localDateKey(now - DAY, tz)) return 'Yesterday';
  if (d === localDateKey(now + DAY, tz)) return 'Tomorrow';
  const p = localParts(ms, tz);
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.wd]} ${p.m}/${p.d}`;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "DEC 2", for the top of a ticket. */
export function stubDate(ms, tz) { const p = localParts(ms, tz); return `${MON[p.m - 1].toUpperCase()} ${p.d}`; }

/** A ticket's serial, HB-MMDD-NN: the month and day it was placed and its number that day. */
export function serial(ms, n, tz) {
  const p = localParts(ms, tz);
  return `HB-${String(p.m).padStart(2, '0')}${String(p.d).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
}

export function ago(ms, now = Date.now()) {
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
