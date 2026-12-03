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

test('fight odds skip team games instead of crashing the feed', () => {
  const team = { id: 'nba-1', sport: 'nba', status: 'pre', home: { name: 'A' }, away: { name: 'B' } };
  const fight = parseUfcScoreboard(fx('ufc.json'))[2];
  const events = [{ id: 'x', commence_time: '2026-12-05T20:00:00Z', home_team: 'Robert Bryczek', away_team: 'Anvarbek Daniyalbekov', bookmakers: [
    { key: 'draftkings', markets: [{ key: 'h2h', outcomes: [{ name: 'Robert Bryczek', price: 160 }, { name: 'Anvarbek Daniyalbekov', price: -190 }] }] }] }];
  assert.doesNotThrow(() => attachFightOdds([team, fight], events));
  assert.equal(team.fight, undefined);
  assert.equal(fight.fight.odds.a, -190);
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

test('odds credits: only near fights, paced to last the month', async () => {
  const { shouldBuy, dailyCap } = await import('../feed/oddsapi.mjs');
  const H = 3600e3, D = 24 * H;
  const now = Date.UTC(2026, 11, 2, 12);
  assert.equal(shouldBuy({ sport: 'ufc', now, next: now + 3 * D }), false, 'nothing within 36h');
  assert.equal(shouldBuy({ sport: 'ufc', now, next: now + 30 * H }), true);
  assert.equal(shouldBuy({ sport: 'ufc', now, next: now + 30 * H, lastBuy: now - 6 * H }), false, 'twice a day when far');
  assert.equal(shouldBuy({ sport: 'ufc', now, next: now + 5 * H, lastBuy: now - 3 * H }), true, 'every 3h when near');
  assert.equal(shouldBuy({ sport: 'boxing', now, next: now + 5 * H, lastBuy: now - 3 * H }), false, 'boxing every 4h');
  assert.equal(shouldBuy({ sport: 'ufc', now, next: now + 5 * H, remaining: 39 }), false, 'keeps a reserve');
  assert.equal(dailyCap(500, now), 8);
  assert.equal(dailyCap(100, Date.UTC(2026, 11, 2)), 2);

  // A month of runs every 20 minutes. Busy month: a UFC card every Saturday (12 bouts, 6 PM to midnight ET)
  // and boxing on three nights a week. Worst month: fights for both, every night.
  const simulate = (fightNight) => {
    let remaining = 500, used = 0, spent = {}, last = { ufc: 0, boxing: 0 };
    const start = Date.UTC(2026, 11, 1, 5);
    for (let t = start; t < start + 31 * D; t += 20 * 60e3) {
      const day = new Date(t).toISOString().slice(0, 10);
      for (const sport of ['ufc', 'boxing']) {
        let next = null;
        for (let k = -1; k <= 2 && !next; k++) {
          const night = start + (Math.floor((t - start) / D) + k) * D;
          if (!fightNight(sport, new Date(night).getUTCDay())) continue;
          for (let b = 0; b < (sport === 'ufc' ? 12 : 3); b++) { const ft = night + 18 * H + b * 30 * 60e3 + 5 * H; if (ft > t) { next = ft; break; } }
        }
        if (shouldBuy({ sport, now: t, next, lastBuy: last[sport], spent: spent[day] || 0, remaining })) {
          last[sport] = t; spent[day] = (spent[day] || 0) + 1; remaining--; used++;
        }
      }
    }
    return used;
  };
  const busy = simulate((s, wd) => (s === 'ufc' ? wd === 6 : [4, 5, 6].includes(wd)));
  const worst = simulate(() => true);
  console.log(`# odds credits per month: busy ${busy}, worst ${worst}`);
  assert.ok(busy < 150, `busy month ${busy}`);
  assert.ok(worst <= 8 * 32, `worst month ${worst}`); // the run spans 32 UTC days
});
