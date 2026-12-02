import test from 'node:test';
import assert from 'node:assert/strict';
import { accrue, newWallet, applyDelta, maxStake, steady, tToHours, CREDIT_LIMIT } from '../js/core/wallet.js';
import { zonedToUtc, nextLocalMidnight, isWeekend, localParts, startOfLocalWeek, HOUR, DAY } from '../js/core/time.js';

const TZ = 'America/New_York';
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

// Brute-force reference: tiny steps with simple Euler-free exact per-step growth.
function brute(b, fromMs, toMs, tz, stepMs = 60e3) {
  const RS = Math.log(1.05) / (7 * DAY), RD = Math.log(1.03) / DAY;
  for (let t = fromMs; t < toMs; t += stepMs) {
    const dt = Math.min(stepMs, toMs - t);
    const a = (isWeekend(t, tz) ? 30 : 15) / HOUR;
    const r = b < 0 ? RD : RS;
    b = (b + a / r) * Math.exp(r * dt) - a / r;
  }
  return b;
}

test('time helpers: midnight and weekend in New York across DST', () => {
  const sat = zonedToUtc(2026, 3, 7, 0, 0, TZ); // Sat before spring-forward
  assert.equal(localParts(sat, TZ).wd, 6);
  const sun = nextLocalMidnight(sat, TZ);
  assert.equal(sun - sat, 24 * HOUR);
  const mon = nextLocalMidnight(sun, TZ);
  assert.equal(mon - sun, 23 * HOUR); // spring forward day is 23h
  assert.ok(isWeekend(sun + HOUR, TZ));
  assert.ok(!isWeekend(mon + HOUR, TZ));
  const fallSun = zonedToUtc(2026, 11, 1, 0, 0, TZ);
  assert.equal(nextLocalMidnight(fallSun, TZ) - fallSun, 25 * HOUR);
  assert.equal(startOfLocalWeek(zonedToUtc(2026, 12, 3, 15, 0, TZ), TZ), zonedToUtc(2026, 11, 30, 0, 0, TZ));
});

test('a saver week matches the plan (start Tue, 360 T)', () => {
  const start = zonedToUtc(2026, 12, 1, 0, 0, TZ); // Tuesday
  const w = accrue(newWallet(start), start + 7 * DAY, TZ);
  // 5 weekdays x 360 + 2 weekend days x 720 = 3240 pay, plus 5% weekly interest
  close(w.earned, 3240, 1e-9);
  close(w.b, brute(360, start, start + 7 * DAY, TZ), 1e-7);
  assert.ok(w.b > 3240 + 360 && w.b < 3700, String(w.b));
});

test('closed form equals brute force across months and DST', () => {
  const start = zonedToUtc(2026, 2, 20, 13, 15, TZ);
  const end = start + 60 * DAY + 5 * HOUR;
  const w = accrue(newWallet(start), end, TZ);
  close(w.b, brute(360, start, end, TZ, 5 * 60e3), 1e-7);
  // accrue in many pieces equals accrue in one go
  let p = newWallet(start);
  for (let t = start; t < end; t += 7.3 * HOUR) p = accrue(p, Math.min(end, t + 7.3 * HOUR), TZ);
  close(p.b, w.b, 1e-9);
});

test('debt grows 3% a day and pay clears it first', () => {
  const start = zonedToUtc(2026, 12, 1, 9, 0, TZ);
  const w0 = { ...newWallet(start), b: -CREDIT_LIMIT };
  const w1 = accrue(w0, start + 3 * DAY, TZ);
  close(w1.b, brute(-CREDIT_LIMIT, start, start + 3 * DAY, TZ, 60e3), 1e-6);
  assert.ok(w1.debtInt > 0 && w1.saveInt === 0);
  // From the limit it takes about 4.7 weekdays to reach zero
  let t = start, w = w0;
  while (w.b < 0) { t += HOUR; w = accrue(w0, t, TZ); }
  const days = (t - start) / DAY;
  assert.ok(days > 4.3 && days < 5.2, `dig-out ${days} days`);
  // crossing zero then saving matches brute force
  const w2 = accrue(w0, start + 9 * DAY, TZ);
  close(w2.b, brute(-CREDIT_LIMIT, start, start + 9 * DAY, TZ, 60e3), 1e-6);
});

test('limit and stakes', () => {
  const now = zonedToUtc(2026, 12, 1, 9, 0, TZ);
  const w = newWallet(now);
  assert.equal(maxStake(w), 2160);
  const after = applyDelta(w, -2160, now, TZ);
  close(after.b, -1800, 1e-12);
  assert.throws(() => applyDelta(after, -1, now, TZ), /OVER_LIMIT/);
  // payouts can always land
  assert.ok(applyDelta(after, 500, now, TZ).b > -1800);
});

test('steady you and hours', () => {
  const start = zonedToUtc(2026, 12, 1, 0, 0, TZ);
  close(steady(start, start + 7 * DAY, TZ).b, accrue(newWallet(start), start + 7 * DAY, TZ).b, 1e-12);
  assert.equal(tToHours(15), '1h');
  assert.equal(tToHours(100), '6h 40m');
  assert.equal(tToHours(5), '20m');
});
