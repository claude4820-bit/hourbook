// The new screens' math: Kept it growth, Game of the Day picking, and the Wallet chart's range.
import test from 'node:test';
import assert from 'node:assert/strict';
import { grow, keptValue, weekly, KEPT_RATE, YEAR } from '../js/core/kept.js';
import { winProb, bestGame } from '../js/ui/today.js';
import { range } from '../js/ui/chart.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('Kept it grows at 10% a year, compounded', () => {
  assert.equal(KEPT_RATE, 0.1);
  near(grow(100, 0), 100);
  near(grow(100, 1), 110);
  near(grow(100, 10), 259.37);
  near(grow(100, -3), 100); // never shrinks for a date in the future
});

test('each kept amount grows from its own date', () => {
  const now = Date.UTC(2026, 11, 1);
  const entries = [
    { kind: 'here', dollars: 100, at: now - YEAR },      // a year old
    { kind: 'here', dollars: 50, at: now },               // just now
    { kind: 'here', dollars: 0, at: now - YEAR },         // ignored
    { kind: 'here', dollars: 20, at: now + YEAR },        // a future date counts as today
  ];
  const v = keptValue(entries, now);
  near(v.kept, 170);
  near(v.worth, 110 + 50 + 20);
  const ahead = keptValue(entries, now, 1);
  near(ahead.worth, 121 + 55 + 22);
  assert.deepEqual(keptValue([], now), { kept: 0, worth: 0 });
});

test('weekly what-if: $25 a week for 10 years', () => {
  const w = weekly(25, 10);
  assert.equal(w.put, 13000);
  near(w.worth, 21758, 5);
  assert.ok(w.worth > w.put);
  assert.deepEqual(weekly(0, 10), { put: 0, worth: 0 });
  assert.deepEqual(weekly(25, 0), { put: 0, worth: 0 });
});

const now = Date.UTC(2026, 11, 1, 20);
const team = (id, sport, ml, extra = {}) => ({
  id, sport, start: now + 3600e3, status: 'pre',
  home: { abbr: 'H' + id }, away: { abbr: 'A' + id },
  odds: { ml: { home: ml[0], away: ml[1] }, spread: { line: -3 }, total: { line: 200 } }, ...extra,
});

test('win probability: no-vig moneyline, spread fallback, fights', () => {
  const p = winProb(team('1', 'nba', [-150, 130]));
  near(p.a + p.b, 1, 1e-9);
  assert.ok(p.b > p.a, 'the favorite at home is more likely');
  const even = winProb(team('2', 'nba', [-110, -110]));
  near(even.a, 0.5, 1e-9);
  const sp = winProb({ sport: 'nfl', home: {}, away: {}, odds: { spread: { line: -7 } } });
  assert.ok(sp.b > 0.7 && sp.b < 0.8, `home -7 in the NFL is a clear favorite (${sp.b})`);
  const fight = winProb({ sport: 'boxing', a: {}, b: {}, fight: { odds: { a: -220, b: 180 } } });
  assert.ok(fight.a > fight.b);
  assert.equal(winProb({ sport: 'nba', home: {}, away: {}, odds: {} }), null);
  assert.equal(winProb(null), null);
});

test('Game of the Day: NFL first, then the closest game', () => {
  const lopsided = team('a', 'nba', [-900, 600]);
  const close = team('b', 'nba', [-110, -110]);
  assert.equal(bestGame([lopsided, close], now).id, 'b');
  const nfl = team('c', 'nfl', [-300, 240]);
  assert.equal(bestGame([lopsided, close, nfl], now).id, 'c');
  // Games already over or underway lose to one still to start.
  const live = { ...team('d', 'nfl', [-110, -110]), status: 'in', start: now - 3600e3 };
  assert.equal(bestGame([live, close], now).id, 'b');
  assert.equal(bestGame([live], now).id, 'd');
  assert.equal(bestGame([], now), null);
});

test('Wallet chart range fits the lines instead of forcing zero in', () => {
  const r = range([1200, 1250, 1230]);
  assert.ok(r.lo > 1100 && r.lo < 1200, `low end sits near the data (${r.lo})`);
  assert.ok(r.hi > 1250 && r.hi < 1300);
  const flat = range([500, 500]);
  assert.ok(flat.hi - flat.lo >= 24, 'a flat week still gets some height');
  const neg = range([-300, 200]);
  assert.ok(neg.lo < -300 && neg.hi > 200);
  assert.equal(range([]), null);
});

test('the friend-graph share is something Firestore will store', async () => {
  const { peerPayload, peerSource } = await import('../js/ui/days.js');
  const { S } = await import('../js/ui/state.js');
  const t0 = Date.UTC(2026, 10, 28);
  const ledger = Array.from({ length: 400 }, (_, i) => ({ ts: t0 + i * 900e3, b: 360 + i * 0.37 }));
  const me = { name: 'Ram', wallet: { b: 500, t: t0, earned: 0, saveInt: 0, debtInt: 0 } }; // no tz or createdAt yet
  const p = peerPayload(me, ledger, t0 + 400 * 900e3);
  const bad = [];
  (function walk(v, path, inArray) {
    if (v === undefined) bad.push(`${path} is undefined`);
    else if (Array.isArray(v)) { if (inArray) bad.push(`${path} is a list inside a list`); v.forEach((x, i) => walk(x, `${path}[${i}]`, true)); }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, false);
  })(p, 'payload', false);
  assert.deepEqual(bad, []);
  assert.ok(p.pts.length <= 161 && p.pts.length > 100);
  // And it reads back as the other player's day.
  S.peer = p;
  const src = peerSource();
  assert.equal(src.name, 'Ram');
  assert.equal(src.pts.at(-1).ts, p.pts.at(-1).t);
  assert.equal(src.pts.at(-1).b, p.pts.at(-1).b);
  S.peer = null;
});
