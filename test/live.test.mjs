import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveState } from '../js/core/settle.js';
import { accrue, newWallet } from '../js/core/wallet.js';

const nba = (home, away) => ({ status: 'in', score: { home, away }, clock: 'Q3 4:12' });
const leg = (market, side, line) => ({ sport: 'nba', market, side, line });

test('sweat line reads the live score like the final grade would', () => {
  assert.deepEqual(liveState(leg('spread', 'home', -3.5), nba(60, 54)), { text: 'Covering by 2.5', tone: 'up' });
  assert.deepEqual(liveState(leg('spread', 'away', 3.5), nba(60, 54)), { text: 'Needs 2.5 more', tone: 'down' });
  assert.deepEqual(liveState(leg('ml', 'away'), nba(50, 50)), { text: 'Tied', tone: 'even' });
  assert.deepEqual(liveState(leg('total', 'over', 213.5), nba(100, 90)), { text: '190 so far, 23.5 to go', tone: 'even' });
  assert.deepEqual(liveState(leg('total', 'under', 213.5), nba(110, 110)), { text: 'Over by 6.5', tone: 'down' });
  assert.equal(liveState(leg('ml', 'home'), { status: 'pre' }), null);
  assert.deepEqual(liveState({ sport: 'ufc', market: 'fight_ml', side: 'a' }, { status: 'in', clock: 'R2' }), { text: 'R2', tone: 'even' });
});

test('chart lines carried forward match a fresh computation', async () => {
  const { series } = await import('../js/ui/chart.js');
  const tz = 'America/New_York';
  const created = Date.UTC(2026, 9, 1, 14);
  const to = created + 60 * 864e5;
  const ledger = [{ ts: created, b: 360 }, { ts: created + 20 * 864e5, b: -500 }, { ts: created + 41.3 * 864e5, b: 900 }];
  const pts = series(ledger, created, created + 30 * 864e5, to, tz, 40);
  for (const p of pts) {
    const steady = accrue(newWallet(created), p.t, tz).b;
    assert.ok(Math.abs(p.steady - steady) < 1e-6);
    const base = [...ledger].reverse().find((e) => e.ts <= p.t);
    const you = accrue({ ...newWallet(base.ts), b: base.b }, p.t, tz).b;
    assert.ok(Math.abs(p.you - you) < 1e-6);
  }
});
