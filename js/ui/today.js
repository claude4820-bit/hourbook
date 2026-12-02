// Today: only today's games. The board's day runs to 4 AM, so a fight card or a
// late game that starts after midnight still counts as tonight. Betting closes at each start.
import { h } from './dom.js';
import { S, changed, tz, db, toast } from './state.js';
import { marketsFor } from '../core/markets.js';
import { startOfLocalDay, nextLocalMidnight, localDateKey, HOUR } from '../core/time.js';
import { clock, price, T, hours, n0 } from './format.js';
import { fmtLine } from '../core/odds.js';
import { info, note } from './tips.js';

const SPORTS = [['all', 'All'], ['nfl', 'NFL'], ['nba', 'NBA'], ['ufc', 'UFC'], ['boxing', 'Boxing']];

export function todaysGames(now = Date.now()) {
  const z = tz();
  const day = startOfLocalDay(now - 4 * HOUR, z);
  const a = day + 4 * HOUR, b = nextLocalMidnight(day, z) + 4 * HOUR;
  const all = [...S.games.values()];
  return all.filter((g) => (g.start >= a && g.start < b) || g.status === 'in');
}

export function inSlip(key) { return S.ui.slip.some((o) => o.key === key); }

export function toggle(o) {
  const slip = S.ui.slip;
  const i = slip.findIndex((x) => x.key === o.key);
  if (i >= 0) slip.splice(i, 1);
  else {
    const j = slip.findIndex((x) => x.gameId === o.gameId);
    if (j >= 0) slip.splice(j, 1);
    if (slip.length >= 6) { toast('Six picks is the most in one parlay.'); return; }
    slip.push(o);
  }
  if (navigator.vibrate) navigator.vibrate(8);
  changed('slip');
}

// Price moves: a small arrow beside a price that changed in the last few minutes.
const seen = new Map();
function moveOf(o) {
  const id = o.key.split('|').slice(0, 4).join('|');
  const now = Date.now();
  const p = seen.get(id);
  if (!p) { seen.set(id, { dec: o.dec, dir: 0, at: 0 }); return 0; }
  if (Math.abs(p.dec - o.dec) > 1e-9) { p.dir = o.dec > p.dec ? 1 : -1; p.at = now; p.dec = o.dec; }
  return now - p.at < 5 * 60e3 ? p.dir : 0;
}

function oddBtn(o, top) {
  if (!o) return h('div.odd.off', h('span.l', '–'));
  const mv = moveOf(o);
  return h(`button.odd${inSlip(o.key) ? '.on' : ''}`, { onclick: () => toggle(o) },
    top != null ? h('span.l.num', top) : null,
    h('span.p.num', price(o.dec), mv ? h('span.mv', { class: mv > 0 ? 'pos' : 'neg' }, mv > 0 ? '▲' : '▼') : null));
}

function teamCell(t, score, bold) {
  return h('div.team',
    h('span.chip-c', { style: { background: t.color || 'var(--s3)' } }),
    h('div.tname', h('span.a', { style: bold ? { color: 'var(--tx)' } : null }, t.abbr || t.name),
      h('span.n', [t.short || t.name, t.record ? ` · ${t.record}` : ''].join(''))),
    score != null ? h('div.sp') : null,
    score != null ? h('div.score.num', { style: bold === false ? { color: 'var(--tx3)' } : null }, score) : null);
}

function teamGame(g, now) {
  const m = marketsFor(g, now);
  const f = (market, side) => m.find((o) => o.market === market && o.side === side);
  const z = tz();
  if (g.status !== 'pre') {
    const fin = g.status === 'final';
    const s = g.score || {};
    const hw = fin && s.home > s.away, aw = fin && s.away > s.home;
    return h('div.card.game',
      h('div.ghead', h('span', { class: fin ? '' : 'live' }, fin ? (g.clock || 'Final') : (g.clock || 'Live')), h('span', g.sport.toUpperCase())),
      teamCell(g.away, s.away ?? 0, fin ? aw : undefined),
      teamCell(g.home, s.home ?? 0, fin ? hw : undefined));
  }
  return h('div.card.game',
    h('div.ghead', h('span', `${clock(g.start, z)} · ${g.sport.toUpperCase()}`), h('span', g.odds ? '' : 'Lines soon')),
    h('div.cols', h('div'), h('div.colh', 'Spread'), h('div.colh', 'Total'), h('div.colh', 'Money')),
    h('div.cols',
      teamCell(g.away),
      oddBtn(f('spread', 'away'), f('spread', 'away') ? fmtLine(f('spread', 'away').line) : null),
      oddBtn(f('total', 'over'), f('total', 'over') ? `O ${f('total', 'over').line}` : null),
      oddBtn(f('ml', 'away'))),
    h('div.cols',
      teamCell(g.home),
      oddBtn(f('spread', 'home'), f('spread', 'home') ? fmtLine(f('spread', 'home').line) : null),
      oddBtn(f('total', 'under'), f('total', 'under') ? `U ${f('total', 'under').line}` : null),
      oddBtn(f('ml', 'home'))));
}

function fighter(p, result, side) {
  const won = result && result.winner === side;
  return h('div.team', h('span.chip-c', { style: { background: won ? 'var(--acc)' : 'var(--s3)' } }),
    h('div.tname', h('span.a', { style: result && !won ? { color: 'var(--tx3)' } : null }, p.name),
      h('span.n', p.record || '')));
}

const METHOD = { ko: 'KO/TKO', sub: 'Sub', dec: 'Decision', dq: 'DQ', draw: 'Draw', nc: 'No contest' };

function fightGame(g, now) {
  const m = marketsFor(g, now);
  const z = tz();
  const r = g.fight?.result;
  const tag = [g.sport === 'ufc' ? 'UFC' : 'Boxing', g.main ? 'Main event' : g.weight, g.fight?.rounds ? `${g.fight.rounds} rds` : null].filter(Boolean).join(' · ');
  if (g.status !== 'pre') {
    const res = r ? `${METHOD[r.method] || 'Result in'}${r.round && r.method !== 'dec' ? ` · R${r.round}` : ''}` : (g.status === 'in' ? 'Live' : 'Final');
    return h('div.card.game',
      h('div.ghead', h('span', { class: g.status === 'in' ? 'live' : '' }, res), h('span', tag)),
      fighter(g.a, r, 'a'), fighter(g.b, r, 'b'));
  }
  const win = (s) => m.find((o) => o.market === 'fight_ml' && o.side === s);
  const props = m.filter((o) => o.market !== 'fight_ml');
  const open = S.ui.open[g.id];
  return h('div.card.game',
    h('div.ghead', h('span', `${clock(g.start, z)} · ${tag}`), h('span', g.event || '')),
    h('div.cols.two', fighter(g.a), oddBtn(win('a'))),
    h('div.cols.two', fighter(g.b), oddBtn(win('b'))),
    !win('a') ? h('div.dim', { style: { fontSize: '12px', marginTop: '6px' } }, 'Lines come in closer to fight time.') : null,
    props.length ? h('button.more', { onclick: () => { S.ui.open[g.id] = !open; changed('ui'); } }, open ? 'Fewer bets' : `More bets (${props.length})`) : null,
    open ? h('div.props', props.map((o) => h(`button.prop${inSlip(o.key) ? '.on' : ''}`, { onclick: () => toggle(o) }, h('span', o.label), h('span.p.num', price(o.dec))))) : null);
}

function awayCard() {
  const a = S.ui.away;
  if (!a) return null;
  return h('div.card', { style: { borderColor: 'var(--s3)' } },
    h('div.row', h('b', 'While you were away'), h('div.sp'), h('button.dim', { onclick: () => { S.ui.away = null; changed('ui'); } }, 'Close')),
    h('div.muted', { style: { marginTop: '6px' } },
      `You earned ${T(a.earned)} (${hours(a.earned)} of work).`,
      a.settled ? ` ${a.settled} bet${a.settled > 1 ? 's' : ''} settled, ${a.won} won.` : ''));
}

function free5Card(games, now) {
  const f = S.free5;
  if (!f || !f.games?.length) return null;
  const me = S.uid;
  const mine = f.picks?.[me] || {};
  const other = Object.keys(f.picks || {}).find((k) => k !== me);
  const theirs = other ? f.picks[other] : {};
  const otherName = other ? (f.names?.[other] || 'Ram') : 'Ram';
  let myScore = 0, theirScore = 0, done = 0;
  const rows = f.games.map((id) => {
    const g = S.games.get(id);
    if (!g) return null;
    const sides = g.home ? [['away', g.away.abbr], ['home', g.home.abbr]] : [['a', g.a.short || g.a.name], ['b', g.b.short || g.b.name]];
    const win = winnerSide(g);
    if (win) { done++; if (mine[id] === win) myScore++; if (theirs[id] === win) theirScore++; }
    const locked = g.status !== 'pre' || g.start <= now;
    const label = g.home && g.odds?.spread ? `${g.home.abbr} ${fmtLine(g.odds.spread.line)}` : '';
    return h('div.row', { style: { padding: '5px 0' } },
      h('div.sp', { style: { fontSize: '13px' } }, h('span', g.home ? `${g.away.abbr} @ ${g.home.abbr}` : `${g.a.short || g.a.name} v ${g.b.short || g.b.name}`), label ? h('span.dim', `  ${label}`) : null),
      sides.map(([s, name]) => h(`button.chipb${mine[id] === s ? '.on' : ''}`, {
        disabled: locked,
        style: win ? { outline: win === s ? '1px solid var(--acc)' : 'none' } : null,
        onclick: () => db().setFree5Pick(f.id, id, s, S.me?.name || 'Me'),
      }, name)));
  });
  return h('div.card',
    h('div.row', h('b', 'Free 5'), info('free5'), h('div.sp'), h('span.muted.num', done ? `You ${myScore} · ${otherName} ${theirScore}` : 'No stake')),
    note('free5'),
    h('div.dim', { style: { fontSize: '12px', margin: '2px 0 6px' } }, 'Pick against the spread. Nothing at stake, bragging rights only.'),
    rows);
}

/** Side that won a game against the spread (team) or outright (fight). */
export function winnerSide(g) {
  if (g.status !== 'final') return null;
  if (g.home && g.score && g.odds?.spread) {
    const x = g.score.home - g.score.away + g.odds.spread.line;
    return x > 0 ? 'home' : x < 0 ? 'away' : null;
  }
  return g.fight?.result?.winner || null;
}

export function todayView() {
  const now = Date.now();
  const games = todaysGames(now);
  const sport = S.ui.sport;
  const count = (s) => games.filter((g) => g.status === 'pre' && (s === 'all' || g.sport === s)).length;
  const pick = games.filter((g) => sport === 'all' || g.sport === sport).sort((a, b) => a.start - b.start || (b.order ?? 0) - (a.order ?? 0));
  const pre = pick.filter((g) => g.status === 'pre' && g.start > now);
  const live = pick.filter((g) => g.status === 'in' || (g.status === 'pre' && g.start <= now));
  const fin = pick.filter((g) => ['final', 'canceled', 'postponed'].includes(g.status));
  const card = (g) => (g.home ? teamGame(g, now) : fightGame(g, now));
  const showFinal = S.ui.open.__final;
  return h('div',
    awayCard(),
    free5Card(games, now),
    h('div.pills', SPORTS.map(([k, label]) => h(`button.pill${sport === k ? '.on' : ''}`, { onclick: () => { S.ui.sport = k; changed('ui'); } }, label, h('span.n', count(k))))),
    pre.length ? h('div.sec', h('span', 'Upcoming'), h('span', h('span', 'Odds'), info('odds'))) : null,
    note('odds'),
    pre.map(card),
    !pre.length ? h('div.card.muted', { style: { textAlign: 'center', padding: '28px 12px' } }, games.length ? 'Nothing left to bet on today.' : 'No games today. New ones show up the morning they\'re played.') : null,
    live.length ? h('div.sec', h('span', 'In progress'), h('span', live.length)) : null,
    live.map(card),
    fin.length ? h('button.sec', { style: { width: '100%' }, onclick: () => { S.ui.open.__final = !showFinal; changed('ui'); } }, h('span', `Final · ${fin.length}`), h('span', showFinal ? 'Hide' : 'Show')) : null,
    showFinal ? fin.map(card) : null);
}
