// My Bets: open and settled, with the quiet Dart record on top.
import { h } from './dom.js';
import { S, changed, tz } from './state.js';
import { records, streak } from '../core/dart.js';
import { liveState } from '../core/settle.js';
import { startOfLocalWeek, DAY } from '../core/time.js';
import { fmtAmerican } from '../core/odds.js';
import { T, signedT, dayLabel, clock } from './format.js';
import { info, note } from './tips.js';
import { logo, pickTeam } from './logos.js';

const WORD = { won: 'Won', lost: 'Lost', push: 'Refunded', void: 'Refunded', open: 'Open' };

const TONE = { up: 'pos', down: 'neg', even: 'muted' };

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
  // No race to call when Dart hasn't had a settled pick this week.
  if (!wk.some((b) => b.dart && b.dart.status !== 'open')) return null;
  const r = records(wk);
  const gap = Math.round(r.youNet - r.dartNet);
  const left = Math.max(1, Math.ceil((ws + 7 * DAY - now) / DAY));
  const text = gap > 0 ? `You lead Dart by ${T(gap)} this week` : gap < 0 ? `Dart leads by ${T(-gap)} this week` : 'Even with Dart this week';
  return h('div.row', { style: { marginTop: '8px', fontSize: '13px' } },
    h('span.sp', { class: gap > 0 ? 'pos' : 'muted' }, text),
    h('span.dim', `${left} day${left === 1 ? '' : 's'} left`));
}

function betCard(b) {
  const z = tz();
  const settled = b.status !== 'open';
  const toWin = b.stake * b.dec - b.stake;
  const graded = (b.grades || []).filter((g) => g !== 'pending').length;
  return h('div.card.bet', { class: b.status },
    h('div.h',
      h('div', h('b', b.title || (b.legs.length > 1 ? `${b.legs.length}-leg parlay` : 'Single')),
        b.boosted ? h('span.tag', 'BOOSTED') : null,
        b.nearMiss ? h('span.tag', '1 LEG AWAY') : null,
        b.nearMiss ? info('nearMiss') : null),
      h(`span.status.${b.status}`, WORD[b.status] || b.status)),
    b.nearMiss ? note('nearMiss') : null,
    b.legs.map((l, i) => legRow(l, b.grades?.[i])),
    h('div.kv', { style: { marginTop: '6px' } },
      h('span.k', `${T(b.stake)} · ${dayLabel(b.placedAt, z)} ${clock(b.placedAt, z)}`),
      settled
        ? h('span.num', { class: b.status === 'won' ? 'pos' : '' }, b.status === 'won' ? `Paid ${T(b.payout)}` : b.status === 'lost' ? T(0) : `Back ${T(b.payout)}`)
        : h('span.num', `To win ${T(toWin)}`)),
    !settled && b.legs.length > 1 && graded ? h('div.dim', { style: { fontSize: '12px' } }, `${graded} of ${b.legs.length} legs decided`) : null,
    dartLine(b));
}

export function betsView() {
  const bets = S.bets;
  const open = bets.filter((b) => b.status === 'open');
  const done = bets.filter((b) => b.status !== 'open');
  const r = records(bets);
  const st = streak(bets);
  const tab = S.ui.betsTab;
  return h('div',
    h('div.card',
      h('div.record',
        h('div', h('div.dim', { style: { fontSize: '12px' } }, 'You'), h('b.num.pos', `${r.you.w}-${r.you.l}`), h('div.num', { class: r.youNet >= 0 ? 'pos' : 'muted', style: { fontSize: '13px' } }, signedT(r.youNet))),
        h('div.sp'),
        h('div', { style: { textAlign: 'right' } }, h('div.dim', { style: { fontSize: '12px' } }, h('span', 'Dart'), info('dart')), h('b.num.cy', `${r.dart.w}-${r.dart.l}`), h('div.num.muted', { style: { fontSize: '13px' } }, signedT(r.dartNet)))),
      note('dart'),
      weekSeries(bets),
      st.kind === 'won' && st.n >= 3 ? h('div', { style: { marginTop: '8px' } }, h('span.tag', { style: { color: 'var(--acc)' } }, `${st.n} IN A ROW`), info('streak')) : null,
      note('streak')),
    h('div.tabs',
      h(`button${tab === 'open' ? '.on' : ''}`, { onclick: () => { S.ui.betsTab = 'open'; changed('ui'); } }, `Open · ${open.length}`),
      h(`button${tab === 'done' ? '.on' : ''}`, { onclick: () => { S.ui.betsTab = 'done'; changed('ui'); } }, 'Settled')),
    (tab === 'open' ? open : done.slice(0, 60)).map(betCard),
    (tab === 'open' ? open : done).length === 0 ? h('div.card.muted', { style: { textAlign: 'center', padding: '28px 12px' } }, tab === 'open' ? 'No open bets.' : 'Nothing settled yet.') : null);
}
