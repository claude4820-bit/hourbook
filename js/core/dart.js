// Dart: a rival who bets as often as you, with the same stakes, on random
// picks from the same board. His record is the quiet benchmark.
import { marketsFor, toLeg } from './markets.js';
import { parlayDecimal } from './odds.js';

/** Build Dart's mirror of a slip. rand() returns [0, 1). */
export function dartFor(legs, games, nowMs, rand = Math.random) {
  const board = games.flatMap((g) => marketsFor(g, nowMs));
  if (board.length === 0) return null;
  const used = new Set();
  const out = [];
  for (const leg of legs) {
    const free = board.filter((o) => !used.has(o.gameId));
    if (free.length === 0) break;
    const same = free.filter((o) => o.sport === leg.sport && o.market === leg.market);
    const pool = same.length ? same : free;
    const pick = pool[Math.floor(rand() * pool.length)];
    used.add(pick.gameId);
    out.push(toLeg(pick));
  }
  if (out.length === 0) return null;
  const dec = out.length === 1 ? out[0].dec : parlayDecimal(out.map((l) => l.fair));
  return { legs: out, dec, status: 'open' };
}

/** Records from a list of bets: { you: {w,l}, dart: {w,l}, youNet, dartNet }. */
export function records(bets) {
  const r = { you: { w: 0, l: 0 }, dart: { w: 0, l: 0 }, youNet: 0, dartNet: 0 };
  for (const b of bets) {
    if (b.status === 'won') r.you.w++;
    if (b.status === 'lost') r.you.l++;
    if (b.status && b.status !== 'open') r.youNet += (b.payout || 0) - b.stake;
    const d = b.dart;
    if (d && d.status !== 'open') {
      if (d.status === 'won') r.dart.w++;
      if (d.status === 'lost') r.dart.l++;
      r.dartNet += (d.payout || 0) - b.stake;
    }
  }
  return r;
}

/** Current run of wins or losses among settled bets, newest first. */
export function streak(bets) {
  const settled = bets.filter((b) => b.status === 'won' || b.status === 'lost').sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0));
  if (!settled.length) return { kind: null, n: 0 };
  const kind = settled[0].status;
  let n = 0;
  for (const b of settled) { if (b.status !== kind) break; n++; }
  return { kind, n };
}

/** Bounce-back: average next stake after a loss vs after a win, as multiples of the one before. */
export function bounceBack(bets) {
  const s = [...bets].filter((b) => b.placedAt).sort((a, b) => a.placedAt - b.placedAt);
  const after = { lost: [], won: [] };
  for (let i = 1; i < s.length; i++) {
    const prev = s[i - 1];
    if ((prev.status === 'lost' || prev.status === 'won') && prev.settledAt && prev.settledAt < s[i].placedAt) {
      after[prev.status].push(s[i].stake / prev.stake);
    }
  }
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return { afterLoss: avg(after.lost), afterWin: avg(after.won), n: after.lost.length + after.won.length };
}
