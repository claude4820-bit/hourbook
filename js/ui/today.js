// Today: the Game of the Day up top, how your days (and the other player's) are
// going, what's live, Free 5, then the board. The board's day runs to 4 AM, so a
// fight card or a late game that starts after midnight still counts as tonight.
// Betting closes at each start.
import { h, icon } from './dom.js';
import { S, changed, tz, db, toast } from './state.js';
import { marketsFor } from '../core/markets.js';
import { startOfLocalDay, nextLocalMidnight, HOUR } from '../core/time.js';
import { clock, price, T, hours } from './format.js';
import { fmtLine, noVig } from '../core/odds.js';
import { info, note } from './tips.js';
import { logo } from './logos.js';
import { daysSection, firstTime } from './days.js';
import { hexA, reduced } from './fx.js';
import { comet, countdown, sheen, scoreUp } from './motion.js';
import { picksFor } from '../data/picks.js';

const SPORTS = [['all', 'All'], ['nfl', 'NFL'], ['nba', 'NBA'], ['ufc', 'UFC'], ['boxing', 'Boxing']];
// Fighters have no team colors, so they get the ring's corners: red and blue.
const CORNER = { a: '#e0253f', b: '#1f6fe0' };
const LEAGUE = { nfl: 'NFL', nba: 'NBA', ufc: 'UFC', boxing: 'Boxing' };

export function todaysGames(now = Date.now()) {
  const z = tz();
  // Last night's late games stay until 4 AM, and from midnight on the new day's games are on the board too.
  const day = startOfLocalDay(now - 4 * HOUR, z);
  const a = day + 4 * HOUR, b = nextLocalMidnight(now, z) + 4 * HOUR;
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
    comet();
    // The tapped price pops and its matchup flashes on the next draw.
    S.ui.tapped = { key: o.key, gameId: o.gameId, at: Date.now() };
  }
  if (navigator.vibrate) navigator.vibrate(8);
  changed('slip');
}

const justTapped = (k, field = 'key') => S.ui.tapped && S.ui.tapped[field] === k && Date.now() - S.ui.tapped.at < 450;

/** Chance each side wins, from the moneyline with the margin taken out. */
export function winProb(g) {
  if (!g) return null;
  if (g.home) {
    const ml = g.odds?.ml;
    const p = ml && Number.isFinite(ml.home) && Number.isFinite(ml.away) ? noVig([ml.away, ml.home]) : null;
    if (p) return { a: p[0], b: p[1] };
    const line = g.odds?.spread?.line;
    if (Number.isFinite(line)) { const ph = 1 / (1 + Math.exp(line / (g.sport === 'nfl' ? 6.5 : 5.5))); return { a: 1 - ph, b: ph }; }
    return null;
  }
  const o = g.fight?.odds;
  const p = o && Number.isFinite(o.a) && Number.isFinite(o.b) ? noVig([o.a, o.b]) : null;
  return p ? { a: p[0], b: p[1] } : null;
}

const WEIGHT = (g) => (g.sport === 'nfl' ? 3 : g.sport === 'boxing' || (g.sport === 'ufc' && g.main) ? 2 : g.sport === 'ufc' ? 1.1 : 1);

/** Game of the Day: the most even matchup still to start, weighted toward the
 *  bigger events (NFL first, then a main event or a boxing fight, then NBA).
 *  With nothing left to start, the biggest game still going. */
export function bestGame(games, now = Date.now()) {
  const score = (g) => {
    const p = winProb(g);
    const even = p ? 1 - Math.abs(p.a - p.b) : 0.4;
    return WEIGHT(g) * (0.5 + even);
  };
  const pre = games.filter((g) => g.status === 'pre' && g.start > now && marketsFor(g, now).length);
  const pool = pre.length ? pre : games.filter((g) => g.status === 'in');
  if (!pool.length) return null;
  return [...pool].sort((x, y) => score(y) - score(x) || x.start - y.start)[0];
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
  return h(`button.odd${inSlip(o.key) ? '.on' : ''}`, { class: justTapped(o.key) && !reduced() ? 'pop' : '', onclick: () => toggle(o) },
    top != null ? h('span.l', top) : null,
    h('span.p', price(o.dec), mv ? h('span.mv', { class: mv > 0 ? 'pos' : 'neg' }, mv > 0 ? '▲' : '▼') : null));
}

const sideColor = (g, s) => (g.home ? g[s]?.color : CORNER[s]);
const teamOf = (g, s) => (g.home ? g[s] : { ...g[s], color: CORNER[s] });
const nameOf = (g, s) => (g.home ? (g[s].short || g[s].name || g[s].abbr) : (g[s].short || g[s].name));
const abbrOf = (g, s) => (g.home ? (g[s].abbr || g[s].short) : (g[s].name || '').split(' ').slice(-1)[0]);
const started = (g, now) => g.status !== 'pre' || g.start <= now;

function whenChip(g, now) {
  const z = tz();
  if (g.status === 'final') return h('span.when', g.clock || 'Final');
  if (g.status === 'in') return h('span.when.live', h('span.livebadge', g.clock && g.clock !== 'Live' ? g.clock : 'LIVE'));
  if (g.start <= now) return h('span.when', 'Starting now');
  return h('span.when', clock(g.start, z));
}

function whyLine(g) {
  const p = winProb(g);
  if (g.sport === 'ufc' && g.main) return 'Main event tonight';
  if (g.sport === 'boxing') return 'The fight of the night';
  if (p && Math.abs(p.a - p.b) < 0.1) return 'Closest line on the board';
  if (g.sport === 'nfl') return 'Biggest game on the board';
  return 'Pick of the board';
}

function probBar(g) {
  const p = winProb(g);
  if (!p) return null;
  const sa = g.home ? 'away' : 'a', sb = g.home ? 'home' : 'b';
  const ca = sideColor(g, sa) || '#8b97ab', cb = sideColor(g, sb) || '#8b97ab';
  const pa = Math.round(p.a * 100);
  const grow = firstTime(`wp:${g.id}`) && !reduced();
  const a = h('div.a', { style: { width: grow ? '50%' : `${pa}%`, background: `linear-gradient(90deg, ${hexA(ca, 0.95)}, ${hexA(ca, 0.6)})` } });
  const b = h('div.b', { style: { width: grow ? '50%' : `${100 - pa}%`, background: `linear-gradient(90deg, ${hexA(cb, 0.6)}, ${hexA(cb, 0.95)})` } });
  const knot = h('div.knot', { style: { left: grow ? '50%' : `${pa}%` } });
  if (grow) requestAnimationFrame(() => requestAnimationFrame(() => { a.style.width = `${pa}%`; b.style.width = `${100 - pa}%`; knot.style.left = `${pa}%`; }));
  return h('div.wp',
    h('div.lbl', h('span', `${abbrOf(g, sa)} ${pa}%`), h('span', `${100 - pa}% ${abbrOf(g, sb)}`)),
    h('div.track', a, b, knot),
    h('div.cap', 'Chance to win, from the odds'));
}

const pct = (p) => `${Math.round(p * 100)}%`;
const RESULT = { hit: ['Hit', 'hit'], miss: ['Miss', 'miss'], push: ['Push', 'dim'] };

/**
 * The football study's call on this game, when it made one: who it likes and how sure, against the
 * odds. Tap for the spread, the total and the reasons. Shows nothing when there's no call.
 */
function aiStrip(g, now) {
  if (g.sport !== 'nfl') return null;
  const x = picksFor(g, S.picks);
  if (!x) return null;
  const s = x.fav;
  const tag = h('span.aitag', 'AI');
  if (started(g, now)) {
    const r = RESULT[x.result];
    return h('div.ai.done',
      h('div.airow', tag, h('span.aitx', `Picked ${abbrOf(g, s)} at ${pct(x.chance)}`),
        r ? h(`span.${r[1]}`, r[0]) : h('span.ailow', g.status === 'final' ? 'Scoring soon' : 'Locked at kickoff')));
  }
  const key = `ai:${g.id}`;
  const open = !!S.ui.open[key];
  const side = (p) => (s === 'home' ? p : 1 - p);
  return h('button.ai', { class: x.confident ? 'sure' : '', 'aria-expanded': open ? 'true' : 'false',
    onclick: () => { S.ui.open[key] = !open; changed('ui'); } },
  h('div.airow', tag,
    h('span.aitx', h('b', `${abbrOf(g, s)} ${pct(x.chance)}`), x.market != null ? h('span.dim', ` · odds ${pct(side(x.market))}`) : null),
    x.confident ? h('span.aisure', 'Confident') : h('span.ailow', 'Low confidence')),
  open ? h('div.aimore',
    x.spread ? h('div', h('b', 'Spread '), `${abbrOf(g, x.spread.side)} ${fmtLine(x.spread.line)} · ${pct(x.spread.p)}${x.spread.confident ? ' · Confident' : ''}`) : null,
    x.totals ? h('div', h('b', 'Total '), `${x.totals.over ? 'Over' : 'Under'} ${x.totals.line} · ${pct(x.totals.p)}${x.totals.confident ? ' · Confident' : ''}`) : null,
    x.kalshi != null ? h('div', h('b', 'Kalshi '), `${abbrOf(g, s)} ${pct(side(x.kalshi))}`) : null,
    x.why.map((e) => h('div.aiwhy', h('b', `${e.label}: `), e.why)),
    h('div.aifine', 'A study, not advice. Calls are saved before kickoff and scored after.')) : null);
}

/** The Game of the Day card: two big logos facing off in their own colors. */
function heroCard(g, now) {
  const team = !!g.home;
  const sa = team ? 'away' : 'a', sb = team ? 'home' : 'b';
  const ca = sideColor(g, sa) || '#3a4556', cb = sideColor(g, sb) || '#3a4556';
  const live = started(g, now);
  const m = live ? [] : marketsFor(g, now);
  const f = (market, side) => m.find((o) => o.market === market && o.side === side);
  const sc = g.score || {};
  const side = (s) => h('div.side',
    logo(teamOf(g, s), g.sport, 66),
    h('div.nm', nameOf(g, s)),
    h('div.rec', live && team ? (sc[s] ?? '–') : (g[s].record || (team ? g[s].abbr : ''))));
  let odds = null;
  if (!live && team) {
    odds = h('div',
      h('div.ohead', { style: { gridTemplateColumns: '28px repeat(3, 1fr)' } }, h('span'), h('span', 'Spread'), h('span', 'Total'), h('span', 'Money')),
      [[sa, 'over'], [sb, 'under']].map(([s, ou]) => h('div.ogrid', { style: { gridTemplateColumns: '28px repeat(3, minmax(0, 1fr))', marginTop: '6px', alignItems: 'center' } },
        logo(teamOf(g, s), g.sport, 24),
        oddBtn(f('spread', s), f('spread', s) ? fmtLine(f('spread', s).line) : null),
        oddBtn(f('total', ou), f('total', ou) ? `${ou === 'over' ? 'O' : 'U'} ${f('total', ou).line}` : null),
        oddBtn(f('ml', s)))));
  } else if (!live) {
    const w = (s) => f('fight_ml', s);
    odds = h('div.ogrid', { style: { gridTemplateColumns: '1fr 1fr' } },
      oddBtn(w('a'), abbrOf(g, 'a')), oddBtn(w('b'), abbrOf(g, 'b')));
  } else if (team) {
    odds = h('div.why', g.status === 'pre' ? 'Starting now · score soon' : `${abbrOf(g, sa)} ${sc[sa] ?? 0} · ${abbrOf(g, sb)} ${sc[sb] ?? 0}`);
  }
  const split = `linear-gradient(118deg, ${hexA(ca, 0.5)} 0%, ${hexA(ca, 0.16)} 42%, rgba(11,15,23,.9) 49.5%, rgba(11,15,23,.9) 50.5%, ${hexA(cb, 0.16)} 58%, ${hexA(cb, 0.5)} 100%)`;
  const when = whenChip(g, now);
  if (!live) when.append(countdown(g.start));
  return sheen(h('div.gotd', { class: justTapped(g.id, 'gameId') && !reduced() ? 'clash' : '' },
    h('div.split', { style: { background: split } }),
    h('div.glowa', { style: { background: `radial-gradient(closest-side, ${hexA(ca, 0.45)}, transparent)` } }),
    h('div.glowb', { style: { background: `radial-gradient(closest-side, ${hexA(cb, 0.45)}, transparent)` } }),
    h('div.slash'),
    h('div.sheen'),
    h('div.gtop', h('span.tagv', '★ Game of the day'), when),
    h('div.stage', side(sa), h('div.vs', team ? 'AT' : 'VS'), side(sb)),
    h('div.why', `${whyLine(g)} · ${LEAGUE[g.sport] || ''}${g.event && !team ? ` · ${g.event}` : ''}`),
    probBar(g),
    aiStrip(g, now),
    odds));
}

function teamCell(g, s, score, lead) {
  const t = g[s];
  return h('div.team',
    logo(t, g.sport, 30),
    h('div.tname', h('span.a', t.short || t.name || t.abbr),
      h('span.n', [t.abbr, t.record].filter(Boolean).join(' · '))),
    score != null ? h('div.sp') : null,
    score != null ? h('div.score', { class: lead ? 'lead' : '' }, score) : null);
}

function glowFor(ca, cb) {
  return h('div.glow', { style: { background: `linear-gradient(100deg, ${hexA(ca, 0.95)} 0%, transparent 44%, transparent 56%, ${hexA(cb, 0.95)} 100%)` } });
}

function teamGame(g, now) {
  const m = marketsFor(g, now);
  const f = (market, side) => m.find((o) => o.market === market && o.side === side);
  const z = tz();
  const glow = glowFor(g.away.color, g.home.color);
  if (started(g, now)) {
    const fin = g.status === 'final';
    const s = g.score || {};
    const label = g.status === 'pre' ? 'Starting now · score soon' : fin ? (g.clock || 'Final') : (g.clock || 'Live');
    return h('div.card.game', glow,
      h('div.ghead', h('span', { class: fin ? '' : 'live' }, label), h('span', LEAGUE[g.sport])),
      teamCell(g, 'away', g.status === 'pre' ? '–' : s.away ?? 0, fin && s.away > s.home),
      teamCell(g, 'home', g.status === 'pre' ? '–' : s.home ?? 0, fin && s.home > s.away),
      aiStrip(g, now));
  }
  return h('div.card.game', glow,
    h('div.ghead', h('span', `${clock(g.start, z)} · ${LEAGUE[g.sport]}`), g.odds ? null : h('span.soon', 'Lines soon')),
    h('div.cols', h('div'), h('div.colh', 'Spread'), h('div.colh', 'Total'), h('div.colh', 'Money')),
    h('div.cols',
      teamCell(g, 'away'),
      oddBtn(f('spread', 'away'), f('spread', 'away') ? fmtLine(f('spread', 'away').line) : null),
      oddBtn(f('total', 'over'), f('total', 'over') ? `O ${f('total', 'over').line}` : null),
      oddBtn(f('ml', 'away'))),
    h('div.cols',
      teamCell(g, 'home'),
      oddBtn(f('spread', 'home'), f('spread', 'home') ? fmtLine(f('spread', 'home').line) : null),
      oddBtn(f('total', 'under'), f('total', 'under') ? `U ${f('total', 'under').line}` : null),
      oddBtn(f('ml', 'home'))),
    aiStrip(g, now));
}

function fighter(g, s, result) {
  const p = g[s];
  const won = result && result.winner === s;
  return h('div.team',
    logo({ ...p, color: CORNER[s] }, g.sport, 30),
    h('div.tname', h('span.a', { style: result && !won ? { color: 'var(--tx3)' } : won ? { color: 'var(--volt)' } : null }, p.name),
      h('span.n', p.record || (s === 'a' ? 'Red corner' : 'Blue corner'))));
}

const METHOD = { ko: 'KO/TKO', sub: 'Sub', dec: 'Decision', dq: 'DQ', draw: 'Draw', nc: 'No contest' };

function fightGame(g, now) {
  const m = marketsFor(g, now);
  const z = tz();
  const r = g.fight?.result;
  const tag = [LEAGUE[g.sport], g.main ? 'Main event' : g.weight, g.fight?.rounds ? `${g.fight.rounds} rds` : null].filter(Boolean).join(' · ');
  const glow = glowFor(CORNER.a, CORNER.b);
  if (started(g, now)) {
    const res = r ? `${METHOD[r.method] || 'Result in'}${r.round && r.method !== 'dec' ? ` · R${r.round}` : ''}` : (g.status === 'final' ? 'Final' : g.status === 'pre' ? 'Starting now · result soon' : 'Live');
    return h('div.card.game', glow,
      h('div.ghead', h('span', { class: g.status === 'in' ? 'live' : '' }, res), h('span', tag)),
      fighter(g, 'a', r), fighter(g, 'b', r));
  }
  const win = (s) => m.find((o) => o.market === 'fight_ml' && o.side === s);
  const props = m.filter((o) => o.market !== 'fight_ml');
  const open = S.ui.open[g.id];
  return h('div.card.game', glow,
    h('div.ghead', h('span', `${clock(g.start, z)} · ${tag}`), h('span', g.event || '')),
    h('div.cols.two', fighter(g, 'a'), oddBtn(win('a'))),
    h('div.cols.two', fighter(g, 'b'), oddBtn(win('b'))),
    !win('a') ? h('div.dim', { style: { fontSize: '12px', marginTop: '6px' } }, 'Lines come in closer to fight time.') : null,
    props.length ? h('button.more', { onclick: () => { S.ui.open[g.id] = !open; changed('ui'); } }, open ? 'Fewer bets' : `More bets (${props.length})`) : null,
    open ? h('div.props', props.map((o) => h(`button.prop${inSlip(o.key) ? '.on' : ''}`, { class: justTapped(o.key) && !reduced() ? 'pop' : '', onclick: () => toggle(o) }, h('span', o.label), h('span.p', price(o.dec))))) : null);
}

/** Live games side by side, scrolling sideways. */
function liveStrip(live, now) {
  if (!live.length) return null;
  const card = (g) => {
    const team = !!g.home;
    const sa = team ? 'away' : 'a', sb = team ? 'home' : 'b';
    const sc = g.score || {};
    const pre = g.status === 'pre';
    const r = g.fight?.result;
    const val = (s) => (team ? (pre ? '–' : sc[s] ?? 0) : r ? (r.winner === s ? 'W' : '') : '');
    const lead = (s) => team && !pre && (sc[s] ?? 0) > (sc[s === sa ? sb : sa] ?? 0);
    const up = pre ? {} : scoreUp(g);
    return h('div.lcard',
      h('div.lt', pre ? h('span', 'Starting now') : h('span.livebadge', 'LIVE'), h('span', pre ? 'score soon' : (g.clock && g.clock !== 'Live' ? g.clock : LEAGUE[g.sport]))),
      [sa, sb].map((s) => h('div.lrow', logo(teamOf(g, s), g.sport, 22), h('span', nameOf(g, s)), h('span.sc', { class: `${lead(s) ? 'lead' : ''}${up[s] ? ' up' : ''}` }, val(s)))));
  };
  return h('div',
    h('div.sec', h('span', 'Live now'), h('span', `${live.length} on`)),
    h('div.strip', live.map(card)));
}

function awayCard() {
  const a = S.ui.away;
  if (!a) return null;
  return h('div.card.enter-up',
    h('div.row', h('b', 'While you were away'), h('div.sp'), h('button.dim', { onclick: () => { S.ui.away = null; changed('ui'); } }, 'Close')),
    h('div.muted', { style: { marginTop: '6px' } },
      `You earned `, h('b.pos.num', T(a.earned)), ` (${hours(a.earned)} of work).`,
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
    const sides = g.home ? ['away', 'home'] : ['a', 'b'];
    const win = winnerSide(g);
    if (win) { done++; if (mine[id] === win) myScore++; if (theirs[id] === win) theirScore++; }
    const locked = g.status !== 'pre' || g.start <= now;
    const label = g.home && g.odds?.spread ? `${g.home.abbr} ${fmtLine(g.odds.spread.line)}` : '';
    return h('div.row', { style: { padding: '6px 0', borderTop: '1px solid var(--line)' } },
      h('div.sp', { style: { fontSize: '13px' } }, h('div', { style: { fontWeight: 700 } }, g.home ? `${g.away.abbr} @ ${g.home.abbr}` : `${abbrOf(g, 'a')} v ${abbrOf(g, 'b')}`),
        label ? h('div.dim.num', { style: { fontSize: '11px' } }, label) : null),
      sides.map((s) => h(`button.chipb${mine[id] === s ? '.on' : ''}`, {
        disabled: locked,
        style: { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 9px', ...(win ? { outline: win === s ? '1px solid var(--volt)' : 'none' } : {}) },
        onclick: () => db().setFree5Pick(f.id, id, s, S.me?.name || 'Me'),
      }, logo(teamOf(g, s), g.sport, 20), abbrOf(g, s))));
  });
  return h('div.card',
    h('div.row', h('b', 'Free 5'), info('free5'), h('div.sp'), h('span.num', { class: done ? 'pos' : 'dim', style: { fontSize: '12px' } }, done ? `You ${myScore} · ${otherName} ${theirScore}` : 'No stake')),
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

/** Tint the background lights with the Game of the Day's two colors. */
function tint(g) {
  const root = globalThis.document?.documentElement;
  if (!root || !g) return;
  const team = !!g.home;
  root.style.setProperty('--amb-a', hexA(sideColor(g, team ? 'away' : 'a'), 0.17, 'rgba(0,107,182,.16)'));
  root.style.setProperty('--amb-b', hexA(sideColor(g, team ? 'home' : 'b'), 0.13, 'rgba(206,17,65,.12)'));
}

export function todayView() {
  const now = Date.now();
  const games = todaysGames(now);
  const sport = S.ui.sport;
  const count = (s) => games.filter((g) => g.status === 'pre' && g.start > now && (s === 'all' || g.sport === s)).length;
  const best = bestGame(games, now);
  tint(best);
  const pick = games.filter((g) => sport === 'all' || g.sport === sport).sort((a, b) => a.start - b.start || (b.order ?? 0) - (a.order ?? 0));
  const pre = pick.filter((g) => g.status === 'pre' && g.start > now);
  const live = games.filter((g) => g.status === 'in' || (g.status === 'pre' && g.start <= now)).sort((a, b) => a.start - b.start);
  const fin = pick.filter((g) => ['final', 'canceled', 'postponed'].includes(g.status));
  const card = (g) => (g.home ? teamGame(g, now) : fightGame(g, now));
  const showFinal = S.ui.open.__final;
  return h('div',
    awayCard(),
    best ? heroCard(best, now) : null,
    daysSection(now),
    liveStrip(live, now),
    free5Card(games, now),
    h('div.sec', h('span', h('span.ic', icon('all')), 'Today\'s board'), h('span', h('span', 'Odds'), info('odds'))),
    note('odds'),
    h('div.pills', SPORTS.map(([k, label]) => h(`button.pill${sport === k ? '.on' : ''}`, { onclick: () => { S.ui.sport = k; changed('ui'); } }, icon(k), label, h('span.n', count(k))))),
    pre.map(card),
    !pre.length ? h('div.card.empty', games.length ? 'Nothing left to bet on today.' : 'No games today. New ones show up the morning they\'re played.') : null,
    fin.length ? h('button.sec', { style: { width: '100%' }, onclick: () => { S.ui.open.__final = !showFinal; changed('ui'); } }, h('span', `Final · ${fin.length}`), h('span', showFinal ? 'Hide' : 'Show')) : null,
    showFinal ? fin.map(card) : null);
}
