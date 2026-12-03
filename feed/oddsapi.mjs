// The Odds API (fight winner lines only). One credit per sport per /odds call;
// /events is free, so we only buy odds when a fight is coming up.
// NFL and NBA lines come from ESPN and cost nothing.
export const FIGHT_KEYS = { ufc: 'mma_mixed_martial_arts', boxing: 'boxing_boxing' };
const BASE = 'https://api.the-odds-api.com/v4/sports';

export function eventsUrl(key, apiKey) { return `${BASE}/${key}/events?apiKey=${encodeURIComponent(apiKey)}`; }
export function oddsUrl(key, apiKey) {
  return `${BASE}/${key}/odds?apiKey=${encodeURIComponent(apiKey)}&regions=us&markets=h2h&oddsFormat=american&bookmakers=draftkings,fanduel,betmgm`;
}

const HOUR = 3600e3, DAY = 24 * HOUR;
/** Re-buy interval once a fight is within 12 hours. UFC cards matter most. */
export const NEAR_EVERY = { ufc: 3 * HOUR, boxing: 4 * HOUR };
export const RESERVE = 40;

/** Credits we may spend today so the month's allowance lasts until the 1st (UTC). Never more than 8. */
export function dailyCap(remaining, now) {
  const d = new Date(now);
  const daysLeft = Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now) / DAY));
  return Math.max(0, Math.min(8, Math.floor((remaining - RESERVE) / daysLeft)));
}

/**
 * Should this run buy fresh lines for one sport? Only when the next fight is within 36 hours:
 * twice a day until it's 12 hours out, then every 3 h (UFC) or 4 h (boxing), within today's cap.
 */
export function shouldBuy({ sport, now, next, lastBuy = 0, spent = 0, remaining = 500 }) {
  if (!next || next <= now || next - now > 36 * HOUR) return false;
  const every = next - now <= 12 * HOUR ? NEAR_EVERY[sport] : 12 * HOUR;
  if (now - lastBuy < every) return false;
  return remaining > RESERVE && spent < dailyCap(remaining, now);
}

export function norm(name = '') {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').trim().split(/\s+/);
}
const last = (name) => { const p = norm(name); return p[p.length - 1] || ''; };

/** Same pairing of fighters (any order), by last name. */
export function samePair(a1, b1, a2, b2) {
  const x = [last(a1), last(b1)].sort().join('|');
  const y = [last(a2), last(b2)].sort().join('|');
  return x === y && x !== '|';
}

/** Best h2h prices for one Odds API event: { [name]: american }. */
export function h2h(event) {
  const books = event?.bookmakers || [];
  const pref = ['draftkings', 'fanduel', 'betmgm'];
  const sorted = [...books].sort((x, y) => (pref.indexOf(x.key) + 99) % 99 - (pref.indexOf(y.key) + 99) % 99);
  for (const b of sorted) {
    const m = (b.markets || []).find((k) => k.key === 'h2h');
    if (m && m.outcomes?.length >= 2) {
      const map = {};
      for (const o of m.outcomes) if (o.name !== 'Draw') map[o.name] = o.price;
      if (Object.keys(map).length === 2) return map;
    }
  }
  return null;
}

/** Attach odds to UFC games from ESPN. Mutates and returns the games. */
export function attachFightOdds(games, oddsEvents) {
  for (const g of games) {
    // Only UFC fights have two named fighters; team games use home/away.
    if (g.sport !== 'ufc' || g.status !== 'pre' || !g.a?.name || !g.b?.name) continue;
    for (const ev of oddsEvents || []) {
      if (!samePair(g.a.name, g.b.name, ev.home_team, ev.away_team)) continue;
      const p = h2h(ev);
      if (!p) continue;
      const priceFor = (n) => { const k = Object.keys(p).find((x) => last(x) === last(n)); return k ? p[k] : null; };
      const a = priceFor(g.a.name), b = priceFor(g.b.name);
      if (a != null && b != null) g.fight.odds = { a, b, at: Date.now() };
    }
  }
  return games;
}

/** Boxing games come only from The Odds API. */
export function boxingGames(oddsEvents, nowMs) {
  const out = [];
  for (const ev of oddsEvents) {
    const start = Date.parse(ev.commence_time);
    const p = h2h(ev);
    const g = {
      id: `box-${ev.id}`,
      sport: 'boxing',
      start,
      status: start > nowMs ? 'pre' : 'in',
      a: { name: ev.home_team, short: ev.home_team },
      b: { name: ev.away_team, short: ev.away_team },
      fight: { rounds: null },
    };
    if (p && p[ev.home_team] != null && p[ev.away_team] != null) g.fight.odds = { a: p[ev.home_team], b: p[ev.away_team], at: nowMs };
    if (Number.isFinite(start)) out.push(g);
  }
  return out;
}
