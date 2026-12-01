// Turns a game from the feed into the outcomes a player can pick.
import { noVig, ourDecimal, LINE_DEC, fmtLine, fmtAmerican } from './odds.js';
import { ufcMarkets, boxingMarkets } from './fights.js';

export const TEAM_SPORTS = ['nfl', 'nba'];
export const FIGHT_SPORTS = ['ufc', 'boxing'];

function outcome(game, market, side, extra) {
  const line = extra.line;
  const key = [game.id, market, side, extra.method ?? '', line ?? ''].join('|');
  return { key, gameId: game.id, sport: game.sport, start: game.start, market, side, ...extra };
}

/** All open outcomes for a game. Returns [] when the game has started. */
export function marketsFor(game, nowMs = Date.now()) {
  if (!game || game.status !== 'pre' || !(game.start > nowMs)) return [];
  const out = [];
  if (TEAM_SPORTS.includes(game.sport)) {
    const o = game.odds || {};
    const H = game.home?.abbr || 'HOME', A = game.away?.abbr || 'AWAY';
    if (o.spread && Number.isFinite(o.spread.line)) {
      const hl = o.spread.line;
      out.push(outcome(game, 'spread', 'home', { line: hl, fair: 2, dec: LINE_DEC, label: `${H} ${fmtLine(hl)}` }));
      out.push(outcome(game, 'spread', 'away', { line: -hl, fair: 2, dec: LINE_DEC, label: `${A} ${fmtLine(-hl)}` }));
    }
    if (o.total && Number.isFinite(o.total.line)) {
      const t = o.total.line;
      out.push(outcome(game, 'total', 'over', { line: t, fair: 2, dec: LINE_DEC, label: `Over ${t}` }));
      out.push(outcome(game, 'total', 'under', { line: t, fair: 2, dec: LINE_DEC, label: `Under ${t}` }));
    }
    if (o.ml && o.ml.home != null && o.ml.away != null) {
      const p = noVig([o.ml.home, o.ml.away]);
      if (p) {
        const dh = ourDecimal(p[0]), da = ourDecimal(p[1]);
        if (dh) out.push(outcome(game, 'ml', 'home', { fair: 1 / p[0], dec: dh, label: `${H} to win` }));
        if (da) out.push(outcome(game, 'ml', 'away', { fair: 1 / p[1], dec: da, label: `${A} to win` }));
      }
    }
  } else if (FIGHT_SPORTS.includes(game.sport)) {
    const f = game.fight || {};
    const nA = game.a?.name || 'Fighter A', nB = game.b?.name || 'Fighter B';
    const p = f.odds && noVig([f.odds.a, f.odds.b]);
    if (p) {
      const da = ourDecimal(p[0]), db = ourDecimal(p[1]);
      if (da) out.push(outcome(game, 'fight_ml', 'a', { fair: 1 / p[0], dec: da, label: `${nA} to win` }));
      if (db) out.push(outcome(game, 'fight_ml', 'b', { fair: 1 / p[1], dec: db, label: `${nB} to win` }));
      if (game.sport === 'ufc') {
        const m = ufcMarkets(p[0], p[1], f.rounds || 3);
        const word = { ko: 'KO/TKO', sub: 'Submission', dec: 'Decision' };
        for (const x of m.method) if (x.dec) {
          out.push(outcome(game, 'method', x.side, { method: x.method, fair: x.fair, dec: x.dec, label: `${x.side === 'a' ? nA : nB} by ${word[x.method]}` }));
        }
        for (const x of m.round) if (x.dec) {
          out.push(outcome(game, 'round', String(x.pick), { fair: x.fair, dec: x.dec, label: x.pick === 'dist' ? 'Goes the distance' : `Ends in round ${x.pick}` }));
        }
      }
    }
    if (game.sport === 'boxing') {
      for (const x of boxingMarkets().distance) if (x.dec) {
        out.push(outcome(game, 'distance', x.pick, { fair: x.fair, dec: x.dec, label: x.pick === 'yes' ? 'Goes the distance' : 'Ends early' }));
      }
    }
  }
  return out;
}

/** A leg as stored on a bet, frozen at the moment it is placed. */
export function toLeg(o) {
  const { key, gameId, sport, start, market, side, method, line, fair, dec, label } = o;
  const leg = { key, gameId, sport, start, market, side, fair, dec, label };
  if (method != null) leg.method = method;
  if (line != null) leg.line = line;
  return leg;
}

export { fmtAmerican };
