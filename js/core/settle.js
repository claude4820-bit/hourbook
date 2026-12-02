// Grades legs and settles bets from final results. Pure and idempotent:
// the same bet and games always give the same answer.
import { parlayDecimal } from './odds.js';

export const POSTPONE_WAIT = 48 * 3600e3;

/** 'win' | 'loss' | 'push' | 'void' | 'pending' */
export function gradeLeg(leg, game, placedAt, nowMs) {
  if (!game) return 'pending';
  // A bet placed after the real start never counts (start moved earlier).
  if (Number.isFinite(game.start) && placedAt >= game.start && game.status !== 'pre') return 'void';
  if (game.status === 'canceled') return 'void';
  if (game.status === 'postponed') return nowMs - leg.start > POSTPONE_WAIT ? 'void' : 'pending';
  if (game.status === 'pre' && game.start - leg.start > POSTPONE_WAIT) return 'void'; // moved 2+ days
  if (game.status !== 'final') return 'pending';

  if (leg.sport === 'nfl' || leg.sport === 'nba') {
    const s = game.score || {};
    const h = Number(s.home), a = Number(s.away);
    if (!Number.isFinite(h) || !Number.isFinite(a)) return 'pending';
    const mine = leg.side === 'home' ? h - a : a - h;
    if (leg.market === 'ml') return mine > 0 ? 'win' : mine < 0 ? 'loss' : 'push';
    if (leg.market === 'spread') {
      const x = mine + leg.line;
      return x > 0 ? 'win' : x < 0 ? 'loss' : 'push';
    }
    if (leg.market === 'total') {
      const x = h + a - leg.line;
      if (x === 0) return 'push';
      return (x > 0) === (leg.side === 'over') ? 'win' : 'loss';
    }
    return 'void';
  }

  const r = game.fight?.result;
  if (!r) return 'pending';
  if (r.method === 'nc') return 'void';
  if (r.method === 'draw' || !r.winner) return 'push';
  const method = r.method === 'dq' ? 'ko' : r.method;
  if (leg.market === 'fight_ml') return r.winner === leg.side ? 'win' : 'loss';
  if (!method) return 'void'; // winner known, method unknown: method/round bets refund
  switch (leg.market) {
    case 'method': return r.winner === leg.side && method === leg.method ? 'win' : 'loss';
    case 'round':
      if (leg.side === 'dist') return method === 'dec' ? 'win' : 'loss';
      return method !== 'dec' && Number(r.round) === Number(leg.side) ? 'win' : 'loss';
    case 'distance': return (method === 'dec') === (leg.side === 'yes') ? 'win' : 'loss';
    default: return 'void';
  }
}

const round2 = (x) => Math.round(x * 100) / 100;

/**
 * Settle a bet. Returns { status, payout, grades, nearMiss }.
 * status: 'open' | 'won' | 'lost' | 'push' | 'void'
 */
export function settleBet(bet, gamesById, nowMs) {
  const grades = bet.legs.map((l) => gradeLeg(l, gamesById[l.gameId], bet.placedAt, nowMs));
  const losses = grades.filter((g) => g === 'loss').length;
  const pending = grades.filter((g) => g === 'pending').length;
  const wins = bet.legs.filter((_, i) => grades[i] === 'win');
  if (losses > 0) {
    const nearMiss = bet.legs.length >= 3 && losses === 1 && pending === 0;
    return { status: 'lost', payout: 0, grades, nearMiss };
  }
  if (pending > 0) return { status: 'open', payout: 0, grades, nearMiss: false };
  if (wins.length === 0) {
    const allVoid = grades.every((g) => g === 'void');
    return { status: allVoid ? 'void' : 'push', payout: bet.stake, grades, nearMiss: false };
  }
  let dec;
  if (bet.legs.length === 1) dec = bet.legs[0].dec;
  else if (wins.length === bet.legs.length) dec = bet.dec;
  else dec = parlayDecimal(wins.map((l) => l.fair), bet.boosted && wins.length >= 2);
  return { status: 'won', payout: round2(bet.stake * dec), grades, nearMiss: false };
}

/** Checks a slip before it is placed. Returns an error string or null. */
export function checkSlip(legs, nowMs) {
  if (legs.length === 0) return 'Pick at least one.';
  const games = new Set();
  for (const l of legs) {
    if (!(l.start > nowMs)) return 'One of these has already started.';
    if (games.has(l.gameId)) return 'One pick per game in a parlay.';
    games.add(l.gameId);
  }
  return null;
}

/**
 * How a leg is doing while its game is on, for the sweat line on open bets.
 * Returns { text, tone: 'up' | 'down' | 'even' } or null when there's nothing to say yet.
 */
export function liveState(leg, game) {
  if (!game || game.status !== 'in') return null;
  if (leg.sport === 'nfl' || leg.sport === 'nba') {
    const s = game.score || {};
    const h = Number(s.home), a = Number(s.away);
    if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
    const mine = leg.side === 'home' ? h - a : a - h;
    const n = (x) => String(Math.abs(x)).replace(/\.0$/, '');
    if (leg.market === 'ml') return mine > 0 ? { text: `Up ${n(mine)}`, tone: 'up' } : mine < 0 ? { text: `Down ${n(mine)}`, tone: 'down' } : { text: 'Tied', tone: 'even' };
    if (leg.market === 'spread') {
      const x = mine + leg.line;
      return x > 0 ? { text: `Covering by ${n(x)}`, tone: 'up' } : x < 0 ? { text: `Needs ${n(x)} more`, tone: 'down' } : { text: 'On the number', tone: 'even' };
    }
    if (leg.market === 'total') {
      const left = leg.line - (h + a);
      if (leg.side === 'over') return left < 0 ? { text: `Over by ${n(left)}`, tone: 'up' } : { text: `${h + a} so far, ${n(left)} to go`, tone: 'even' };
      return left > 0 ? { text: `${h + a} so far, ${n(left)} to spare`, tone: 'even' } : { text: `Over by ${n(left)}`, tone: 'down' };
    }
    return null;
  }
  return game.clock ? { text: game.clock, tone: 'even' } : { text: 'Fight is on', tone: 'even' };
}
