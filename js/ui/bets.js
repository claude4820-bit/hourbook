// My Bets: open and settled, with the quiet Dart record on top.
import { h } from './dom.js';
import { S, changed, tz } from './state.js';
import { records, streak } from '../core/dart.js';
import { fmtAmerican } from '../core/odds.js';
import { T, signedT, dayLabel, clock } from './format.js';
import { info, note } from './tips.js';

const WORD = { won: 'Won', lost: 'Lost', push: 'Refunded', void: 'Refunded', open: 'Open' };

function legRow(l, grade) {
  return h('div.bl', h(`span.dot.${grade || 'pending'}`), h('span.sp', l.label), h('span.num.dim', fmtAmerican(l.dec)));
}

function betCard(b) {
  const z = tz();
  const settled = b.status !== 'open';
  const toWin = b.stake * b.dec - b.stake;
  const graded = (b.grades || []).filter((g) => g !== 'pending').length;
  return h('div.card.bet',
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
    b.dart && b.dart.status !== 'open' ? h('div.dim', { style: { fontSize: '12px', marginTop: '4px' } },
      `Dart took ${b.dart.legs.map((l) => l.label).join(', ')}: ${b.dart.status === 'won' ? `won ${T(b.dart.payout - b.stake)}` : b.dart.status === 'lost' ? 'lost' : 'refunded'}`) : null);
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
        h('div', h('div.dim', { style: { fontSize: '12px' } }, 'You'), h('b.num', `${r.you.w}-${r.you.l}`), h('div.num', { class: r.youNet >= 0 ? 'pos' : 'muted', style: { fontSize: '13px' } }, signedT(r.youNet))),
        h('div.sp'),
        h('div', { style: { textAlign: 'right' } }, h('div.dim', { style: { fontSize: '12px' } }, h('span', 'Dart'), info('dart')), h('b.num', `${r.dart.w}-${r.dart.l}`), h('div.num.muted', { style: { fontSize: '13px' } }, signedT(r.dartNet)))),
      note('dart'),
      st.kind === 'won' && st.n >= 3 ? h('div', { style: { marginTop: '8px' } }, h('span.tag', { style: { color: 'var(--acc)' } }, `${st.n} IN A ROW`), info('streak')) : null,
      note('streak')),
    h('div.tabs',
      h(`button${tab === 'open' ? '.on' : ''}`, { onclick: () => { S.ui.betsTab = 'open'; changed('ui'); } }, `Open · ${open.length}`),
      h(`button${tab === 'done' ? '.on' : ''}`, { onclick: () => { S.ui.betsTab = 'done'; changed('ui'); } }, 'Settled')),
    (tab === 'open' ? open : done.slice(0, 60)).map(betCard),
    (tab === 'open' ? open : done).length === 0 ? h('div.card.muted', { style: { textAlign: 'center', padding: '28px 12px' } }, tab === 'open' ? 'No open bets.' : 'Nothing settled yet.') : null);
}
