import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTeamScoreboard, parseUfcScoreboard, mapStatus, methodFromDetails } from '../feed/espn.mjs';
import { attachFightOdds, boxingGames, samePair, h2h } from '../feed/oddsapi.mjs';
import { marketsFor } from '../js/core/markets.js';
import { settleBet } from '../js/core/settle.js';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

test('NBA scoreboard: both odds shapes, statuses, colours', () => {
  const g = parseTeamScoreboard(fx('nba.json'), 'nba');
  assert.equal(g.length, 3);
  assert.deepEqual(g[0].odds.ml, { home: -155, away: 131 });
  assert.equal(g[0].odds.spread.line, -3.5);
  assert.equal(g[0].odds.total.line, 213.5);
  assert.equal(g[0].home.color, '#008ca8');
  assert.equal(g[0].status, 'pre');
  assert.equal(g[1].status, 'final');
  assert.deepEqual(g[1].score, { home: 118, away: 112 });
  assert.equal(g[2].status, 'postponed');
  assert.deepEqual(g[2].odds.ml, { home: 120, away: -140 });
  assert.equal(g[2].odds.spread.line, 2.5);
  const now = g[0].start - 3600e3;
  assert.equal(marketsFor(g[0], now).length, 6);
});

test('UFC: winner, method from details, rounds, order', () => {
  const g = parseUfcScoreboard(fx('ufc.json'));
  assert.equal(g.length, 3);
  assert.deepEqual(g[0].fight.result, { winner: 'b', method: 'dec', round: 3 });
  assert.deepEqual(g[1].fight.result, { winner: 'b', method: 'ko', round: 2 });
  assert.equal(g[1].fight.rounds, 5);
  assert.equal(g[2].a.name, 'Anvarbek Daniyalbekov'); // order 1 first
  assert.equal(methodFromDetails([{ type: { text: 'Unofficial Winner Submission' } }]), 'sub');
  assert.equal(mapStatus({ name: 'STATUS_HALFTIME', state: 'in' }), 'in');
});

test('fight odds attach by last name, accents ignored', () => {
  const g = parseUfcScoreboard(fx('ufc.json'));
  const pre = g[2];
  const events = [{ id: 'x', commence_time: '2026-12-05T20:00:00Z', home_team: 'Robert Bryczek', away_team: 'Anvarbek Daniyalbekov', bookmakers: [
    { key: 'betmgm', markets: [{ key: 'h2h', outcomes: [{ name: 'Robert Bryczek', price: 150 }, { name: 'Anvarbek Daniyalbekov', price: -180 }] }] },
    { key: 'draftkings', markets: [{ key: 'h2h', outcomes: [{ name: 'Robert Bryczek', price: 160 }, { name: 'Anvarbek Daniyalbekov', price: -190 }] }] }] }];
  attachFightOdds(g, events);
  assert.equal(pre.fight.odds.a, -190);
  assert.equal(pre.fight.odds.b, 160);
  assert.ok(samePair('Jiří Procházka', 'Navajo Stirling', 'Navajo Stirling', 'Jiri Prochazka'));
  assert.equal(h2h({ bookmakers: [] }), null);
  const box = boxingGames(events, Date.parse('2026-12-01T00:00Z'));
  assert.equal(box[0].sport, 'boxing');
});

test('a real-shaped final settles a bet placed on the pre-game lines', () => {
  const [pre] = parseTeamScoreboard(fx('nba.json'), 'nba');
  const now = pre.start - 3600e3;
  const leg = marketsFor(pre, now).find((o) => o.market === 'spread' && o.side === 'home');
  const bet = { stake: 70, placedAt: now, legs: [leg], dec: leg.dec };
  const fin = { ...pre, status: 'final', score: { home: 110, away: 104 } };
  const r = settleBet(bet, { [pre.id]: fin }, now + 4 * 3600e3);
  assert.equal(r.status, 'won');
  assert.equal(r.payout, 120);
});
