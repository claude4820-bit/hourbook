// My Bets: your tickets, open and settled, with the quiet Dart record on top.
import { h } from './dom.js';
import { S, changed, tz } from './state.js';
import { records, streak } from '../core/dart.js';
import { liveState } from '../core/settle.js';
import { startOfLocalWeek, localDateKey, DAY } from '../core/time.js';
import { fmtAmerican } from '../core/odds.js';
import { T, signedT, dayLabel, clock, serial } from './format.js';
import { marked, emptyState } from './ink.js';
import { buzz } from './sound.js';
import { info, note } from './tips.js';
import { logo, pickTeam } from './logos.js';

const WORD = { won: 'Hit', lost: 'Missed', push: 'Push · Back', void: 'Push · Back', open: 'Waiting' };

const TONE = { up: 'pos', down: 'neg', even: 'muted' };

/** A live game that is close and late: how fast the ticket's heartbeat should go, in seconds,
 *  or null when it isn't. Late means the last five minutes of the 4th quarter or overtime,
 *  or a fight's final round; close means within one score (3 in the NBA, 8 in the NFL). */
export function closeLate(g) {
  if (!g || g.status !== 'in') return null;
  const c = String(g.clock || '');
  const t = c.match(/(\d{1,2}):(\d{2})/);
  const left = t ? Number(t[1]) + Number(t[2]) / 60 : null;
  const pace = (mins) => Math.round((0.7 + Math.max(0, Math.min(1, mins / 5)) * 0.9) * 100) / 100;
  if (g.sport === 'ufc' || g.sport === 'boxing' || g.fight) {
    const rounds = g.fight?.rounds || (g.sport === 'boxing' ? 12 : 3);
    const r = c.match(/\bR(?:ound)?\s*(\d{1,2})\b/i) || c.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
    if (!r || Number(r[1]) < rounds) return null;
    return left != null ? pace(left) : 1.1;
  }
  const s = g.score || {};
  const diff = Math.abs((Number(s.home) || 0) - (Number(s.away) || 0));
  if (diff > (g.sport === 'nfl' ? 8 : 3)) return null;
  if (/\bOT\b/i.test(c)) return left != null ? pace(left) : 0.8;
  const q = c.match(/\b([1-9])(?:st|nd|rd|th)\b/) || c.match(/\bQ([1-9])\b/);
  if (!q || Number(q[1]) < 4 || left == null || left > 5) return null;
  return pace(left);
}

/** The fastest heartbeat among an open bet's games, or null. */
function betBeat(b) {
  let beat = null;
  for (const l of b.legs || []) {
    const x = closeLate(S.games.get(l.gameId));
    if (x != null && (beat == null || x < beat)) beat = x;
  }
  return beat;
}

// A light tap in time with a close finish on screen, never while the page is scrolling.
let lastScroll = 0, listening = false;
export function heartTick(now = Date.now()) {
  if (S.ui.tab !== 'bets' || globalThis.document?.hidden) return;
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  if (now - lastScroll < 900 || !globalThis.document?.querySelector('.bet .beat')) return;
  buzz(4, 2800);
}
function listen() {
  if (listening) return;
  listening = true;
  globalThis.addEventListener?.('scroll', () => { lastScroll = Date.now(); }, { passive: true });
}

/** Ticket numbers: HB-MMDD-NN, counted per day in the order they were placed. */
function serials(bets, z) {
  const out = new Map(), per = new Map();
  for (const b of [...bets].sort((x, y) => (x.placedAt || 0) - (y.placedAt || 0))) {
    const k = localDateKey(b.placedAt || 0, z);
    const n = (per.get(k) || 0) + 1;
    per.set(k, n);
    out.set(b.id, serial(b.placedAt || 0, n, z));
  }
  return out;
}

const inked = new Set(); // settled tickets whose mark has already been drawn this visit

function legRow(l, grade) {
  const live = !grade || grade === 'pending' ? liveState(l, S.games.get(l.gameId)) : null;
  const g = S.games.get(l.gameId);
  const p = pickTeam(g, l);
  return h('div.bl',
    h(`span.dot.${grade || 'pending'}${live ? '.live' : ''}`),
    p ? logo(p.t, p.sport, 22) : null,
    h('span.sp', l.label, live ? h('span.sweat', { class: TONE[live.tone] }, live.text) : null),
    h('span.num.dim', fmtAmerican(l.dec)));
}

/** Dart's pick on an open bet, sweating alongside. */
function dartLine(b) {
  const d = b.dart;
  if (!d) return null;
  if (d.status !== 'open') {
    return h('div.dartline', `Dart took ${d.legs.map((l) => l.label).join(', ')}: ${d.status === 'won' ? `won ${T(d.payout - b.stake)}` : d.status === 'lost' ? 'lost' : 'refunded'}`);
  }
  const lives = d.legs.map((l) => liveState(l, S.games.get(l.gameId))).filter(Boolean);
  const ahead = lives.filter((x) => x.tone === 'up').length;
  const tail = d.legs.length === 1 && lives[0] ? ` · ${lives[0].text.toLowerCase()}` : lives.length ? ` · ahead on ${ahead} of ${d.legs.length}` : '';
  return h('div.dartline', `Dart has ${d.legs.map((l) => l.label).join(', ')}${tail}`);
}

/** This week's series against Dart, settled bets only. */
function weekSeries(bets) {
  const z = tz();
  const now = Date.now();
  const ws = startOfLocalWeek(now, z);
  const wk = bets.filter((b) => b.status !== 'open' && (b.settledAt || b.placedAt) >= ws);
  if (!wk.length) return null;
  const r = records(wk);
  const gap = Math.round(r.youNet - r.dartNet);
  const left = Math.max(1, Math.ceil((ws + 7 * DAY - now) / DAY));
  const text = gap > 0 ? `You lead Dart by ${T(gap)} this week` : gap < 0 ? `Dart leads by ${T(-gap)} this week` : 'Even with Dart this week';
  return h('div.row', { style: { marginTop: '8px', fontSize: '13px' } },
    h('span.sp', { class: gap > 0 ? 'pos' : 'muted' }, text),
    h('span.dim', `${left} day${left === 1 ? '' : 's'} left`));
}

function betCard(b, ser) {
  const z = tz();
  const settled = b.status !== 'open';
  const live = !settled && (b.legs || []).some((l) => S.games.get(l.gameId)?.status === 'in');
  const beat = settled ? null : betBeat(b);
  const key = `bet:${b.id}`;
  const folded = settled && !S.ui.open[key];
  const draw = settled && b.settledAt && Date.now() - b.settledAt < 10 * 60e3 && !inked.has(b.id);
  if (settled) inked.add(b.id);
  const graded = (b.grades || []).filter((g) => g !== 'pending').length;
  const pace = beat != null ? { '--beat': `${beat}s` } : null;
  let right;
  if (b.status === 'won') right = marked(h('span.amt.out.num', `Paid ${T(b.payout)}`), 'won', draw);
  else if (b.status === 'lost') right = h('span', 'Paid ', h('span.amt.num', T(0)));
  else if (settled) right = h('span', 'Back ', h('span.amt.num', T(b.payout)));
  else right = h('span', 'Pays ', h('span.amt.num', T(b.stake * b.dec)));
  const stakeEl = h('span.amt.num', T(b.stake));
  return h('div.card.bet', {
    class: [b.status, live ? 'live' : '', folded ? 'fold' : '', beat != null ? 'close' : ''].filter(Boolean).join(' '),
    onclick: settled ? (e) => { if (e.target.closest?.('button')) return; S.ui.open[key] = !S.ui.open[key]; changed('ui'); } : null,
  },
  beat != null ? h('i.beat', { style: pace }) : null,
  h('div.h',
    h('div', h('b', b.title || (b.legs.length > 1 ? `${b.legs.length}-leg parlay` : 'Single')),
      b.boosted ? h('span.tag', 'Boosted') : null,
      b.nearMiss ? h('span.tag', '1 leg away') : null,
      b.nearMiss ? info('nearMiss') : null),
    h(`span.status.${b.status}`, { class: live ? 'live' : '' }, live ? 'Live' : WORD[b.status] || b.status)),
  beat != null ? h('div', { style: { margin: '2px 0 4px' } }, h('span.tag.close', h('span.hbd', { style: pace }), 'Close finish')) : null,
  b.nearMiss && !folded ? note('nearMiss') : null,
  folded ? null : h('div', { class: settled ? 'unfold' : '' }, b.legs.map((l, i) => legRow(l, b.grades?.[i]))),
  h('div.money', h('span', 'Put up ', b.status === 'lost' ? marked(stakeEl, 'lost', draw) : stakeEl), right),
  !settled && b.legs.length > 1 && graded ? h('div.dim', { style: { fontSize: '12px' } }, `${graded} of ${b.legs.length} legs decided`) : null,
  folded ? null : dartLine(b),
  h('div.bfoot', h('span', ser || ''), h('span', `${dayLabel(b.placedAt, z)} ${clock(b.placedAt, z)}`)));
}

export function betsView() {
  const bets = S.bets;
  const open = bets.filter((b) => b.status === 'open');
  const done = bets.filter((b) => b.status !== 'open');
  const r = records(bets);
  const st = streak(bets);
  const tab = S.ui.betsTab;
  const ser = serials(bets, tz());
  listen();
  return h('div',
    h('div.card',
      h('div.record',
        h('div', h('div.kick', 'You'), h('b.num.pos', `${r.you.w}-${r.you.l}`), h('div.num', { class: r.youNet >= 0 ? 'pos' : 'muted', style: { fontSize: '13px' } }, signedT(r.youNet))),
        h('div.sp'),
        h('div', { style: { textAlign: 'right' } }, h('div.kick', h('span', 'Dart'), info('dart')), h('b.num.cy', `${r.dart.w}-${r.dart.l}`), h('div.num.muted', { style: { fontSize: '13px' } }, signedT(r.dartNet)))),
      note('dart'),
      weekSeries(bets),
      st.kind === 'won' && st.n >= 3 ? h('div', { style: { marginTop: '8px' } }, h('span.tag', { style: { color: 'var(--volt)', background: 'var(--volt-wash)', marginLeft: 0 } }, `${st.n} in a row`), info('streak')) : null,
      note('streak')),
    h('div.tabs',
      h(`button${tab === 'open' ? '.on' : ''}`, { onclick: () => { S.ui.betsTab = 'open'; changed('ui'); } }, `Open · ${open.length}`),
      h(`button${tab === 'done' ? '.on' : ''}`, { onclick: () => { S.ui.betsTab = 'done'; changed('ui'); } }, 'Settled')),
    (tab === 'open' ? open : done.slice(0, 60)).map((b) => betCard(b, ser.get(b.id))),
    (tab === 'open' ? open : done).length === 0
      ? h('div.card', tab === 'open' ? emptyState('stub', 'No tickets out.', 'Quiet cards are underrated.') : emptyState('stub', 'Nothing settled yet.', 'First ticket will land here.'))
      : null);
}
