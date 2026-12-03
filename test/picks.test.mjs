// The football study's file: Hourbook only shows what it can check, and never breaks without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPicks, picksFor, sameTeam, startPicks } from '../js/data/picks.js';

const file = (games) => ({ v: 2, league: 'nfl', games });
const KC_LA = {
  id: '2026_13_KC_LA', espn: '401873096', kickoff: '2026-12-04T01:15:00Z', home: 'LA', away: 'KC',
  moneyline: { p: 0.5217, pick: 'LA', flag: 'confident', line: -1.5, market: 0.4736, lean: 'LA' },
  spread: { p: 0.4996, pick: 'KC -1.5', flag: 'low', line: -1.5 },
  totals: { p: 0.5178, pick: 'over 42.5', flag: 'low', line: 42.5 },
  experts: [{ label: 'Recent form', p: 0.51, trust: 0.61, why: 'Win rate, last 5 games +0.40 -> LA' }],
};
const game = (home, away) => ({ id: 'nfl-401873096', sport: 'nfl', home: { abbr: home }, away: { abbr: away } });

test('reads a good file and maps it to Hourbook game ids', () => {
  const m = readPicks(file([KC_LA]));
  assert.equal(m.size, 1);
  const x = m.get('nfl-401873096');
  assert.equal(x.ml.p, 0.5217);
  assert.equal(x.ml.confident, true);
  assert.equal(x.why[0].label, 'Recent form');
});

test('refuses files and games it cannot trust', () => {
  assert.equal(readPicks(null), null);
  assert.equal(readPicks({ v: 1, league: 'nfl', games: [] }), null);
  assert.equal(readPicks({ v: 2, league: 'nba', games: [] }), null);
  assert.equal(readPicks('<html>'), null);
  const bad = [
    { ...KC_LA, espn: '../x' },
    { ...KC_LA, espn: '401873097', moneyline: { ...KC_LA.moneyline, p: 1.7 } },
    { ...KC_LA, espn: '401873098', home: '<b>' },
    { ...KC_LA, espn: '401873099', moneyline: null },
  ];
  assert.equal(readPicks(file(bad)).size, 0);
  const odd = readPicks(file([{ ...KC_LA, experts: [{ label: 'x'.repeat(500), why: 'y' }], spread: { p: 'a' } }])).get('nfl-401873096');
  assert.deepEqual(odd.why, [], 'over-long text is dropped');
  assert.equal(odd.spread, null, 'a broken spread is dropped, the rest stays');
});

test('team codes that differ between the study and ESPN still match', () => {
  assert.ok(sameTeam('LA', 'LAR'));
  assert.ok(sameTeam('WAS', 'WSH'));
  assert.ok(!sameTeam('LA', 'LAC'));
});

test('sides follow Hourbook home and away, and a mismatch shows nothing', () => {
  const m = readPicks(file([KC_LA]));
  const x = picksFor(game('LAR', 'KC'), m);
  assert.equal(x.fav, 'home');
  assert.equal(x.chance, 0.5217);
  assert.equal(x.market, 0.4736);
  assert.deepEqual([x.spread.side, x.spread.line], ['away', -1.5], 'KC -1.5');
  assert.deepEqual([x.totals.over, x.totals.line], [true, 42.5]);
  const flipped = picksFor(game('KC', 'LAR'), m);
  assert.equal(flipped.fav, 'away');
  assert.ok(Math.abs(flipped.chance - 0.5217) < 1e-9);
  assert.deepEqual([flipped.spread.side, flipped.spread.line], ['home', -1.5], 'still KC -1.5');
  assert.equal(picksFor(game('NYG', 'DAL'), m), null);
  assert.equal(picksFor({ id: 'nfl-1', home: { abbr: 'LA' }, away: { abbr: 'KC' } }, m), null);
});

test('a failed or bad download leaves the board as it was', async () => {
  const seen = [];
  const S = { picks: new Map() };
  const changed = (k) => seen.push(k);
  const fail = startPicks(S, changed, { fetchFn: async () => { throw new Error('offline'); }, every: 1e9 });
  await fail.load();
  fail.stop();
  assert.equal(S.picks.size, 0);
  const notFound = startPicks(S, changed, { fetchFn: async () => ({ ok: false, status: 404 }), every: 1e9 });
  await notFound.load();
  notFound.stop();
  assert.deepEqual(seen, []);
  const good = startPicks(S, changed, { fetchFn: async () => ({ ok: true, json: async () => file([KC_LA]) }), every: 1e9 });
  await new Promise((r) => setTimeout(r, 10));
  await good.load();
  good.stop();
  assert.equal(S.picks.size, 1);
  assert.deepEqual(seen, ['picks'], 'the same file twice redraws once');
  const junk = startPicks(S, changed, { fetchFn: async () => ({ ok: true, json: async () => ({ hello: 1 }) }), every: 1e9 });
  await new Promise((r) => setTimeout(r, 10));
  junk.stop();
  assert.equal(S.picks.size, 1, 'junk keeps the last good copy');
});
