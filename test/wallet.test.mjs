import test from 'node:test';
import assert from 'node:assert/strict';
import { accrue, newWallet as freshWallet, applyDelta, maxStake, steady, tToHours, payRate, CREDIT_LIMIT, RATE_CHANGE_AT } from '../js/core/wallet.js';
import { zonedToUtc, nextLocalMidnight, isWeekend, localParts, startOfLocalWeek, HOUR, DAY } from '../js/core/time.js';
// These math checks were written for a 360 T start; new wallets start at START_BALANCE.
const newWallet = (t) => ({ ...freshWallet(t), b: 360 });

const TZ = 'America/New_York';
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

// Brute-force reference: tiny steps with simple Euler-free exact per-step growth.
function brute(b, fromMs, toMs, tz, stepMs = 60e3) {
  const RS = Math.log(1.05) / (7 * DAY), RD = Math.log(1.03) / DAY;
  for (let t = fromMs; t < toMs; t += stepMs) {
    const dt = Math.min(stepMs, toMs - t);
    const old = t < RATE_CHANGE_AT;
    const a = (isWeekend(t, tz) ? (old ? 30 : 16) : (old ? 15 : 8)) / HOUR;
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
  const start = zonedToUtc(2026, 12, 8, 0, 0, TZ); // Tuesday, after the pay change
  const w = accrue(newWallet(start), start + 7 * DAY, TZ);
  // 5 weekdays x 192 + 2 weekend days x 384 = 1728 pay, plus 5% weekly interest
  close(w.earned, 1728, 1e-9);
  close(w.b, brute(360, start, start + 7 * DAY, TZ), 1e-7);
  assert.ok(w.b > 1728 + 360 && w.b < 2200, String(w.b));
});

test('pay before Dec 2, 2026 keeps the old 15 and 30 T rates', () => {
  const tue = zonedToUtc(2026, 12, 1, 0, 0, TZ);
  assert.equal(RATE_CHANGE_AT, zonedToUtc(2026, 12, 2, 0, 0, TZ));
  assert.equal(payRate(tue + 12 * HOUR, TZ), 15);
  assert.equal(payRate(RATE_CHANGE_AT + HOUR, TZ), 8);
  assert.equal(payRate(zonedToUtc(2026, 11, 28, 12, 0, TZ), TZ), 30);
  assert.equal(payRate(zonedToUtc(2026, 12, 5, 12, 0, TZ), TZ), 16);
  // Tuesday at the old rate, Wednesday at the new one
  close(accrue(newWallet(tue), tue + 2 * DAY, TZ).earned, 24 * 15 + 24 * 8, 1e-9);
  // a wallet last saved before the change, opened later, splits at the change
  const w = accrue(newWallet(tue + 18 * HOUR), RATE_CHANGE_AT + 10 * HOUR, TZ);
  close(w.earned, 6 * 15 + 10 * 8, 1e-9);
  close(w.b, brute(360, tue + 18 * HOUR, RATE_CHANGE_AT + 10 * HOUR, TZ), 1e-7);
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
  // At 8 T an hour it takes about 8.7 days (one weekend in it) to climb back from the limit
  const s2 = zonedToUtc(2026, 12, 8, 9, 0, TZ);
  const w3 = { ...newWallet(s2), b: -CREDIT_LIMIT };
  let t = s2, w = w3;
  while (w.b < 0) { t += HOUR; w = accrue(w3, t, TZ); }
  const days = (t - s2) / DAY;
  assert.ok(days > 8 && days < 9.5, `dig-out ${days} days`);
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
  close(steady(start, start + 7 * DAY, TZ).b, accrue(freshWallet(start), start + 7 * DAY, TZ).b, 1e-12);
  assert.equal(tToHours(8), '1h');
  assert.equal(tToHours(100), '12h 30m');
  assert.equal(tToHours(4), '30m');
  assert.equal(tToHours(360), '45h');
});

test('new players start with 100 T', () => {
  assert.equal(freshWallet(Date.UTC(2026, 11, 3)).b, 100);
});
