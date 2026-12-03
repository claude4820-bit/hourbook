// Neutral summaries: the Monday box score, the "while you were away" note,
// and the House meter. Plain numbers, no judgement words.
import { tToHours } from './wallet.js';

const sum = (xs, f) => xs.reduce((s, x) => s + (f(x) || 0), 0);

/**
 * bets: settled or open bets placed in the window.
 * plinko: { drops, staked, returned, best } for the window.
 * duels: settled duels for this player { won: bool }.
 * wallet/steady: { start, end } balances for the window.
 */
export function boxScore({ bets = [], plinko = {}, duels = [], wallet, steady, earned = 0 }) {
  const settled = bets.filter((b) => b.status && b.status !== 'open');
  const won = settled.filter((b) => b.status === 'won');
  const lost = settled.filter((b) => b.status === 'lost');
  const staked = sum(settled, (b) => b.stake) + (plinko.staked || 0);
  const returned = sum(settled, (b) => b.payout) + (plinko.returned || 0);
  const biggest = won.reduce((m, b) => (b.payout - b.stake > (m?.payout - m?.stake || 0) ? b : m), null);
  return {
    record: `${won.length}-${lost.length}${settled.length - won.length - lost.length ? `-${settled.length - won.length - lost.length}` : ''}`,
    bets: bets.length,
    parlays: bets.filter((b) => b.legs?.length > 1).length,
    drops: plinko.drops || 0,
    staked: Math.round(staked),
    returned: Math.round(returned),
    net: Math.round(returned - staked),
    bestHit: biggest ? { label: biggest.title || 'Bet', profit: Math.round(biggest.payout - biggest.stake) } : null,
    bestDrop: plinko.best || null,
    duels: `${duels.filter((d) => d.won).length}-${duels.filter((d) => !d.won).length}`,
    earned: Math.round(earned),
    earnedHours: tToHours(earned),
    balance: wallet ? { start: Math.round(wallet.start), end: Math.round(wallet.end) } : null,
    steadyGap: wallet && steady ? Math.round((steady.end - wallet.end) - (steady.start - wallet.start)) : null,
  };
}

/** House meter from running counters on the player doc. */
export function houseTake(stats = {}) {
  const staked = (stats.betStaked || 0) + (stats.plinkoStaked || 0) + (stats.casinoStaked || 0);
  const back = (stats.betReturned || 0) + (stats.plinkoReturned || 0) + (stats.casinoReturned || 0);
  return Math.round(staked - back);
}

/** "While you were away": what changed between two visits. */
export function awayNote({ before, after, settledBets = [] }) {
  const earned = Math.round((after.earned || 0) - (before.earned || 0));
  const won = settledBets.filter((b) => b.status === 'won').length;
  return {
    earned,
    hours: tToHours(earned),
    settled: settledBets.length,
    won,
    balance: Math.round(after.b),
  };
}
