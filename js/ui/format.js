// Number and time formatting for the UI.
import { localParts, localDateKey, DAY } from '../core/time.js';
import { tToHours } from '../core/wallet.js';
import { fmtAmerican } from '../core/odds.js';

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const T = (x) => `${x < 0 ? '−' : ''}${nf0.format(Math.abs(Math.round(x)))} T`;
export const T1 = (x) => `${x < 0 ? '−' : ''}${nf1.format(Math.abs(x))} T`;
export const signedT = (x) => `${x >= 0 ? '+' : '−'}${nf0.format(Math.abs(Math.round(x)))} T`;
export const money = (x) => `$${nf0.format(Math.round(x))}`;
export const n0 = (x) => nf0.format(Math.round(x));
export const hours = tToHours;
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

export function ago(ms, now = Date.now()) {
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
