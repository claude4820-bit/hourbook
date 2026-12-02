// Demo store: everything in this browser, with made-up games that start and
// finish within minutes, and a stand-in Ram who accepts duels. Same interface
// as firebase.js, so every screen can be tried before any account exists.
import { newWallet, applyDelta } from '../core/wallet.js';
import { settleBet } from '../core/settle.js';
import { localDateKey, HOUR } from '../core/time.js';
import { noVig } from '../core/odds.js';

const KEY = 'hourbook-demo-v1';
const RAM = { uid: 'ram', name: 'Ram' };
const ME = 'me';

const TEAMS = {
  nba: [['NYK', 'Knicks', '#006bb6'], ['BKN', 'Nets', '#777d84'], ['BOS', 'Celtics', '#007a33'], ['LAL', 'Lakers', '#552583'],
    ['MIA', 'Heat', '#98002e'], ['GSW', 'Warriors', '#1d428a'], ['PHI', '76ers', '#006bb6'], ['MIL', 'Bucks', '#00471b']],
  nfl: [['NYG', 'Giants', '#0b2265'], ['DAL', 'Cowboys', '#869397'], ['PHI', 'Eagles', '#004c54'], ['KC', 'Chiefs', '#e31837']],
};
const FIGHTERS = [['Marcus Vale', 'Dario Kesh'], ['Tomas Rook', 'Eli Brandt'], ['Ike Moreno', 'Sam Okafor'], ['Rey Duarte', 'Kofi Mensah']];

function rnd(seed) { let x = seed >>> 0; return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

function makeGames(now) {
  const r = rnd(Math.floor(now / HOUR));
  const games = [];
  const ml = (spread) => {
    const p = 1 / (1 + Math.exp(spread / 5.5)); // home win prob from home line
    const am = (q) => (q >= 0.5 ? -Math.round((q / (1 - q)) * 100 * 1.04) : Math.round(((1 - q) / q) * 100 / 1.04));
    return { home: am(p), away: am(1 - p) };
  };
  const team = ([abbr, short, color]) => ({ abbr, name: short, short, color, alt: null, record: null });
  const add = (sport, i, a, h, startMin, len) => {
    const spread = Math.round((r() * 14 - 7) * 2) / 2 || -1.5;
    const total = sport === 'nba' ? 212 + Math.round(r() * 24) + 0.5 : 41 + Math.round(r() * 8) + 0.5;
    games.push({
      id: `demo-${sport}-${i}`, sport, start: now + startMin * 60e3, len: len * 60e3, status: 'pre',
      home: team(h), away: team(a), name: `${a[0]} @ ${h[0]}`,
      odds: { provider: 'demo', ml: ml(spread), spread: { line: spread }, total: { line: total } },
    });
  };
  const nba = TEAMS.nba, nfl = TEAMS.nfl;
  add('nba', 1, nba[0], nba[1], 2, 4);
  add('nba', 2, nba[2], nba[3], 5, 5);
  add('nba', 3, nba[4], nba[5], 95, 150);
  add('nba', 4, nba[6], nba[7], 125, 150);
  add('nfl', 1, nfl[0], nfl[1], 4, 6);
  add('nfl', 2, nfl[2], nfl[3], 180, 200);
  FIGHTERS.forEach(([a, b], i) => {
    const fav = r() < 0.5;
    const odds = fav ? { a: -(140 + Math.round(r() * 160)), b: 120 + Math.round(r() * 140) } : { a: 110 + Math.round(r() * 150), b: -(130 + Math.round(r() * 150)) };
    games.push({ id: `demo-ufc-${i}`, sport: 'ufc', start: now + (3 + i * 3) * 60e3, len: 3 * 60e3, status: 'pre', order: i, main: i === FIGHTERS.length - 1,
      event: 'Fight Night (demo)', a: { name: a, short: a }, b: { name: b, short: b }, fight: { rounds: i === 3 ? 5 : 3, odds } });
  });
  games.push({ id: 'demo-box-1', sport: 'boxing', start: now + 8 * 60e3, len: 4 * 60e3, status: 'pre', a: { name: 'Leo Grant', short: 'Grant' }, b: { name: 'Nico Ferro', short: 'Ferro' }, fight: { odds: { a: -220, b: 180 } } });
  return games;
}

function finish(g, r) {
  if (g.sport === 'nba' || g.sport === 'nfl') {
    const base = g.sport === 'nba' ? g.odds.total.line / 2 : g.odds.total.line / 2;
    const sd = g.sport === 'nba' ? 11 : 9;
    const margin = Math.round(-g.odds.spread.line + (r() + r() + r() - 1.5) * sd);
    const tot = Math.round(base * 2 + (r() + r() + r() - 1.5) * sd);
    const home = Math.max(0, Math.round((tot + margin) / 2)), away = Math.max(0, tot - home);
    return { ...g, status: 'final', score: { home, away }, clock: 'Final' };
  }
  const pa = noVig([g.fight.odds.a, g.fight.odds.b])?.[0] ?? 0.5;
  const winner = r() < pa ? 'a' : 'b';
  const x = r();
  const method = g.sport === 'boxing' ? (x < 0.45 ? 'dec' : 'ko') : x < 0.33 ? 'ko' : x < 0.53 ? 'sub' : 'dec';
  const rounds = g.fight.rounds || 12;
  const round = method === 'dec' ? rounds : 1 + Math.floor(r() * rounds);
  return { ...g, status: 'final', fight: { ...g.fight, result: { winner, method, round } }, clock: 'Final' };
}

export function createDemoStore() {
  let S, changed;
  const r = rnd(Date.now());
  let data = null;

  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} }
  function load() {
    try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { data = null; }
    const now = Date.now();
    if (!data) {
      data = {
        me: { uid: ME, name: 'You', role: 'player', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, createdAt: now - 6 * 24 * HOUR,
          lastSeen: now - 5 * HOUR, wallet: { ...newWallet(now - 6 * 24 * HOUR) }, stats: {}, settings: { wage: 15, sharing: false, pin: null } },
        bets: [], ledger: [{ ts: now - 6 * 24 * HOUR, kind: 'start', delta: 360, b: 360 }], duels: [], priv: [], free5: {}, games: [], gamesAt: 0,
      };
    }
    if (now - data.gamesAt > 30 * 60e3 || !data.games.some((g) => g.status === 'pre')) {
      data.games = [...data.games.filter((g) => g.status !== 'pre' && now - g.start < 12 * HOUR), ...makeGames(now)];
      data.gamesAt = now;
    }
  }

  function publish(keys) { Object.assign(S, { me: data.me, bets: data.bets, ledger: data.ledger, duels: data.duels, priv: data.priv }); for (const k of keys) changed(k); }

  function credit(delta, kind, extra = {}) {
    const now = Date.now();
    data.me.wallet = applyDelta(data.me.wallet, delta, now, data.me.tz);
    data.ledger.push({ ts: now, kind, delta, b: data.me.wallet.b, ...extra });
  }

  function tick() {
    const now = Date.now();
    let dirty = false;
    data.games = data.games.map((g) => {
      if (g.status === 'pre' && now >= g.start) { dirty = true; return { ...g, status: 'in', clock: 'Live', score: g.home ? { home: 0, away: 0 } : undefined }; }
      if (g.status === 'in' && now >= g.start + g.len) { dirty = true; return finish(g, r); }
      if (g.status === 'in' && g.score && r() < 0.5) { dirty = true; return { ...g, score: { home: g.score.home + Math.round(r() * 3), away: g.score.away + Math.round(r() * 3) } }; }
      return g;
    });
    const games = Object.fromEntries(data.games.map((g) => [g.id, g]));
    for (const b of data.bets) {
      if (b.status === 'open') {
        const res = settleBet(b, games, now);
        b.grades = res.grades;
        if (res.status !== 'open') {
          Object.assign(b, { status: res.status, payout: res.payout, nearMiss: res.nearMiss, settledAt: now });
          data.me.stats.betReturned = (data.me.stats.betReturned || 0) + res.payout;
          credit(res.payout, 'settle', { betId: b.id, status: res.status });
          dirty = true;
        }
      }
      if (b.dart && b.dart.status === 'open') {
        const d = settleBet({ ...b.dart, stake: b.stake, placedAt: b.placedAt }, games, now);
        if (d.status !== 'open') { b.dart = { ...b.dart, status: d.status, payout: d.payout }; dirty = true; }
      }
    }
    // stand-in Ram
    for (const d of data.duels) {
      if (d.status === 'open' && d.by.uid === ME && now - d.createdAt > 3000) { d.status = 'live'; d.to = RAM; dirty = true; }
      if (d.status === 'live' && d.claims[ME] && !d.claims.ram) {
        d.claims.ram = d.claims[ME];
        d.status = 'done'; d.winner = d.claims[ME]; d.endedAt = now; dirty = true;
      }
    }
    if (dirty) { save(); S.games = new Map(data.games.map((g) => [g.id, g])); publish(['games', 'bets', 'me', 'ledger', 'duels']); }
  }

  const later = (fn) => new Promise((res, rej) => setTimeout(() => { try { res(fn()); } catch (e) { rej(e); } }, 120));

  return {
    kind: 'demo',
    start(state, onChange) {
      S = state; changed = onChange;
      load();
      S.prevSeen = data.me.lastSeen;
      data.me.lastSeen = Date.now();
      Object.assign(S, { auth: 'in', uid: ME, role: 'player', games: new Map(data.games.map((g) => [g.id, g])) });
      publish(['auth', 'me', 'bets', 'ledger', 'duels', 'priv', 'games']);
      setInterval(tick, 2000);
      save();
    },
    signIn: async () => {},
    signOut: async () => { localStorage.removeItem(KEY); location.reload(); },
    watchGames() { S.games = new Map(data.games.map((g) => [g.id, g])); changed('games'); },
    watchFree5(day) {
      if (!data.free5[day]) {
        const ids = data.games.filter((g) => g.status === 'pre' && g.home).slice(0, 4).map((g) => g.id).concat(data.games.filter((g) => g.sport === 'ufc' && g.status === 'pre').slice(-1).map((g) => g.id));
        const ram = {};
        for (const id of ids) { const g = data.games.find((x) => x.id === id); ram[id] = g.home ? (r() < 0.5 ? 'home' : 'away') : (r() < 0.5 ? 'a' : 'b'); }
        data.free5[day] = { id: day, games: ids, picks: { ram }, names: { ram: 'Ram' } };
      }
      S.free5 = data.free5[day]; changed('free5');
    },
    placeBet: ({ legs, stake, dec, boosted, dart, title, here }) => later(() => {
      const now = Date.now();
      data.me.wallet = applyDelta(data.me.wallet, -stake, now, data.me.tz);
      const id = `b${now}`;
      data.bets.unshift({ id, legs, stake, dec, boosted: !!boosted, title, placedAt: now, status: 'open', ...(dart ? { dart } : {}), ...(here ? { here } : {}) });
      data.ledger.push({ ts: now, kind: 'bet', betId: id, delta: -stake, b: data.me.wallet.b });
      data.me.stats.betStaked = (data.me.stats.betStaked || 0) + stake;
      if (boosted) data.me.boostDay = localDateKey(now, data.me.tz);
      if (here) data.priv.unshift({ id: `p${now}`, kind: 'here', dollars: here, betId: id, at: now });
      save(); publish(['me', 'bets', 'ledger', 'priv']);
      return id;
    }),
    plinko: (stake, payout) => later(() => {
      credit(payout - stake, 'plinko', { drops: 1 });
      const st = data.me.stats;
      st.plinkoStaked = (st.plinkoStaked || 0) + stake; st.plinkoReturned = (st.plinkoReturned || 0) + payout; st.drops = (st.drops || 0) + 1;
      save(); publish(['me', 'ledger']);
    }),
    createDuel: ({ stake, kind, label }) => later(() => {
      credit(-stake, 'duel');
      data.duels.unshift({ id: `d${Date.now()}`, kind, label, stake, by: { uid: ME, name: 'You' }, status: 'open', claims: {}, paid: {}, createdAt: Date.now() });
      save(); publish(['me', 'duels', 'ledger']);
    }),
    acceptDuel: async () => {},
    cancelDuel: (id) => later(() => { const d = data.duels.find((x) => x.id === id); if (d.status !== 'open') throw new Error('DUEL_TAKEN'); d.status = 'canceled'; save(); publish(['duels']); }),
    declineDuel: async () => {},
    claimDuel: (id, w) => later(() => { const d = data.duels.find((x) => x.id === id); d.claims[ME] = w; save(); publish(['duels']); }),
    collectDuel: (id) => later(() => {
      const d = data.duels.find((x) => x.id === id);
      if (!d || d.paid[ME]) return;
      let amt = 0;
      if (d.status === 'done') amt = d.winner === ME ? 2 * d.stake : 0;
      else if (['void', 'canceled', 'declined'].includes(d.status)) amt = d.stake;
      else return;
      d.paid[ME] = true;
      if (amt) credit(amt, 'duel');
      save(); publish(['me', 'duels', 'ledger']);
    }),
    setFree5Pick: (day, gameId, side) => later(() => { const f = data.free5[day]; f.picks[ME] = { ...(f.picks[ME] || {}), [gameId]: side }; save(); S.free5 = { ...f }; changed('free5'); }),
    addPrivate: (entry) => later(() => { data.priv.unshift({ id: `p${Date.now()}`, ...entry, at: Date.now() }); save(); publish(['priv']); }),
    updateSettings: (patch) => later(() => { Object.assign(data.me.settings, patch); save(); publish(['me']); }),
    touch: async () => { data.me.lastSeen = Date.now(); save(); },
    setBoxingResult: async () => {},
  };
}
