// Football picks from hourbook-predict, a separate study that publishes one small file.
// Hourbook only reads it. If the file is missing, slow, or not what we expect, nothing shows
// and the board works exactly as before.
export const PICKS_URL = 'https://raw.githubusercontent.com/claude4820-bit/hourbook-predict/main/public/nfl.json';
const EVERY = 10 * 60e3;
const TIMEOUT = 8e3;

// The study uses nflverse team codes; ESPN (and so Hourbook) uses a few different ones.
const SAME = { LAR: 'LA', WSH: 'WAS', JAC: 'JAX', LVR: 'LV' };
export const sameTeam = (a, b) => !!a && !!b && (SAME[a] || a) === (SAME[b] || b);

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const prob = (x) => num(x) && x >= 0 && x <= 1;
const text = (x, n) => (typeof x === 'string' && x.length <= n ? x : null);
const TEAM = /^[A-Z]{2,4}$/;
const RESULT = new Set(['hit', 'miss', 'push']);

function side(o) {
  if (!o || !prob(o.p)) return null;
  return {
    p: o.p, confident: o.flag === 'confident', line: num(o.line) ? o.line : null,
    result: RESULT.has(o.result) ? o.result : null,
  };
}

/**
 * The file, checked piece by piece, as a Map of Hourbook game id -> picks. Anything odd is left
 * out. Returns null when the file as a whole isn't the kind we read.
 */
export function readPicks(j) {
  if (!j || j.v !== 2 || j.league !== 'nfl' || !Array.isArray(j.games)) return null;
  const out = new Map();
  for (const g of j.games.slice(0, 60)) {
    if (!g || typeof g.espn !== 'string' || !/^\d{6,12}$/.test(g.espn)) continue;
    if (!TEAM.test(g.home || '') || !TEAM.test(g.away || '')) continue;
    const ml = side(g.moneyline);
    if (!ml) continue;
    ml.market = prob(g.moneyline.market) ? g.moneyline.market : null;
    ml.kalshi = prob(g.moneyline.kalshi) ? g.moneyline.kalshi : null;
    const why = Array.isArray(g.experts) ? g.experts.slice(0, 3)
      .map((e) => ({ label: text(e?.label, 40), why: text(e?.why, 200), trust: num(e?.trust) ? e.trust : 0 }))
      .filter((e) => e.label && e.why) : [];
    out.set(`nfl-${g.espn}`, {
      home: g.home, away: g.away, ml, spread: side(g.spread), totals: side(g.totals), why,
      kickoff: Date.parse(g.kickoff) || null,
    });
  }
  return out;
}

/**
 * Picks for one game in Hourbook's terms: chance for each side, by Hourbook's own home and away.
 * Returns null when the study's teams don't match the game's (so a mix-up never shows).
 */
export function picksFor(g, map) {
  const x = map?.get?.(g?.id);
  if (!x || !g.home || !g.away) return null;
  const h = g.home.abbr, a = g.away.abbr;
  let flip = false;
  if (sameTeam(x.home, h) && sameTeam(x.away, a)) flip = false;
  else if (sameTeam(x.home, a) && sameTeam(x.away, h)) flip = true;
  else return null;
  const home = flip ? 1 - x.ml.p : x.ml.p;
  const mkt = x.ml.market == null ? null : (flip ? 1 - x.ml.market : x.ml.market);
  const kal = x.ml.kalshi == null ? null : (flip ? 1 - x.ml.kalshi : x.ml.kalshi);
  const fav = home >= 0.5 ? 'home' : 'away';
  // The spread line is the study's home team's expected margin; the home side gets minus that.
  const sp = x.spread && x.spread.line != null ? (() => {
    const homeCovers = flip ? 1 - x.spread.p : x.spread.p;
    const homeLine = flip ? x.spread.line : -x.spread.line;
    const s = homeCovers >= 0.5 ? 'home' : 'away';
    return { side: s, line: s === 'home' ? homeLine : -homeLine, p: Math.max(homeCovers, 1 - homeCovers), confident: x.spread.confident, result: x.spread.result };
  })() : null;
  const tot = x.totals && x.totals.line != null
    ? { over: x.totals.p >= 0.5, line: x.totals.line, p: Math.max(x.totals.p, 1 - x.totals.p), confident: x.totals.confident, result: x.totals.result }
    : null;
  return {
    fav, chance: fav === 'home' ? home : 1 - home, home,
    market: mkt, kalshi: kal, confident: x.ml.confident, result: x.ml.result,
    spread: sp, totals: tot, why: x.why,
  };
}

/** Fetch now and every 10 minutes while the page is open; keep the last good copy on any failure. */
export function startPicks(S, changed, { fetchFn = globalThis.fetch, url = PICKS_URL, every = EVERY } = {}) {
  if (typeof fetchFn !== 'function') return null;
  S.picks = S.picks || new Map();
  let busy = false;
  let last = '';
  async function load() {
    if (busy) return;
    busy = true;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = setTimeout(() => ctl?.abort(), TIMEOUT);
    try {
      const r = await fetchFn(url, ctl ? { signal: ctl.signal } : undefined);
      if (!r?.ok) return;
      const raw = await r.json();
      const next = readPicks(raw);
      if (!next) return;
      // Redraw only when the calls actually changed, so a refresh never interrupts anything.
      const sig = JSON.stringify(raw);
      if (sig === last) return;
      last = sig;
      S.picks = next;
      changed('picks');
    } catch { /* offline, blocked, or not published yet: show nothing new */ } finally {
      clearTimeout(t);
      busy = false;
    }
  }
  load();
  const timer = setInterval(load, every);
  return { load, stop: () => clearInterval(timer) };
}
