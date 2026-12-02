// Pure planning for the settle step, so it can be tested without Firebase.
import { settleBet } from '../js/core/settle.js';

/** Given a bet and games, what should change? Returns null when nothing does. */
export function planSettle(bet, games, nowMs) {
  const change = {};
  if (bet.status === 'open') {
    const r = settleBet(bet, games, nowMs);
    if (r.status !== 'open') {
      Object.assign(change, { status: r.status, payout: r.payout, grades: r.grades, nearMiss: r.nearMiss, settledAt: nowMs });
    } else if (JSON.stringify(r.grades) !== JSON.stringify(bet.grades || [])) {
      change.grades = r.grades; // live leg-by-leg progress for parlays
    }
  }
  if (bet.dart && bet.dart.status === 'open') {
    const d = settleBet({ ...bet.dart, stake: bet.stake, placedAt: bet.placedAt }, games, nowMs);
    if (d.status !== 'open') change.dart = { ...bet.dart, status: d.status, payout: d.payout, grades: d.grades };
  }
  return Object.keys(change).length ? change : null;
}

/** Games referenced by a set of bets (main and Dart legs). */
export function gameIdsOf(bets) {
  const s = new Set();
  for (const b of bets) {
    for (const l of b.legs || []) s.add(l.gameId);
    for (const l of b.dart?.legs || []) s.add(l.gameId);
  }
  return [...s];
}

/** Pick up to five of today's games for Free 5: the evening's spread, then a fight main event. */
export function pickFree5(games, dayStart, dayEnd) {
  const pre = games.filter((g) => g.status === 'pre' && g.start >= dayStart && g.start < dayEnd);
  const team = pre.filter((g) => (g.sport === 'nfl' || g.sport === 'nba') && g.odds?.spread);
  const fights = pre.filter((g) => (g.sport === 'ufc' || g.sport === 'boxing') && g.fight?.odds).sort((a, b) => b.order - a.order);
  team.sort((a, b) => (a.sport === 'nfl' ? -1 : 0) - (b.sport === 'nfl' ? -1 : 0) || Math.abs(a.odds.spread.line) - Math.abs(b.odds.spread.line));
  const out = [...team.slice(0, fights.length ? 4 : 5), ...fights.slice(0, 1)];
  return out.slice(0, 5).map((g) => g.id);
}
