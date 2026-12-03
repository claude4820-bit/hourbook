// Wallet: balance, You vs Steady You, the House meter, Pocket, and the week's box score.
import { h } from './dom.js';
import { S, changed, db, liveWallet, tz, toast } from './state.js';
import { steady, payRate, CREDIT_LIMIT } from '../core/wallet.js';
import { houseTake } from '../core/recap.js';
import { records, bounceBack } from '../core/dart.js';
import { startOfLocalWeek, localParts, DAY } from '../core/time.js';
import { T, T1, signedT, hours, money, dayLabel, clock } from './format.js';
import { series, chart, RANGES } from './chart.js';
import { info, note } from './tips.js';
import { flash, canBuzz, buzzOn, setBuzz, buzz } from './fx.js';
import { winnerSide } from './today.js';

/** What the house has kept so far, leaving out stakes on bets still in play. */
function houseNow(stats, bets) {
  const open = bets.filter((b) => b.status === 'open').reduce((s, b) => s + b.stake, 0);
  return houseTake(stats) - open;
}

function tile(k, v, s, tipKey, cls) {
  return h('div.tile', h('div.k', k, tipKey ? info(tipKey) : null), h('div.v.num', { class: cls || '' }, v), s ? h('div.s', s) : null);
}

function hero(me, w) {
  const now = Date.now();
  const rate = payRate(now, me.tz);
  const neg = w.b < 0;
  return h('div.card.hero',
    h('div.h', 'Balance'),
    h('div.v.num', { id: 'hero-bal', class: neg ? 'neg' : '' }, T1(w.b)),
    h('div.h', neg
      ? h('span', `Below zero. Your pay clears it first.`, info('debt'))
      : h('span', `Earning ${rate} T an hour right now`, info('hours'))),
    note('debt'), note('hours'),
    h('div.dim', { style: { fontSize: '12px', marginTop: '6px' } }, `You can go down to −${CREDIT_LIMIT.toLocaleString('en-US')} T.`),
    payBar(me, w, now));
}

// ---------- the next T of pay, filling up (adapted from Gemini's idea) ----------

function payParts(me, w, now) {
  const rate = payRate(now, me.tz);
  const whole = Math.floor(w.earned);
  const frac = Math.max(0, Math.min(1, w.earned - whole));
  const s = Math.max(1, Math.ceil((1 - frac) * (3600 / rate)));
  return { whole, frac, left: `in ${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` };
}

function payBar(me, w, now) {
  const p = payParts(me, w, now);
  payWhole = p.whole;
  return h('div.pay', { id: 'hb-pay' },
    h('div.prow', h('span', 'Next ', h('b', '+1 T')), h('span.left', p.left)),
    h('div.ptrack', h('i.pfill', { style: { transform: `scaleX(${p.frac.toFixed(3)})` } })));
}

let payWhole = null;
/** Called by the app's one-second tick while the Wallet is open. */
export function payTick(me, w, now = Date.now()) {
  const el = globalThis.document?.getElementById('hb-pay');
  if (!el || !me || !w) return;
  const p = payParts(me, w, now);
  const fill = el.querySelector('.pfill');
  // A new T just landed: jump back to empty instead of sliding backwards.
  fill.classList.toggle('snap', payWhole != null && p.whole !== payWhole);
  if (p.whole !== payWhole && payWhole != null) flash(el, 'tick');
  fill.style.transform = `scaleX(${p.frac.toFixed(3)})`;
  el.querySelector('.left').textContent = p.left;
  payWhole = p.whole;
}

function chartCard(me, ledger, label) {
  const now = Date.now();
  const range = S.ui.chartRange;
  const from = Math.max(me.createdAt - DAY * 0.02, now - RANGES[range]);
  // The wallet itself is the newest known point, even after weeks with no bets.
  const pts = me.wallet ? [...ledger, { ts: me.wallet.t, b: me.wallet.b }] : ledger;
  const data = series(pts, me.createdAt, from, now, me.tz);
  const last = data[data.length - 1];
  const gap = last && last.you != null ? last.steady - last.you : null;
  return h('div.card',
    h('div.row', h('b', label || 'You vs Steady You'), info('steady'), h('div.sp'),
      h('div.tabs', { style: { margin: 0, width: '140px' } },
        h(`button${range === 'week' ? '.on' : ''}`, { onclick: () => { S.ui.chartRange = 'week'; changed('ui'); } }, 'Week'),
        h(`button${range === 'month' ? '.on' : ''}`, { onclick: () => { S.ui.chartRange = 'month'; changed('ui'); } }, 'Month'))),
    note('steady'),
    chart(data, { tz: me.tz }),
    h('div.legend', h('span', h('i', { style: { background: 'var(--volt)' } }), 'You'), h('span', h('i', { style: { background: '#8b97ab' } }), 'Steady You'),
      h('span.sp'), gap != null ? h('span.num', gap > 0 ? `Steady You +${Math.round(gap).toLocaleString('en-US')}` : `You +${Math.round(-gap).toLocaleString('en-US')}`) : null));
}

function weekStartLabel(ws, tz) {
  const p = localParts(ws, tz);
  return `Mon ${p.m}/${p.d}`;
}

function weekBox(me) {
  const now = Date.now();
  const ws = startOfLocalWeek(now, me.tz);
  const bets = S.bets.filter((b) => b.placedAt >= ws);
  const settled = bets.filter((b) => b.status !== 'open');
  const r = records(settled);
  const staked = settled.reduce((s, b) => s + b.stake, 0);
  const back = settled.reduce((s, b) => s + (b.payout || 0), 0);
  const plinko = S.ledger.filter((e) => e.kind === 'plinko' && e.ts >= ws);
  const drops = plinko.reduce((s, e) => s + (e.drops || 0), 0);
  const plNet = plinko.reduce((s, e) => s + (e.delta || 0), 0);
  const casino = S.ledger.filter((e) => e.kind === 'casino' && e.ts >= ws);
  const rounds = casino.reduce((s, e) => s + (e.rounds || 0), 0);
  const caNet = casino.reduce((s, e) => s + (e.delta || 0), 0);
  const duels = S.duels.filter((d) => d.status === 'done' && (d.endedAt || 0) >= ws && (d.by.uid === S.uid || d.to?.uid === S.uid));
  const dw = duels.filter((d) => d.winner === S.uid).length;
  const bb = bounceBack(S.bets.slice(0, 60));
  // Pay counts from the later of the week's start and the player's first sign-in.
  const earned = steady(Math.max(ws, me.createdAt || ws), now, me.tz).earned;
  const rows = [
    ['Record', `${r.you.w}-${r.you.l}`],
    ['Dart', `${r.dart.w}-${r.dart.l}`],
    ['Bets · parlays', `${bets.length} · ${bets.filter((b) => b.legs.length > 1).length}`],
    ['Staked · back', `${Math.round(staked).toLocaleString('en-US')} · ${Math.round(back).toLocaleString('en-US')}`],
    ['Plinko', drops ? `${drops} drops · ${signedT(plNet)}` : '–'],
    ['Casino', rounds ? `${rounds} rounds · ${signedT(caNet)}` : '–'],
    ['1v1s', duels.length ? `${dw}-${duels.length - dw}` : '–'],
    ['Pay this week', `${T(earned)} · ${hours(earned)}`],
  ];
  if (bb.n >= 4 && bb.afterLoss && bb.afterWin) rows.push([h('span', 'Next bet after a loss', info('bounce')), `${bb.afterLoss.toFixed(1)}x · after a win ${bb.afterWin.toFixed(1)}x`]);
  return h('div.card',
    h('div.row', h('b', 'Box score'), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } }, `Week of ${weekStartLabel(ws, me.tz)}`)),
    note('bounce'),
    h('table.box', h('tbody', rows.map(([k, v]) => h('tr', h('td.muted', k), h('td.num', v))))));
}

function pocketCard(me) {
  const here = S.priv.filter((p) => p.kind === 'here');
  const real = S.priv.filter((p) => p.kind === 'real');
  const kept = here.reduce((s, p) => s + (Number(p.dollars) || 0), 0);
  const pin = me.settings?.pin;
  const lastReal = real[0]?.at;
  const clean = lastReal ? Math.floor((Date.now() - lastReal) / DAY) : null;
  const wage = Number(me.settings?.wage) || 15;
  const ui = S.ui;
  return h('div.card.pocket',
    h('div.row', h('b', 'Pocket'), info('pocket'), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } }, 'Private')),
    note('pocket'),
    h('div.row', { style: { marginTop: '8px' } },
      h('div.sp', h('div.dim', { style: { fontSize: '12px' } }, 'Kept in your pocket'), h('div.big.num', { style: { color: 'var(--gold)' } }, money(kept))),
      h('div', { style: { textAlign: 'right' } }, h('div.dim', { style: { fontSize: '12px' } }, 'Played here instead'), h('div.num', `${here.length}`))),
    pin ? h('div', h('div.bar', h('b', { style: { width: `${Math.min(100, (kept / pin.dollars) * 100)}%` } })),
      h('div.row', h('span.muted.sp', { style: { fontSize: '13px' } }, kept >= pin.dollars ? `${pin.name}: yours.` : `${pin.name}`), h('span.num.dim', { style: { fontSize: '13px' } }, `${money(Math.min(kept, pin.dollars))} of ${money(pin.dollars)}`))) : null,
    clean != null ? h('div.muted', { style: { fontSize: '13px', marginTop: '6px' } }, clean === 0 ? 'Logged a real bet today.' : `${clean} day${clean === 1 ? '' : 's'} since a real bet.`) : null,
    ui.pocketEdit === 'pin' ? h('div', { style: { marginTop: '8px' } },
      h('input.field', { id: 'pin-name', 'data-keep': '1', placeholder: 'Something you want (e.g. new sneakers)' }),
      h('input.field.num', { id: 'pin-dollars', 'data-keep': '1', type: 'number', inputmode: 'decimal', placeholder: 'Price in $', style: { marginTop: '6px' } }),
      h('button.btn.sm', { style: { marginTop: '8px' }, onclick: () => {
        const name = document.getElementById('pin-name').value.trim(); const dollars = Number(document.getElementById('pin-dollars').value);
        if (!name || !(dollars > 0)) { toast('Add a name and a price.'); return; }
        db().updateSettings({ pin: { name, dollars } }); ui.pocketEdit = null; changed('ui');
      } }, 'Pin it')) : null,
    ui.pocketEdit === 'real' ? h('div', { style: { marginTop: '8px' } },
      h('input.field.num', { id: 'real-dollars', 'data-keep': '1', type: 'number', inputmode: 'decimal', placeholder: 'Real dollars bet' }),
      h('button.btn.sm', { style: { marginTop: '8px' }, onclick: () => {
        const dollars = Number(document.getElementById('real-dollars').value);
        if (!(dollars > 0)) return;
        db().addPrivate({ kind: 'real', dollars, hours: dollars / wage }); ui.pocketEdit = null; changed('ui');
      } }, 'Save')) : null,
    !ui.pocketEdit ? h('div.row', { style: { marginTop: '10px', gap: '8px' } },
      h('button.chipb', { onclick: () => { ui.pocketEdit = 'pin'; changed('ui'); } }, pin ? 'Change goal' : 'Pin a goal'),
      h('button.chipb', { onclick: () => { ui.pocketEdit = 'real'; changed('ui'); } }, 'Log a real bet')) : null,
    h('button.link', { style: { marginTop: '10px', display: 'block' }, onclick: () => { S.ui.tab = 'kept'; changed('ui'); } }, 'See what it grows to in Kept it →'),
    real.length ? h('div.dim', { style: { fontSize: '12px', marginTop: '8px' } },
      `Real bets logged: ${real.length}, ${money(real.reduce((s, p) => s + p.dollars, 0))}, about ${Math.round(real.reduce((s, p) => s + p.dollars, 0) / wage)} hours of work at ${money(wage)}/h.`) : null);
}

function settingsCard(me) {
  const sharing = !!me.settings?.sharing;
  return h('div.card',
    h('b', 'Settings'),
    h('div.toggle', { style: { borderTop: 0 } },
      h('div', h('div', 'Your real pay per hour'), h('div.dim', { style: { fontSize: '13px' } }, 'Used to turn Pocket dollars into hours.')),
      h('input.field.num', { id: 'wage', type: 'number', inputmode: 'decimal', style: { width: '90px' }, value: String(me.settings?.wage ?? 15),
        onchange: (e) => { const v = Number(e.target.value); if (v > 0) db().updateSettings({ wage: v }); } })),
    S.role !== 'host' ? h('div.toggle',
      h('div', h('div', 'Share Pocket with Ram'), h('div.dim', { style: { fontSize: '13px' } }, 'Off means only you see it.')),
      h(`button.sw${sharing ? '.on' : ''}`, { onclick: () => db().updateSettings({ sharing: !sharing }) })) : null,
    canBuzz() ? h('div.toggle',
      h('div', h('div', 'Vibration'), h('div.dim', { style: { fontSize: '13px' } }, 'A short buzz when a bet goes in or a win lands. Just on this phone.')),
      h(`button.sw${buzzOn() ? '.on' : ''}`, { 'aria-label': 'Vibration', 'aria-pressed': String(buzzOn()), onclick: () => { setBuzz(!buzzOn()); buzz('tap'); changed('ui'); } })) : null,
    h('div.kv', h('span.k', 'Time zone'), h('span', me.tz)),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onclick: () => db().signOut() }, db().kind === 'demo' ? 'Reset demo' : 'Sign out'));
}

function friendCard() {
  const f = S.friend;
  if (S.role !== 'host' || !f?.wallet) return null;
  const w = liveWallet(f);
  const st = steady(f.createdAt, Date.now(), f.tz);
  const open = (S.friendBets || []).filter((b) => b.status === 'open').length;
  return h('div',
    h('div.sec', h('span', `${f.name}'s wallet`), h('span', f.lastSeen ? `Seen ${dayLabel(f.lastSeen, tz())} ${clock(f.lastSeen, tz())}` : '')),
    h('div.tiles',
      tile('Balance', T(w.b), null, null, w.b < 0 ? 'neg' : ''),
      tile('Steady You', T(st.b), `${signedT(w.b - st.b)} vs steady`),
      tile('House take', T(houseNow(f.stats, S.friendBets || [])), null),
      tile('Open bets', String(open), null)),
    h('div', { style: { height: '10px' } }),
    chartCard(f, S.friendLedger || [], `${f.name} vs Steady You`));
}

function resultsNeeded() {
  if (S.role !== 'host') return null;
  const now = Date.now();
  const list = [...S.games.values()].filter((g) => g.sport === 'boxing' && g.status === 'in' && now - g.start > 2 * 3600e3 && !g.fight?.result);
  if (!list.length) return null;
  return h('div.card',
    h('b', 'Boxing results to add'),
    h('div.dim', { style: { fontSize: '12px', margin: '4px 0 8px' } }, 'There is no free boxing results feed, so tap who won. Untapped fights refund after 48 hours.'),
    list.map((g) => h('div', { style: { padding: '8px 0', borderTop: '1px solid var(--line)' } },
      h('div', `${g.a.name} vs ${g.b.name}`),
      h('div.chips', { style: { marginTop: '6px' } },
        [['a', 'ko'], ['a', 'dec'], ['b', 'ko'], ['b', 'dec'], [null, 'draw']].map(([s, m]) => {
          const key = `${g.id}|${s}|${m}`;
          const armed = S.ui.boxConfirm === key;
          const label = s ? `${(s === 'a' ? g.a : g.b).name.split(' ').slice(-1)[0]} by ${m === 'ko' ? 'KO' : 'decision'}` : 'Draw';
          // Two taps: results settle bets straight away and can't be taken back.
          return h(`button.chipb${armed ? '.on' : ''}`, {
            onclick: () => {
              if (!armed) { S.ui.boxConfirm = key; changed('ui'); return; }
              S.ui.boxConfirm = null;
              db().setBoxingResult(g.id, { winner: s, method: m, round: null }).then(() => toast('Result saved.')).catch(() => toast('Could not save it. Try again.'));
            },
          }, armed ? `Tap again: ${label}` : label);
        })))));
}

export function walletView() {
  const me = S.me;
  if (!me?.wallet) return h('div.muted', 'Loading…');
  const w = liveWallet();
  return h('div',
    friendCard(),
    resultsNeeded(),
    S.role === 'host' ? h('div.sec', h('span', 'Your wallet')) : null,
    hero(me, w),
    chartCard(me, S.ledger),
    h('div.tiles',
      tile('Earned', T(w.earned), `${hours(w.earned)} of pay`),
      tile('Savings interest', signedT(w.saveInt), '5% a week'),
      tile('Debt interest', w.debtInt ? `−${Math.round(w.debtInt).toLocaleString('en-US')} T` : '0 T', '3% a day below zero', null, w.debtInt ? 'neg' : 'plain'),
      tile('House take', T(houseNow(me.stats, S.bets)), 'Bets and games', 'house', 'plain')),
    note('house'),
    h('div', { style: { height: '10px' } }),
    weekBox(me),
    pocketCard(me),
    settingsCard(me));
}

export { winnerSide };
