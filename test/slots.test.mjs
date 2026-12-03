import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as SL from '../js/core/slots.js';
import { seeded } from '../js/core/rng.js';

test('every machine returns between 92% and 96%, worked out exactly from its reels', () => {
  const fruit = SL.classicRtp(SL.MACHINES.fruit);
  const comet = SL.classicRtp(SL.MACHINES.comet);
  const vault = SL.classicRtp(SL.MACHINES.vault);
  const coral = SL.coralRtp().rtp;
  for (const [id, r] of Object.entries({ fruit, comet, coral })) {
    assert.ok(r >= 0.92 && r <= 0.96, `${id} ${r}`);
    assert.ok(Math.abs(r - SL.MACHINES[id].rtp) < 0.0005, `${id} paytable shows ${SL.MACHINES[id].rtp}, exact ${r}`);
  }
  // Vault Rush: the base game plus the 3% of every bet that goes into the shared jackpot.
  assert.ok(Math.abs(vault - SL.MACHINES.vault.rtp) < 0.0005, `vault base ${vault}`);
  const total = vault + SL.JACKPOT.contribution;
  assert.ok(total >= 0.92 && total <= 0.96, `vault with jackpot ${total}`);
});

test('Coral Coast: the line return matches a direct count over the reel symbols', () => {
  const m = SL.MACHINES.coral;
  assert.ok(!m.reels[0].includes('W') && !m.reels[4].includes('W'), 'wilds only on reels 2 to 4');
  // Reel 1 has no wild, so a line's symbol is always reel 1's; the rest follows in closed form.
  const P = m.reels.map((r) => { const f = {}; for (const s of r) f[s] = (f[s] || 0) + 1 / r.length; return f; });
  let line = 0;
  for (const sym of Object.keys(P[0])) {
    let p = P[0][sym];
    for (let n = 2; n <= 5; n++) {
      p *= (P[n - 1][sym] || 0) + (P[n - 1].W || 0);
      const stop = n < 5 ? 1 - (P[n][sym] || 0) - (P[n].W || 0) : 1;
      if (n >= 3) line += p * stop * (SL.coralLine([sym, ...Array(n - 1).fill(sym), ...Array(5 - n).fill('X')])?.mult || 0);
    }
  }
  assert.ok(Math.abs(line - SL.coralRtp().line) < 1e-9, `${line} vs ${SL.coralRtp().line}`);
});

test('Coral Coast: a reel never shows two Pearl Chests at once', () => {
  for (const r of SL.MACHINES.coral.reels) {
    for (let i = 0; i < r.length; i++) {
      const win = [0, 1, 2].map((k) => r[(i + k) % r.length]);
      assert.ok(win.filter((s) => s === 'S').length <= 1);
    }
    assert.equal(r.filter((s) => s === 'S').length, 1);
  }
});

test('Coral Coast: wilds stand in, pay left to right, and never stand in for the chest', () => {
  assert.deepEqual(SL.coralLine(['OC', 'W', 'OC', 'W', 'OC']), { sym: 'OC', n: 5, mult: 500 });
  assert.deepEqual(SL.coralLine(['CR', 'CR', 'W', 'K', 'CR']), { sym: 'CR', n: 3, mult: 10 });
  assert.equal(SL.coralLine(['K', 'Q', 'K', 'K', 'K']), null, 'must start on reel 1');
  assert.equal(SL.coralLine(['S', 'W', 'S', 'S', 'S']), null, 'chests pay anywhere, not on lines');
  assert.equal(SL.LINES.length, 20);
  assert.equal(new Set(SL.LINES.map((l) => l.join())).size, 20, 'every line is different');
  assert.ok(SL.LINES.every((l) => l.length === 5 && l.every((r) => r >= 0 && r <= 2)));
});

test('Coral Coast: three chests start free spins, and the payout adds up', () => {
  const u = seeded(11);
  let seen = 0;
  for (let i = 0; i < 4000 && seen < 5; i++) {
    const r = SL.spin('coral', 20, u);
    const base = r.lines.reduce((s, l) => s + l.mult, 0) + [0, 0, 0, 2, 10, 50][r.scatters] * 20;
    if (r.scatters >= 3) {
      seen++;
      assert.ok(r.free.length >= 10, 'at least ten free spins');
    } else assert.equal(r.free.length, 0);
    const free = r.free.reduce((s, f) => s + f.win, 0);
    assert.ok(Math.abs(r.payout - (base + free)) < 0.05 * (1 + r.free.length), `payout ${r.payout} vs ${base + free}`);
  }
  assert.ok(seen >= 1, 'free spins came up');
});

test('Comet Dial: the dial spins only on a comet at the third reel', () => {
  const u = seeded(5);
  let dials = 0;
  for (let i = 0; i < 5000; i++) {
    const r = SL.spin('comet', 1, u);
    if (r.line[2] === 'CO') {
      dials++;
      assert.ok(SL.DIAL.includes(r.dial.mult));
      assert.equal(r.payout, r.dial.mult);
    } else assert.equal(r.dial, undefined);
  }
  assert.ok(dials > 50 && dials < 300, `dials ${dials}`);
});

test('Vault Rush: three vaults win the jackpot, shared by bet size', () => {
  const u = seeded(3);
  let jackpots = 0;
  for (let i = 0; i < 20000; i++) {
    const r = SL.spin('vault', 5, u);
    assert.equal(r.contribution, 0.15);
    assert.equal(r.share, 0.2);
    if (r.jackpot) { jackpots++; assert.deepEqual(r.line, ['VA', 'VA', 'VA']); assert.equal(r.payout, 0); }
  }
  assert.ok(jackpots >= 5 && jackpots <= 50, `jackpots ${jackpots}`);
  assert.equal(SL.spin('vault', 25, u).share, 1);
  assert.ok(Math.abs(SL.vaultHitChance() - 8 / 19 ** 3) < 1e-12);
});

test('simulated spins land near the exact returns', () => {
  for (const [id, exact, tol] of [['fruit', 0.951, 0.03], ['comet', 0.952, 0.07], ['vault', 0.92, 0.03], ['coral', 0.951, 0.08]]) {
    const u = seeded(99);
    let back = 0;
    const n = 60000;
    for (let i = 0; i < n; i++) back += SL.spin(id, 1, u).payout;
    assert.ok(Math.abs(back / n - exact) < tol, `${id} ${back / n}`);
  }
});

test('spins are fair: every stop comes up about as often', () => {
  const u = seeded(21);
  const m = SL.MACHINES.fruit;
  const counts = new Array(m.reels[0].length).fill(0);
  const n = 52000;
  for (let i = 0; i < n; i++) counts[SL.spin('fruit', 1, u).stops[0]]++;
  const want = n / counts.length;
  assert.ok(counts.every((c) => Math.abs(c - want) < want * 0.12), counts.join());
  assert.throws(() => SL.spin('nope', 1, u));
  assert.throws(() => SL.spin('fruit', 0, u));
});
