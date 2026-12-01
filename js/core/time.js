// Time-zone helpers with no libraries. All instants are epoch milliseconds.
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const cache = new Map();

function fmt(tz) {
  let f = cache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', weekday: 'short',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    cache.set(tz, f);
  }
  return f;
}

/** Wall-clock parts of an instant in a zone. wd: 0 = Sunday. */
export function localParts(ms, tz) {
  const p = {};
  for (const { type, value } of fmt(tz).formatToParts(new Date(ms))) p[type] = value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, wd: WD[p.weekday] };
}

/** Zone offset in ms at an instant (local = utc + offset). */
export function tzOffset(ms, tz) {
  const p = localParts(ms, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Instant of a local wall time. In a DST gap it lands just after the gap. */
export function zonedToUtc(y, m, d, h, mi, tz) {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const off1 = tzOffset(guess, tz);
  let t = guess - off1;
  const off2 = tzOffset(t, tz);
  if (off2 !== off1) t = guess - off2;
  return t;
}

export function startOfLocalDay(ms, tz) {
  const p = localParts(ms, tz);
  return zonedToUtc(p.y, p.m, p.d, 0, 0, tz);
}

export function nextLocalMidnight(ms, tz) {
  const p = localParts(ms, tz);
  const n = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
  const t = zonedToUtc(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), 0, 0, tz);
  return t > ms ? t : ms + 3600e3; // safety: always move forward
}

export function localDateKey(ms, tz) {
  const p = localParts(ms, tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

export function isWeekend(ms, tz) {
  const wd = localParts(ms, tz).wd;
  return wd === 0 || wd === 6;
}

/** Monday 00:00 local of the week containing ms. */
export function startOfLocalWeek(ms, tz) {
  const p = localParts(ms, tz);
  const back = (p.wd + 6) % 7; // days since Monday
  const n = new Date(Date.UTC(p.y, p.m - 1, p.d - back));
  return zonedToUtc(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate(), 0, 0, tz);
}

export const HOUR = 3600e3;
export const DAY = 24 * HOUR;
