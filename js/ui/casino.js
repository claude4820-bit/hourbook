// Casino tables in Play. The engines in js/core deal and spin with secure randomness;
// this file only shows them and moves T in and out of the wallet.
// Visual modules (for example from a designer) can drop in later: every update goes through show().
import { h } from './dom.js';
import { S, changed, db, liveWallet, toast } from './state.js';
import { maxStake } from '../core/wallet.js';
import { T, signedT, hours } from './format.js';
import { label, red } from '../core/cards.js';
import * as BJ from '../core/blackjack.js';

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

// ---------- Play tabs ----------
export const GAMES = [['plinko', 'Plinko'], ['bj', 'Blackjack']];

export function gameTabs() {
  const cur = S.ui.game || 'plinko';
  return h('div.tabs', { style: { margin: '4px 0 10px' } },
    GAMES.map(([k, name]) => h(`button${cur === k ? '.on' : ''}`, { onclick: () => { S.ui.game = k; changed('ui'); } }, name)));
}

export function casinoView(game) {
  if (game === 'bj') return blackjackCard();
  return null;
}

/** True while a hand is in play, so the app doesn't reload itself mid-hand. */
export function casinoBusy() { return B.busy || B.round?.phase === 'player'; }
