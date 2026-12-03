// Casino tables in Play. The engines in js/core deal and spin with secure randomness;
// this file only shows them and moves T in and out of the wallet.
// Visual modules (for example from a designer) can drop in later: every update goes through show().
import { h } from './dom.js';
import { S, changed, db, liveWallet, toast } from './state.js';
import { maxStake } from '../core/wallet.js';
import { T, signedT, hours } from './format.js';
import { label, red } from '../core/cards.js';
import * as BJ from '../core/blackjack.js';
import * as RL from '../core/roulette.js';

const show = () => changed('casino');

function cardEl(c, hidden) {
  if (hidden) return h('span.pcard.back', '');
  return h('span.pcard', { class: red(c) ? 'red' : '' }, label(c));
}

function stakeChips(list, cur, set) {
  return h('div.chips', { style: { margin: '6px 0 10px' } },
    list.map((s) => h(`button.chipb${cur === s ? '.on' : ''}`, { onclick: () => { set(s); show(); } }, `${s} T`, h('span.t', hours(s)))));
}

function canStake(t) {
  const w = liveWallet();
  if (!w || t > maxStake(w)) { toast('Not enough balance for that.'); return false; }
  return true;
}

// ---------- Blackjack ----------
const BJ_KEY = 'hourbook-bj';
const B = { stake: 10, round: null, shoe: null, busy: false, owed: 0 };
try { Object.assign(B, JSON.parse(localStorage.getItem(BJ_KEY) || '{}'), { busy: false }); } catch { /* fresh */ }
function saveBJ() { try { localStorage.setItem(BJ_KEY, JSON.stringify({ stake: B.stake, round: B.round, shoe: B.shoe, owed: B.owed })); } catch { /* private mode */ } }

async function pay(amount) {
  B.owed = amount; saveBJ();
  try { await db().casino('bj', { payout: amount, round: true }); B.owed = 0; saveBJ(); } catch {
    toast('Couldn\'t record that hand. It will retry.');
  }
}

async function bjDeal() {
  if (B.busy || !canStake(B.stake)) return;
  if (B.owed) await pay(B.owed);
  B.busy = true; show();
  const r = BJ.deal(B.stake, B.shoe);
  B.shoe = r.shoe; saveBJ(); // the cards are used up either way
  try {
    await db().casino('bj', r.phase === 'done' ? { stake: B.stake, payout: r.payout, round: true } : { stake: B.stake });
    B.round = r;
  } catch { toast('That hand didn\'t go through. Check your connection.'); }
  B.busy = false; saveBJ(); show();
}

async function bjMove(move) {
  const r = B.round;
  if (B.busy || !r || r.phase !== 'player') return;
  const extra = BJ.extraFor(r, move);
  if (extra && !canStake(extra)) return;
  B.busy = true; show();
  try {
    if (extra) await db().casino('bj', { stake: extra });
    BJ.act(r, move);
    B.shoe = r.shoe; saveBJ();
    if (r.phase === 'done') await pay(r.payout);
  } catch { toast('That move didn\'t go through. Try again.'); }
  B.busy = false; saveBJ(); show();
}

function resultLine(r) {
  const net = r.payout - r.staked;
  if (r.hands.length === 1) {
    const x = r.hands[0].result;
    if (x === 'blackjack') return h('div.pos', `Blackjack! +${T(net)}`);
    if (x === 'win') return h('div.pos', `You won ${T(net)}.`);
    if (x === 'push') return h('div.muted', `Push. Your ${T(r.staked)} came back.`);
    if (x === 'bust') return h('div.muted', 'Over 21 this time.');
    return h('div.muted', 'The dealer took this one.');
  }
  return h('div', { class: net > 0 ? 'pos' : 'muted' }, net > 0 ? `Up ${T(net)} on the hand.` : net === 0 ? 'Even on the hand.' : `${signedT(net)} on the hand.`);
}

const RESULT = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Dealer', bust: 'Over 21' };

function blackjackCard() {
  const r = B.round;
  const live = r && r.phase === 'player';
  const dv = r ? BJ.handValue(live ? [r.dealer[0]] : r.dealer).total : null;
  const m = live ? BJ.moves(r) : {};
  const st = S.me?.stats || {};
  return h('div.card.table',
    h('div.row', h('b', 'Blackjack'), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } }, '6 decks · pays 3:2 · dealer stands on soft 17')),
    r ? h('div.tbl',
      h('div.hand', h('div.k', `Dealer${dv ? ` · ${dv}` : ''}`), h('div.cards', r.dealer.map((c, i) => cardEl(c, live && i === 1)))),
      r.hands.map((hd, i) => h('div.hand', { class: live && i === r.active && r.hands.length > 1 ? 'on' : '' },
        h('div.k', `${r.hands.length > 1 ? `Hand ${i + 1} · ` : 'You · '}${BJ.handValue(hd.cards).total} · ${T(hd.bet)}${hd.result ? ` · ${RESULT[hd.result]}` : ''}`),
        h('div.cards', hd.cards.map((c) => cardEl(c)))))) : h('div.muted', { style: { margin: '10px 0' } }, 'Pick a stake and deal.'),
    r && !live ? resultLine(r) : null,
    live
      ? h('div.acts',
        h('button.btn.sm', { disabled: B.busy || !m.hit, onclick: () => bjMove('hit') }, 'Hit'),
        h('button.btn.sm.ghost', { disabled: B.busy, onclick: () => bjMove('stand') }, 'Stand'),
        m.double ? h('button.btn.sm.ghost', { disabled: B.busy, onclick: () => bjMove('double') }, `Double +${T(BJ.extraFor(r, 'double'))}`) : null,
        m.split ? h('button.btn.sm.ghost', { disabled: B.busy, onclick: () => bjMove('split') }, `Split +${T(BJ.extraFor(r, 'split'))}`) : null)
      : [stakeChips(BJ.STAKES, B.stake, (s) => { B.stake = s; saveBJ(); }),
        h('button.btn', { disabled: B.busy, onclick: bjDeal }, `Deal · ${T(B.stake)}`)],
    h('div.dim', { style: { fontSize: '12px', marginTop: '8px' } }, `Hands played: ${st.bjRounds || 0}. Double on any two cards, split up to four hands.`));
}

// ---------- Roulette (American, 0 and 00) ----------
const RL_KEY = 'hourbook-roulette';
const R = { chip: 5, bets: [], hist: [], group: null, last: [], result: null, busy: false };
try { Object.assign(R, JSON.parse(localStorage.getItem(RL_KEY) || '{}'), { busy: false, group: null, result: null, hist: [] }); } catch { /* fresh */ }
function saveRL() { try { localStorage.setItem(RL_KEY, JSON.stringify({ chip: R.chip, bets: R.bets, last: R.last })); } catch { /* private mode */ } }

const specKey = (spec) => (typeof spec === 'string' ? spec : [...spec].sort((a, b) => a - b).join(','));
const rlStaked = () => R.bets.reduce((s, b) => s + b.stake, 0);

function rlAdd(spec) {
  if (R.busy) return;
  const k = specKey(spec);
  const cur = R.bets.find((b) => b.k === k);
  if (!cur && R.bets.length >= 40) { toast('That\'s the most bets one spin takes.'); return; }
  if (!canStake(rlStaked() + R.chip)) return;
  if (cur) cur.stake += R.chip; else R.bets.push({ k, spec, stake: R.chip });
  R.hist.push([k, R.chip]);
  R.result = null; saveRL(); show();
}

/** Takes back the last chip placed (or the last bet, for bets left from an earlier visit). */
function rlUndo() {
  const [k, amt] = R.hist.pop() || [R.bets.at(-1)?.k, Infinity];
  const b = R.bets.find((x) => x.k === k);
  if (b) { b.stake -= Math.min(amt, b.stake); if (!b.stake) R.bets = R.bets.filter((x) => x !== b); }
  R.result = null; saveRL(); show();
}

function rlTapNumber(n) {
  if (!R.group) return rlAdd([n]);
  R.group = R.group.includes(n) ? R.group.filter((x) => x !== n) : [...R.group, n];
  show();
}

async function rlSpin() {
  if (R.busy || !R.bets.length) return;
  const stake = rlStaked();
  if (!canStake(stake)) return;
  R.busy = true; R.group = null; show();
  const bets = R.bets.map((b) => RL.makeBet(b.spec, b.stake));
  const res = RL.settle(bets, RL.spin());
  try {
    await db().casino('roulette', { stake, payout: res.payout, round: true });
    R.result = res;
    R.last = [res.pocket, ...R.last].slice(0, 12);
  } catch { toast('That spin didn\'t go through. Check your connection.'); }
  R.busy = false; saveRL(); show();
}

const pocketName = (n) => `${RL.name(n)} ${RL.color(n) === 'green' ? 'Green' : RL.color(n) === 'red' ? 'Red' : 'Black'}`;

function rlResultLine(res) {
  const net = res.payout - res.staked;
  const head = h('b', pocketName(res.pocket));
  if (net > 0) return h('div.pos', head, ` · You won ${T(net)}.`);
  if (net === 0) return h('div.muted', head, ' · Even this spin.');
  if (res.payout > 0) return h('div.muted', head, ` · ${T(res.payout)} came back.`);
  return h('div.muted', head, ' · Not this spin.');
}

function rlCell(n) {
  const k = specKey([n]);
  const bet = R.bets.find((b) => b.k === k);
  const hit = R.result?.pocket === n;
  const sel = R.group?.includes(n);
  return h(`button.rc.${RL.color(n)}`, { class: [hit ? 'hit' : '', sel ? 'sel' : ''].join(' ').trim() || null, 'data-n': RL.name(n), disabled: R.busy, onclick: () => rlTapNumber(n) },
    RL.name(n), bet ? h('span.rchip', bet.stake) : null);
}

function rlOutside(spec, text) {
  const bet = R.bets.find((b) => b.k === spec);
  const hit = R.result && R.result.lines.some((l) => l.kind === spec && l.back > 0);
  return h('button.ro', { class: hit ? 'hit' : null, disabled: R.busy || !!R.group, onclick: () => rlAdd(spec) }, text, bet ? h('span.rchip', bet.stake) : null);
}

function rouletteCard() {
  const st = S.me?.stats || {};
  const staked = rlStaked();
  const rows = Array.from({ length: 12 }, (_, i) => [i * 3 + 1, i * 3 + 2, i * 3 + 3]);
  const gKind = R.group && R.group.length ? RL.insideKind(R.group) : null;
  return h('div.card.table',
    h('div.row', h('b', 'Roulette'), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } }, 'American wheel · 0 and 00 · 38 pockets')),
    R.last.length ? h('div.rlast', R.last.map((n, i) => h(`span.rp.${RL.color(n)}`, { class: i === 0 ? 'now' : null }, RL.name(n)))) : null,
    R.result ? rlResultLine(R.result) : h('div.muted', { style: { margin: '8px 0' } }, R.bets.length ? `${R.bets.length} bet${R.bets.length > 1 ? 's' : ''} on the table.` : 'Pick a chip, tap the table, then spin.'),
    stakeChips(RL.STAKES, R.chip, (s) => { R.chip = s; saveRL(); }),
    h('div.rtab',
      h('div.rzero', rlCell(0), rlCell(RL.DOUBLE_ZERO)),
      h('div.rgrid', rows.flat().map(rlCell)),
      h('div.rcols', ['col1', 'col2', 'col3'].map((c) => rlOutside(c, '2:1'))),
      h('div.rrow3', ['dozen1', 'dozen2', 'dozen3'].map((d) => rlOutside(d, RL.OUTSIDE_NAMES[d]))),
      h('div.rrow6', [['low', '1–18'], ['even', 'Even'], ['red', 'Red'], ['black', 'Black'], ['odd', 'Odd'], ['high', '19–36']].map(([k, t]) => rlOutside(k, t)))),
    R.group
      ? h('div.acts',
        h('span.dim', { style: { fontSize: '12px', alignSelf: 'center' } }, gKind ? `${gKind[0].toUpperCase()}${gKind.slice(1)} · pays ${RL.PAYS[gKind]}:1` : 'Tap 2, 3, 4 or 6 numbers that touch.'),
        h('div.sp'),
        h('button.btn.sm', { disabled: !gKind, onclick: () => { const g = R.group; R.group = null; rlAdd(g); } }, `Place ${T(R.chip)}`),
        h('button.btn.sm.ghost', { onclick: () => { R.group = null; show(); } }, 'Cancel'))
      : h('div.acts',
        h('button.btn', { disabled: R.busy || !R.bets.length, onclick: rlSpin }, R.busy ? 'Spinning…' : `Spin · ${T(staked)}`),
        h('button.btn.sm.ghost', { disabled: R.busy, onclick: () => { R.group = []; R.result = null; show(); } }, 'Group bet'),
        h('button.btn.sm.ghost', { disabled: R.busy || !R.bets.length, onclick: rlUndo }, 'Undo'),
        h('button.btn.sm.ghost', { disabled: R.busy || !R.bets.length, onclick: () => { R.bets = []; R.hist = []; R.result = null; saveRL(); show(); } }, 'Clear')),
    h('div.dim', { style: { fontSize: '12px', marginTop: '8px' } },
      `Spins: ${st.rouletteRounds || 0}. Pays: single number 35:1, split 17:1, street 11:1, corner 8:1, six-line 5:1, dozens and columns 2:1, red, black, odd, even, 1–18 and 19–36 1:1. Bets stay on the table between spins.`));
}

// ---------- Play tabs ----------
export const GAMES = [['plinko', 'Plinko'], ['bj', 'Blackjack'], ['roulette', 'Roulette']];

export function gameTabs() {
  const cur = S.ui.game || 'plinko';
  return h('div.tabs', { style: { margin: '4px 0 10px' } },
    GAMES.map(([k, name]) => h(`button${cur === k ? '.on' : ''}`, { onclick: () => { S.ui.game = k; changed('ui'); } }, name)));
}

export function casinoView(game) {
  if (game === 'bj') return blackjackCard();
  if (game === 'roulette') return rouletteCard();
  return null;
}

/** True while a hand is in play, so the app doesn't reload itself mid-hand. */
export function casinoBusy() { return B.busy || B.round?.phase === 'player' || R.busy; }
