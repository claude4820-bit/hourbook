// Casino tables in Play. The engines in js/core deal and spin with secure randomness;
// this file only shows them and moves T in and out of the wallet.
// Visual modules (for example from a designer) can drop in later: every update goes through show().
import { h } from './dom.js';
import { S, changed, db, liveWallet, toast, saveKey, showsBalance, holdPay } from './state.js';
import { maxStake } from '../core/wallet.js';
import { T, signedT, hours } from './format.js';
import { label, red, rank, suit } from '../core/cards.js';
import { mount as mountTable } from './bjtable.js';
import { mount as mountWheel } from './rltable.js';
import { fromFelt, toFelt, onFelt } from './rlfelt.js';
import { mount as mountBaccarat } from './bctable.js';
import { fromTable, tableBets, face } from './bcspots.js';
import { mount as mountSlots } from './sltable.js';
import * as BJ from '../core/blackjack.js';
import * as RL from '../core/roulette.js';
import * as BC from '../core/baccarat.js';
import * as SL from '../core/slots.js';
import { settle as winMoment, jackpot as jackpotMoment } from './wins.js';

const show = () => changed('casino');
const T2 = (x) => `${(Math.round(x * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} T`;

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
const BJ_KEY = saveKey('hourbook-bj');
const B = { stake: 10, round: null, shoe: null, busy: false, owed: 0, fresh: null };
try { Object.assign(B, JSON.parse(localStorage.getItem(BJ_KEY) || '{}'), { busy: false, fresh: null }); } catch { /* fresh */ }
function saveBJ() { try { localStorage.setItem(BJ_KEY, JSON.stringify({ stake: B.stake, round: B.round, shoe: B.shoe, owed: B.owed })); } catch { /* private mode */ } }

/** Keeps a hand's payout off the balance until the dealer has played it out on the table,
 *  so the header never tells the result first. The money is already paid; this only waits to show it. */
let bjHidT = 0;
function bjHide(v, change = v) {
  holdPay(v, change);
  clearTimeout(bjHidT);
  if (v) bjHidT = setTimeout(() => bjHide(0), 20e3); // never longer than a hand can take
}

async function pay(amount) {
  B.owed = amount; saveBJ();
  try { await db().casino('bj', { payout: amount, round: true }); B.owed = 0; saveBJ(); } catch {
    toast('Couldn\'t record that hand. It will retry.');
  }
}

async function bjDeal() {
  if (B.busy || !(B.stake > 0) || !canStake(B.stake)) return;
  if (B.owed) await pay(B.owed);
  B.busy = true; show();
  const r = BJ.deal(B.stake, B.shoe);
  B.shoe = r.shoe; saveBJ(); // the cards are used up either way
  // A natural: the payout shows once the cards are up. This save also takes the stake, so the wallet moves by the difference.
  if (r.phase === 'done' && ui) bjHide(r.payout, r.payout - B.stake);
  try {
    await db().casino('bj', r.phase === 'done' ? { stake: B.stake, payout: r.payout, round: true } : { stake: B.stake });
    B.round = r; B.fresh = r;
  } catch { bjHide(0); toast('That hand didn\'t go through. Check your connection.'); }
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
    if (r.phase === 'done') { if (ui) bjHide(r.payout); await pay(r.payout); }
  } catch { toast('That move didn\'t go through. Try again.'); }
  B.busy = false; saveBJ(); show();
}

// The table is Gemini's design (bjtable.js), built once and kept across redraws so a card in flight
// or a tap is never lost. The engine's round is the truth; bjPlay() walks the table up to it one step at a time.
let ui = null, host = null, note = null, V = null, playing = false, again = false;

const RK = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const code = (c) => RK[rank(c)] + 'SHDC'[suit(c)];
const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
const wait = (ms) => new Promise((res) => setTimeout(res, calm() ? Math.min(ms, 40) : ms));
const num2 = (x) => Math.round(x * 100) / 100;
const staked = (r) => r.hands.reduce((s, hd) => s + hd.bet, 0);

function handLabel(hd) {
  if (BJ.isBlackjack(hd)) return 'Blackjack';
  const v = BJ.handValue(hd.cards);
  return v.soft && v.total < 21 ? `${v.total - 10}/${v.total}` : String(v.total);
}
const dealerLabel = (r, all) => handLabel({ cards: all ? r.dealer : [r.dealer[0]] });

const OUTCOME = {
  blackjack: (hd) => ['blackjack', `Blackjack +${T2(hd.payout - hd.bet)}`],
  win: (hd) => ['win', `+${T2(hd.payout - hd.bet)}`],
  push: () => ['push', 'Push'],
  lose: () => ['loss', 'Not this hand'],
  bust: () => ['bust', 'Over 21'],
};

function bjControls() {
  if (!ui) return;
  const r = B.round, w = liveWallet();
  if (w) ui.setBalance(Math.round(w.b * 10) / 10);
  const room = w ? maxStake(w) : 0;
  const locked = playing || B.busy;
  if (!r) {
    ui.setChipMax(room - B.stake);
    ui.setBet(B.stake);
    ui.setActions({ clear: !locked && B.stake > 0, deal: !locked && B.stake > 0 });
  } else if (r.phase === 'player') {
    const m = BJ.moves(r);
    ui.setActions({ hit: !locked && m.hit, stand: !locked && m.stand, double: !locked && m.double, split: !locked && m.split });
  } else {
    ui.setActions({ newRound: !locked, rebet: !locked });
  }
  note.textContent = `Hands played: ${S.me?.stats?.bjRounds || 0}. Tap ? on the table for the rules.`;
}

/** Draw the round as it stands, no animation: after a reload, or when a split lands mid-row. */
function paint(r) {
  ui.reset();
  ui.setShoeLevel(B.shoe ? 1 - B.shoe.pos / B.shoe.cards.length : 1);
  ui.setBet(staked(r));
  r.hands.forEach((hd, j) => {
    hd.cards.forEach((c, k) => ui.dealCard(j, code(c), { instant: true, doubled: hd.doubled && k === 2 }));
    ui.setHandBet(j, hd.bet);
    ui.setHandTotal(j, handLabel(hd));
  });
  const live = r.phase === 'player';
  ui.dealCard('dealer', code(r.dealer[0]), { instant: true });
  ui.dealCard('dealer', live ? 'back' : code(r.dealer[1]), { instant: true });
  r.dealer.slice(2).forEach((c) => { if (!live) ui.dealCard('dealer', code(c), { instant: true }); });
  ui.setHandTotal('dealer', dealerLabel(r, !live));
  V = { r, cards: r.hands.map((hd) => [...hd.cards]), dealer: live ? 2 : r.dealer.length, hole: !live, done: false };
  if (live) { ui.setPhase('playing'); ui.setActiveHand(r.active); } else ending(r);
}

function ending(r) {
  if (S.held) bjHide(0);
  r.hands.forEach((hd, j) => { const [kind, text] = OUTCOME[hd.result](hd); ui.setHandOutcome(j, kind, text); });
  ui.setActiveHand(null);
  const net = num2(r.payout - r.staked), dv = BJ.handValue(r.dealer).total;
  const dealerSaid = dv > 21 ? 'The dealer went over 21.' : `The dealer had ${dv}.`;
  const one = r.hands.length === 1 ? r.hands[0].result : null;
  if (net > 0) {
    ui.showWin(net, one === 'blackjack'
      ? { tier: 'blackjack', label: 'BLACKJACK · 3:2', subtitle: 'Paid to your balance.' }
      : { tier: net >= r.bet * 2 ? 'big' : 'normal', label: r.hands.length > 1 ? 'UP ON THE HAND' : 'YOU WON', subtitle: dealerSaid });
  } else if (net === 0) {
    ui.showPush(r.hands.length > 1 ? 'Even on the hand.' : `Your ${T2(r.staked)} came back.`);
  } else {
    ui.showLoss('Not this hand.', r.payout > 0 ? `${T2(r.payout)} of ${T2(r.staked)} came back.` : one === 'bust' ? 'Over 21 this time.' : dealerSaid);
  }
  ui.setPhase('result');
  V.done = true;
}

/** One step toward the engine's round. Returns false when the table already matches it. */
async function step() {
  const r = B.round;
  if (!r) {
    if (V || !ui.ready) { ui.reset(); V = null; ui.ready = true; ui.setPhase('betting'); }
    return false;
  }
  if (!V || V.r !== r) {
    if (B.fresh !== r) { paint(r); return false; }
    B.fresh = null;
    ui.reset(); ui.setPhase('dealer');
    ui.setShoeLevel(B.shoe ? 1 - B.shoe.pos / B.shoe.cards.length : 1);
    ui.setBet(r.bet); ui.setHandBet(0, r.bet);
    const p = r.hands[0].cards.length === 2 && !r.hands[0].split ? r.hands[0].cards : [];
    V = { r, cards: [[]], dealer: 0, hole: false, done: false };
    // Dealt in casino order: you, dealer, you, dealer face down.
    if (p.length) {
      ui.dealCard(0, code(p[0]), { total: handLabel({ cards: [p[0]] }) }); V.cards[0].push(p[0]); await wait(260);
      ui.dealCard('dealer', code(r.dealer[0]), { total: dealerLabel(r, false) }); V.dealer = 1; await wait(260);
      ui.dealCard(0, code(p[1]), { total: handLabel(r.hands[0]) }); V.cards[0].push(p[1]); await wait(260);
      ui.dealCard('dealer', 'back'); V.dealer = 2; await wait(300);
      return true;
    }
    paint(r); return false;
  }
  // A split: the table's hand k became engine hands k and k+1.
  if (r.hands.length > V.cards.length) {
    const k = V.cards.findIndex((cs, j) => !cs.every((c, i) => r.hands[j]?.cards[i] === c));
    const last = V.cards.length - 1;
    if (k === last && r.hands.length === V.cards.length + 1 && r.hands[k + 1].cards[0] === V.cards[k][1]) {
      ui.setActiveHand(null);
      ui.splitHand(k, k + 1, { bet: r.hands[k + 1].bet, fromTotal: handLabel({ cards: [V.cards[k][0]] }), toTotal: handLabel({ cards: [V.cards[k][1]] }) });
      ui.setHandBet(k, r.hands[k].bet);
      ui.setBet(staked(r));
      V.cards.splice(k, 1, [V.cards[k][0]], [V.cards[k][1]]);
      await wait(340);
    } else { paint(r); }
    return true;
  }
  // New cards, hand by hand.
  for (let j = 0; j < r.hands.length; j++) {
    const hd = r.hands[j], shown = V.cards[j];
    if (!shown || !shown.every((c, i) => hd.cards[i] === c)) { paint(r); return true; }
    if (shown.length < hd.cards.length) {
      const c = hd.cards[shown.length];
      ui.setHandBet(j, hd.bet); ui.setBet(staked(r));
      shown.push(c);
      ui.dealCard(j, code(c), { doubled: hd.doubled && shown.length === 3, total: handLabel({ ...hd, cards: shown }) });
      await wait(hd.doubled ? 420 : 280);
      return true;
    }
  }
  if (r.phase === 'player') {
    ui.setPhase('playing'); ui.setActiveHand(r.active);
    return false;
  }
  // The round is over: the dealer turns the hole card and draws, then each hand is paid.
  if (!V.hole) {
    ui.setActiveHand(null); ui.setPhase('dealer');
    await wait(240);
    ui.revealDealer(code(r.dealer[1]), { total: handLabel({ cards: r.dealer.slice(0, 2) }) });
    V.hole = true; V.dealer = 2;
    await wait(480);
    return true;
  }
  if (V.dealer < r.dealer.length) {
    V.dealer += 1;
    ui.dealCard('dealer', code(r.dealer[V.dealer - 1]), { total: handLabel({ cards: r.dealer.slice(0, V.dealer) }) });
    await wait(480);
    return true;
  }
  if (!V.done) { ending(r); bjControls(); winMoment({ stake: r.staked, payout: r.payout }); }
  return false;
}

async function bjPlay() {
  if (!ui) return;
  if (playing) { again = true; return; }
  playing = true;
  try {
    do { again = false; bjControls(); while (await step()) bjControls(); } while (again);
  } catch (e) {
    console.error(e);
    try { if (B.round) paint(B.round); } catch { /* the plain card is still there on the next redraw */ }
  } finally { playing = false; bjControls(); }
}

function bjTable() {
  if (!host) {
    host = h('div.card.bjm');
    const table = h('div');
    note = h('div.dim', { style: { fontSize: '12px', margin: '8px 2px 0' } });
    host.append(table, note);
    ui = mountTable(table, {
      onBet: (_, amt) => {
        if (B.busy || playing || B.round) return;
        if (!canStake(B.stake + amt)) return;
        B.stake += amt; saveBJ(); bjControls();
      },
      onClearBet: () => { if (B.busy || playing || B.round) return; B.stake = 0; saveBJ(); bjControls(); },
      onDeal: bjDeal,
      onHit: () => bjMove('hit'),
      onStand: () => bjMove('stand'),
      onDouble: () => bjMove('double'),
      onSplit: () => bjMove('split'),
      onNewRound: () => { if (B.busy || playing || B.round?.phase !== 'done') return; B.round = null; B.stake = 0; saveBJ(); bjPlay(); },
      onRebet: () => { if (B.busy || playing || B.round?.phase !== 'done') return; B.stake = B.round.bet; B.round = null; saveBJ(); bjPlay(); },
    });
  }
  // After the redraw has put the table back on the page.
  Promise.resolve().then(bjPlay);
  return host;
}

function blackjackCard() {
  try { return bjTable(); } catch (e) {
    console.error(e);
    ui = null; host = null;
    return plainBlackjack();
  }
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

function plainBlackjack() {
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
const RL_KEY = saveKey('hourbook-roulette');
const R = { chip: 5, bets: [], prev: null, hist: [], group: null, last: [], result: null, busy: false };
try { Object.assign(R, JSON.parse(localStorage.getItem(RL_KEY) || '{}'), { busy: false, group: null, result: null, hist: [] }); } catch { /* fresh */ }
function saveRL() { try { localStorage.setItem(RL_KEY, JSON.stringify({ chip: R.chip, bets: R.bets, prev: R.prev, last: R.last })); } catch { /* private mode */ } }

const specKey = (spec) => (typeof spec === 'string' ? spec : [...spec].sort((a, b) => a - b).join(','));
const rlStaked = () => R.bets.reduce((s, b) => s + b.stake, 0);
const cloneBet = (b) => ({ k: b.k, spec: Array.isArray(b.spec) ? [...b.spec] : b.spec, stake: b.stake });

/** Adds one chip of R.chip to a bet. Returns false if it wasn't placed. */
function rlAdd(spec) {
  if (R.busy) return false;
  const k = specKey(spec);
  const cur = R.bets.find((b) => b.k === k);
  if (!cur && R.bets.length >= 40) { toast('That\'s the most bets one spin takes.'); return false; }
  if (!canStake(rlStaked() + R.chip)) return false;
  if (cur) cur.stake += R.chip; else R.bets.push({ k, spec, stake: R.chip });
  R.hist.push([k, R.chip]);
  R.result = null; saveRL(); show();
  return true;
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

// The wheel table from rltable.js (designed with Gemini). Our engine picks the pocket and the wallet
// moves the T; the table only draws the chips and runs the ball into the pocket it is handed.
let rui = null, rhost = null, rnote = null, rspinning = false, rAfter = false, rHid = 0;

/** Keeps a spin's result off the balance until the ball lands, the way a falling Plinko ball does. */
function rlHide(v) { S.hidden = (S.hidden || 0) + v - rHid; rHid = v; changed('me'); }

function rlControls() {
  if (!rui) return;
  const w = liveWallet(), staked = rlStaked();
  if (w) rui.setBalance(Math.round(w.b * 10) / 10);
  rui.setChipMax(w ? maxStake(w) - staked : 0);
  rui.setBet(staked, R.bets.map((b) => ({ ...toFelt(b.spec), amount: b.stake })));
  const locked = R.busy || rspinning;
  rui.setActions({
    clear: !locked && R.bets.length > 0,
    rebet: !locked && !R.bets.length && !!R.prev?.length,
    spin: { enabled: !locked && R.bets.length > 0, label: staked ? `Spin · ${T(staked)}` : 'Spin' },
  });
  rnote.textContent = `Spins: ${S.me?.stats?.rouletteRounds || 0}. Pays: single number 35:1, split 17:1, street 11:1, corner 8:1, six-line 5:1, dozens and columns 2:1, red, black, odd, even, 1–18 and 19–36 1:1. Tap Splits for the bets between numbers. Bets stay on the table between spins.`;
}

/** The first tap after a result starts the next round on the table. */
function rlBetting() { if (rAfter && rui) { rAfter = false; rui.setPhase('betting'); } }

function rlShowResult(res) {
  const net = Math.round((res.payout - res.staked) * 100) / 100;
  const where = pocketName(res.pocket);
  if (net > 0) rui.showWin(net, where);
  else if (net === 0) rui.showMessage('Even this spin.', 'info');
  else rui.showLoss('Not this spin.', res.payout > 0 ? `${where} · ${T2(res.payout)} back` : where);
}

async function rlTableSpin() {
  if (R.busy || rspinning || !R.bets.length) return;
  const stake = rlStaked();
  if (!canStake(stake)) return;
  let bets;
  try { bets = R.bets.map((b) => RL.makeBet(b.spec, b.stake)); } catch {
    R.bets = []; saveRL(); rlControls(); toast('Those bets were cleared. Place them again.'); return;
  }
  rspinning = true; R.busy = true;
  rlHide(stake); // the stake leaves the balance right away
  rlControls();
  rui.setPhase('spinning');
  const card = rhost?.querySelector('.hbr-wheel-card');
  const box = card?.getBoundingClientRect?.();
  if (box && (box.top < 60 || box.bottom > (window.innerHeight || 800) - 70)) card.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  const res = RL.settle(bets, RL.spin());
  let saved = false;
  try {
    // Saved before the ball runs, so closing the app mid-spin changes nothing.
    await db().casino('roulette', { stake, payout: res.payout, round: true });
    saved = true;
    rlHide(res.payout); // the balance holds the result now; it shows when the ball lands
  } catch { rlHide(0); toast('That spin didn\'t go through. Check your connection.'); }
  R.busy = false;
  if (saved) {
    R.prev = R.bets.map(cloneBet); R.result = res; R.last = [res.pocket, ...R.last].slice(0, 12); saveRL();
    try { await rui.spinTo(RL.name(res.pocket)); } catch (e) { console.error(e); }
    rlHide(0);
    rui.setHistory(R.last.map(RL.name));
    rlShowResult(res);
    winMoment({ stake: res.staked, payout: res.payout, what: pocketName(res.pocket) });
    rAfter = true;
  } else {
    rui.setPhase('betting');
    rui.showMessage('That spin didn\'t go through.', 'warn');
  }
  rspinning = false;
  rlControls(); show();
}

function rouletteTable() {
  if (!rhost) {
    // Group bets from the old table that the felt has no spot for (0 and 00 with other numbers) are let go.
    // Nothing was staked on them yet: T only moves on a spin.
    R.bets = R.bets.filter((b) => onFelt(b.spec));
    R.prev = Array.isArray(R.prev) ? R.prev.filter((b) => onFelt(b.spec)) : null;
    R.hist = []; saveRL();
    rhost = h('div.card.rlm');
    const table = h('div');
    rnote = h('div.dim', { style: { fontSize: '12px', margin: '8px 2px 0' } });
    rhost.append(table, rnote);
    rui = mountWheel(table, {
      onBet: (betType, numbers, amount) => {
        if (R.busy || rspinning) return false;
        const spec = fromFelt(betType, numbers);
        if (spec === null || !RL.STAKES.includes(amount)) return false;
        R.chip = amount;
        if (!rlAdd(spec)) return false;
        rlBetting(); rlControls();
        return true;
      },
      onClearBet: () => {
        if (R.busy || rspinning) return;
        R.bets = []; R.hist = []; R.result = null; saveRL();
        rlBetting(); rlControls(); show();
      },
      onRebet: () => {
        if (R.busy || rspinning || R.bets.length || !R.prev?.length) return;
        if (!canStake(R.prev.reduce((s, b) => s + b.stake, 0))) return;
        R.bets = R.prev.map(cloneBet); R.hist = []; R.result = null; saveRL();
        rlBetting(); rlControls(); show();
      },
      onSpin: rlTableSpin,
    }, { currency: 'T', chips: RL.STAKES, initialChip: R.chip });
    rui.setHistory(R.last.map(RL.name));
  }
  // After the redraw has put the table back on the page.
  Promise.resolve().then(() => { if (rui) { rui.wake(); rlControls(); } });
  return rhost;
}

function rouletteCard() {
  try { return rouletteTable(); } catch (e) {
    console.error(e);
    rui = null; rhost = null;
    return plainRoulette();
  }
}

function plainRoulette() {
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

// ---------- EZ Baccarat ----------
const BC_KEY = saveKey('hourbook-baccarat');
const C = { chip: 5, bets: {}, prev: null, hist: [], shoe: null, last: [], result: null, busy: false };
try { Object.assign(C, JSON.parse(localStorage.getItem(BC_KEY) || '{}'), { busy: false, result: null, hist: [] }); } catch { /* fresh */ }
function saveBC() { try { localStorage.setItem(BC_KEY, JSON.stringify({ chip: C.chip, bets: C.bets, prev: C.prev, shoe: C.shoe, last: C.last })); } catch { /* private mode */ } }
/** Only the seven engine spots with a real amount on them. */
const bcClean = (b) => Object.fromEntries(Object.entries(b && typeof b === 'object' ? b : {})
  .filter(([s, v]) => Object.hasOwn(BC.SPOTS, s) && Number.isFinite(v) && v > 0));
/** A road bead: P, B or T, with 8 for a Panda 8 and 7 for a Dragon 7. */
const bcBead = (o) => (o.panda ? 'P8' : o.dragon ? 'B7' : o.winner[0].toUpperCase());
const bcStaked = () => Object.values(C.bets).reduce((s, v) => s + v, 0);

function bcAdd(spot) {
  if (C.busy || !canStake(bcStaked() + C.chip)) return;
  C.bets = { ...C.bets, [spot]: (C.bets[spot] || 0) + C.chip };
  C.hist.push([spot, C.chip]);
  C.result = null; saveBC(); show();
}

/** Takes back the last chip placed (or the last bet, for bets left from an earlier visit). */
function bcUndo() {
  const [spot, amt] = C.hist.pop() || [Object.keys(C.bets).at(-1), Infinity];
  if (spot && C.bets[spot]) {
    const left = C.bets[spot] - Math.min(amt, C.bets[spot]);
    C.bets = Object.fromEntries(Object.entries({ ...C.bets, [spot]: left }).filter(([, v]) => v > 0));
  }
  C.result = null; saveBC(); show();
}

async function bcDeal() {
  const stake = bcStaked();
  if (C.busy || !stake || !canStake(stake)) return;
  C.busy = true; show();
  const o = BC.deal(C.shoe);
  C.shoe = o.shoe; saveBC(); // the cards are used up either way
  const res = BC.settle(C.bets, o);
  try {
    await db().casino('baccarat', { stake, payout: res.payout, round: true });
    C.prev = { ...C.bets }; C.result = { ...res, o };
    C.last = [bcBead(o), ...C.last].slice(0, 30);
  } catch { toast('That hand didn\'t go through. Check your connection.'); }
  C.busy = false; saveBC(); show();
}

function bcHeadline(o) {
  if (o.dragon) return `Dragon 7! Banker wins ${o.b} to ${o.p} on three cards.`;
  if (o.panda) return `Panda 8! Player wins ${o.p} to ${o.b} on three cards.`;
  if (o.winner === 'tie') return `Tie at ${o.p}.`;
  return o.winner === 'player' ? `Player wins ${o.p} to ${o.b}.` : `Banker wins ${o.b} to ${o.p}.`;
}

function bcResultLine(r) {
  const net = r.payout - r.staked;
  const tail = net > 0 ? ` You won ${T(net)}.` : net === 0 ? ' Even this hand.' : r.payout > 0 ? ` ${T(r.payout)} came back.` : ' Not this hand.';
  const extra = r.o.dragon && r.lines.some((l) => l.spot === 'banker') ? ' Banker bets push on a three-card 7.' : '';
  return h('div', { class: net > 0 ? 'pos' : 'muted' }, h('b', bcHeadline(r.o)), tail, extra);
}

function bcSpot(spot, big) {
  const hit = C.result && C.result.lines.some((l) => l.spot === spot && l.back > l.stake);
  const sp = BC.SPOTS[spot];
  return h(`button.bspot${big ? '.big' : ''}`, { class: [hit ? 'hit' : '', spot].join(' ').trim(), 'data-spot': spot, disabled: C.busy, onclick: () => bcAdd(spot) },
    h('span.n', sp.name), h('span.p', sp.pays), C.bets[spot] ? h('span.rchip', C.bets[spot]) : null);
}

const BC_PAYS = 'Player 1:1. Banker 1:1, but a Banker win with a three-card 7 is a push. Tie 8:1, and Player and Banker bets push on a tie. Panda 8: Player wins with a three-card 8, 25:1. Dragon 7: Banker wins with a three-card 7, 40:1. Pairs: the first two cards match, 11:1. Bets stay on the table between hands.';

function plainBaccarat() {
  const st = S.me?.stats || {};
  const r = C.result, staked = bcStaked();
  return h('div.card.table',
    h('div.row', h('b', 'EZ Baccarat'), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } }, '8 decks · no commission')),
    C.last.length ? h('div.rlast', C.last.map((x, i) => h(`span.bead.${x[0]}`, { class: i === 0 ? 'now' : null }, x[0]))) : null,
    r ? h('div.tbl',
      h('div.hand', { class: r.o.winner === 'player' ? 'on' : null }, h('div.k', `Player · ${r.o.p}`), h('div.cards', r.o.player.map((c) => cardEl(c)))),
      h('div.hand', { class: r.o.winner === 'banker' ? 'on' : null }, h('div.k', `Banker · ${r.o.b}`), h('div.cards', r.o.banker.map((c) => cardEl(c))))) : null,
    r ? bcResultLine(r) : h('div.muted', { style: { margin: '8px 0' } }, staked ? 'Bets are down. Deal when ready.' : 'Pick a chip, tap where to bet, then deal.'),
    stakeChips(BC.STAKES, C.chip, (s) => { C.chip = s; saveBC(); }),
    h('div.bmain', bcSpot('player', true), bcSpot('tie', true), bcSpot('banker', true)),
    h('div.bside', bcSpot('ppair'), bcSpot('panda'), bcSpot('dragon'), bcSpot('bpair')),
    h('div.acts',
      h('button.btn', { disabled: C.busy || !staked, onclick: bcDeal }, C.busy ? 'Dealing…' : `Deal · ${T(staked)}`),
      h('button.btn.sm.ghost', { disabled: C.busy || !staked, onclick: bcUndo }, 'Undo'),
      h('button.btn.sm.ghost', { disabled: C.busy || !staked, onclick: () => { C.bets = {}; C.hist = []; C.result = null; saveBC(); show(); } }, 'Clear')),
    h('div.dim', { style: { fontSize: '12px', marginTop: '8px' } }, `Hands: ${st.baccaratRounds || 0}. ${BC_PAYS}`));
}

// The baccarat table from bctable.js (designed with Gemini). Our engine deals every card and settles
// every bet, and the wallet moves the T; the table only shows the cards and results it is handed.
let cui = null, chost = null, cnote = null, cdealing = false, cAfter = false, cHid = 0;

/** Keeps a hand's result off the balance until its cards are face up. */
function bcHide(v) { S.hidden = (S.hidden || 0) + v - cHid; cHid = v; changed('me'); }

const bcShoeLevel = () => (C.shoe?.cards?.length ? 1 - C.shoe.pos / C.shoe.cards.length : 1);

function bcControls() {
  if (!cui) return;
  const w = liveWallet(), staked = bcStaked();
  if (w) cui.setBalance(Math.round(w.b * 10) / 10);
  cui.setChipMax(w ? maxStake(w) - staked : 0);
  cui.setBet(staked, tableBets(C.bets));
  const locked = C.busy || cdealing;
  cui.setActions({
    clear: !locked && staked > 0,
    rebet: !locked && !staked && Object.keys(C.prev || {}).length > 0,
    deal: !locked && staked > 0,
    newRound: false,
  });
  cnote.textContent = `Hands: ${S.me?.stats?.baccaratRounds || 0}. ${BC_PAYS}`;
}

/** The first tap after a result clears the cards for the next hand. */
function bcBetting() { if (cAfter && cui) { cAfter = false; cui.reset(); } }

/** Turns the engine's cards face up in dealing order, then marks the winner. */
async function bcReveal(o) {
  await cui.dealCard('player', face(o.player[0]), 0);
  await cui.dealCard('banker', face(o.banker[0]), 0);
  await cui.dealCard('player', face(o.player[1]), 1);
  await cui.dealCard('banker', face(o.banker[1]), 1);
  cui.setScore('player', BC.total(o.player.slice(0, 2)));
  cui.setScore('banker', BC.total(o.banker.slice(0, 2)));
  if (o.player.length > 2) { await wait(320); await cui.dealCard('player', face(o.player[2]), 2); cui.setScore('player', o.p); }
  if (o.banker.length > 2) { await wait(320); await cui.dealCard('banker', face(o.banker[2]), 2); cui.setScore('banker', o.b); }
  cui.showOutcome({ winner: o.winner, panda8: o.panda, dragon7: o.dragon, playerPair: o.ppair, bankerPair: o.bpair });
}

function bcShowResult(r) {
  const net = Math.round((r.payout - r.staked) * 100) / 100;
  const what = bcHeadline(r.o);
  cui.setPhase('result');
  if (net > 0) cui.showWin(net, what);
  else if (net === 0 && r.lines.every((l) => l.back === l.stake)) cui.showPush(what);
  else if (net === 0) cui.showMessage('Even this hand.', 'info');
  else cui.showLoss(0, r.payout > 0 ? `${what} · ${T2(r.payout)} back` : what);
}

async function bcTableDeal() {
  if (C.busy || cdealing) return;
  C.bets = bcClean(C.bets);
  const stake = bcStaked();
  if (!stake || !canStake(stake)) { bcControls(); return; }
  cdealing = true; C.busy = true; cAfter = false;
  cui.reset();
  bcHide(stake); // the stake leaves the balance right away
  bcControls();
  cui.setPhase('dealing');
  const arena = chost?.querySelector('.bac-arena');
  const box = arena?.getBoundingClientRect?.();
  if (box && (box.top < 60 || box.bottom > (window.innerHeight || 800) - 70)) arena.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  const o = BC.deal(C.shoe);
  C.shoe = o.shoe; saveBC(); // the cards are used up either way
  cui.setShoeLevel(bcShoeLevel());
  const res = BC.settle(C.bets, o);
  let saved = false;
  try {
    // Saved before the cards turn over, so closing the app mid-hand changes nothing.
    await db().casino('baccarat', { stake, payout: res.payout, round: true });
    saved = true;
    bcHide(res.payout); // the balance holds the result now; it shows once the cards are up
  } catch { bcHide(0); toast('That hand didn\'t go through. Check your connection.'); }
  C.busy = false;
  if (saved) {
    C.prev = { ...C.bets }; C.result = { ...res, o };
    C.last = [bcBead(o), ...C.last].slice(0, 30); saveBC();
    try { await bcReveal(o); } catch (e) { console.error(e); }
    bcHide(0);
    cui.setHistory([...C.last].reverse());
    bcShowResult(C.result);
    winMoment({ stake: res.staked, payout: res.payout, what: bcHeadline(o) });
    cAfter = true;
  } else {
    cui.setPhase('betting');
    cui.showMessage('That hand didn\'t go through.', 'warn');
  }
  cdealing = false;
  bcControls(); show();
}

function baccaratTable() {
  if (!chost) {
    C.bets = bcClean(C.bets);
    C.prev = C.prev ? bcClean(C.prev) : null;
    C.last = (Array.isArray(C.last) ? C.last : []).filter((x) => /^([PT]|P8|B|B7)$/.test(x)).slice(0, 30);
    C.hist = []; saveBC();
    chost = h('div.card.bcm');
    const table = h('div');
    cnote = h('div.dim', { style: { fontSize: '12px', margin: '8px 2px 0' } });
    chost.append(table, cnote);
    cui = mountBaccarat(table, {
      onBet: (spot, amount) => {
        if (C.busy || cdealing) return;
        const s = fromTable(spot);
        if (s === null || !BC.STAKES.includes(amount)) return;
        if (!canStake(bcStaked() + amount)) return;
        C.chip = amount;
        C.bets = { ...C.bets, [s]: (C.bets[s] || 0) + amount };
        C.hist.push([s, amount]); C.result = null; saveBC();
        bcBetting(); bcControls();
      },
      onClearBet: () => {
        if (C.busy || cdealing) return;
        C.bets = {}; C.hist = []; C.result = null; saveBC();
        bcBetting(); bcControls();
      },
      onRebet: () => {
        if (C.busy || cdealing || bcStaked() || !C.prev) return;
        const prev = bcClean(C.prev);
        const sum = Object.values(prev).reduce((s, v) => s + v, 0);
        if (!sum || !canStake(sum)) return;
        C.bets = prev; C.hist = []; C.result = null; saveBC();
        bcBetting(); bcControls();
      },
      onDeal: bcTableDeal,
      onNewRound: () => {
        if (C.busy || cdealing) return;
        C.bets = {}; C.hist = []; C.result = null; saveBC();
        bcBetting(); bcControls();
      },
    }, { currency: 'T', chips: BC.STAKES, initialChip: BC.STAKES.includes(C.chip) ? C.chip : 5 });
    cui.setHistory([...C.last].reverse());
    cui.setShoeLevel(bcShoeLevel());
  }
  // After the redraw has put the table back on the page.
  Promise.resolve().then(() => { if (cui) bcControls(); });
  return chost;
}

function baccaratCard() {
  try { return baccaratTable(); } catch (e) {
    console.error(e);
    cui = null; chost = null;
    return plainBaccarat();
  }
}

// ---------- Slots ----------
// Four machines on Gemini's cabinets (sltable.js). The engine picks every stop, line win, dial
// segment, free spin and payout; this only plays them back and moves T. plainSlots() is the
// simple view, kept for when the cabinets can't load.
const SL_KEY = saveKey('hourbook-slots');
const L = { machine: 'fruit', stakes: {}, result: null, busy: false };
try { Object.assign(L, JSON.parse(localStorage.getItem(SL_KEY) || '{}'), { busy: false, result: null }); } catch { /* fresh */ }
if (!SL.MACHINES[L.machine]) L.machine = 'fruit';
function saveSL() { try { localStorage.setItem(SL_KEY, JSON.stringify({ machine: L.machine, stakes: L.stakes })); } catch { /* private mode */ } }
const slStake = (id = L.machine) => L.stakes[id] || SL.MACHINES[id].stakes[id === 'vault' ? 1 : 0];

const GLYPH = {
  fruit: { 7: '7', BB: 'BAR BAR', B: 'BAR', BL: '🔔', GR: '🍇', LM: '🍋', CH: '🍒', '-': '' },
  coral: { W: '🌊', S: '🦪', OC: '🐙', TU: '🐢', FI: '🐠', CR: '🦀', A: 'A', K: 'K', Q: 'Q', J: 'J', T: '10' },
  comet: { RO: '🚀', PN: '🪐', MO: '🌙', ST: '⭐', CO: '☄️', '-': '' },
  vault: { VA: '🔐', GM: '💎', BG: '💰', CN: '🪙', KY: '🔑', '-': '' },
};
/** T with cents when there are any: line bets on Coral Coast come in twentieths. */

async function slSpin() {
  const id = L.machine, stake = slStake();
  if (L.busy || !canStake(stake)) return;
  L.busy = true; L.result = null; show();
  const r = SL.spin(id, stake);
  try {
    if (id === 'vault') {
      const won = await db().vault({ stake, payout: r.payout, contribution: r.contribution, share: r.share, hit: r.jackpot });
      L.result = { ...r, won };
    } else {
      await db().casino(id, { stake, payout: r.payout, round: true });
      L.result = r;
    }
  } catch { toast('That spin didn\'t go through. Check your connection.'); }
  L.busy = false; saveSL(); show();
}

/** The cells to light up: winning line cells and, on Coral Coast, the chests that paid. */
function hitCells(r) {
  const hits = new Set();
  if (!r) return hits;
  if (r.id === 'coral') {
    for (const l of r.lines) for (let reel = 0; reel < l.n; reel++) hits.add(`${reel},${l.rows[reel]}`);
    if (r.scatters >= 3) r.grid.forEach((col, reel) => col.forEach((s, row) => { if (s === 'S') hits.add(`${reel},${row}`); }));
  } else if (r.payout > 0 || r.jackpot) r.grid.forEach((_, reel) => hits.add(`${reel},1`));
  return hits;
}

function slotReels(id, r) {
  const m = SL.MACHINES[id];
  // Before the first spin, each reel rests at a different spot so the window doesn't look like a win.
  const grid = r?.grid || m.reels.map((strip, reel) => [0, 1, 2].map((k) => strip[(k + [2, 9, 15, 5, 12][reel]) % strip.length]));
  const hits = hitCells(r);
  return h(`div.reels.r${grid.length}`, { 'data-machine': id },
    grid.map((col, reel) => h('div.reel', col.map((s, row) => h('span.sym', {
      class: [id === 'coral' || row === 1 ? 'line' : '', hits.has(`${reel},${row}`) ? 'hit' : '', `s-${s === '-' ? 'blank' : s}`].join(' ').trim(),
      'data-reel': reel, 'data-row': row, title: m.syms[s] || '',
    }, GLYPH[id][s] ?? s)))));
}

function winName(id, line) {
  const m = SL.MACHINES[id];
  const [a, b, c] = line;
  if (a === b && b === c && a !== '-') return `${m.syms[a]} x3`;
  if (id === 'fruit') {
    if ([a, b, c].every((s) => s === 'B' || s === 'BB')) return 'Any three bars';
    return a === 'CH' && b === 'CH' ? 'Cherry, Cherry' : 'Cherry on the first reel';
  }
  if (id === 'comet') return 'Three space symbols';
  return line.filter((s) => s === 'VA').length === 2 ? 'Two Vaults' : 'One Vault';
}

function slResultLine(r) {
  const back = r.payout + (r.won || 0);
  const net = back - r.stake;
  const tail = net > 0 ? ` You won ${T2(net)}.` : net === 0 ? ' Your bet came back.' : back > 0 ? ` ${T2(back)} came back.` : '';
  let head = 'Not this spin.';
  if (r.won) head = `Jackpot! ${T2(r.won)} from the shared pot.`;
  else if (r.jackpot) head = 'Three Vaults!';
  else if (r.dial) head = `Comet! The Prize Dial landed on ${r.dial.mult}x.`;
  else if (r.id === 'coral') {
    const parts = [];
    if (r.lines.length) parts.push(`${r.lines.length} line${r.lines.length > 1 ? 's' : ''} paid`);
    if (r.scatters >= 3) parts.push(`${r.scatters} Pearl Chests`);
    if (r.free.length) parts.push(`${r.free.length} free spins at 3x won ${T2(r.free.reduce((s, f) => s + f.win, 0))}`);
    if (parts.length) head = `${parts.join(', ')}.`;
  } else if (r.payout > 0) head = `${winName(r.id, r.line)}: ${r.mult}x.`;
  return h('div', { class: net > 0 ? 'pos' : 'muted', style: { margin: '8px 0' } }, h('b', head), back > 0 ? tail : '');
}

function dialView(r) {
  return h('div.dial', SL.DIAL.map((d, i) => h('span', { class: r.dial.seg === i ? 'on' : null }, `${d}x`)));
}

export const potText = () => T2(S.jackpot?.pot ?? SL.JACKPOT.seed);
function potWinText() {
  const w = S.jackpot?.lastWin;
  if (!w) return 'Nobody has hit it yet.';
  const who = w.uid === S.uid ? 'You' : w.name;
  return `${who} last won ${T2(w.amount)}, ${new Date(w.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.`;
}
// The cabinet on screen, and the spin it is playing back.
let sui = null, shost = null, sbox = null, stabs = null, spotLine = null, snote = null, smachine = null, sspinning = false, sHid = 0;

// Pay ticks in between redraws: each open table shows the header's number, not the last redraw's.
showsBalance((b) => { for (const t of [ui, rui, cui, sui]) t?.setBalance(b); });

/** Update the pot in place, so the other player's spins don't redraw the table under your finger.
 *  Held while reels turn, so a jackpot isn't given away before the Vaults land. */
export function refreshPot() {
  if (sspinning) return;
  for (const el of document.querySelectorAll('[data-pot]')) el.textContent = potText();
  for (const el of document.querySelectorAll('[data-potwin]')) el.textContent = potWinText();
  if (sui && smachine === 'vault') sui.setJackpot(S.jackpot?.pot ?? SL.JACKPOT.seed);
}

function plainSlots() {
  const id = L.machine, m = SL.MACHINES[id], r = L.result?.id === id ? L.result : null;
  const stake = slStake(), st = S.me?.stats || {};
  if (id === 'vault') db().watchJackpot?.();
  const share = Math.min(1, stake / SL.JACKPOT.fullStake);
  return h('div.card.table.slotm',
    h('div.tabs.sm', { style: { margin: '0 0 8px' } }, Object.entries(SL.MACHINES).map(([k, mm]) =>
      h(`button${k === id ? '.on' : ''}`, { disabled: L.busy, onclick: () => { L.machine = k; saveSL(); show(); } }, mm.name))),
    h('div.row', h('b', m.name), h('div.sp'), h('span.dim', { style: { fontSize: '12px' } },
      id === 'coral' ? '5 reels · 20 lines' : '3 reels · 1 line')),
    id === 'vault' ? h('div.pot',
      h('div', h('span.k', 'Shared jackpot'), h('b.num', { 'data-pot': '' }, potText())),
      h('div.dim', { style: { fontSize: '12px' } }, share >= 1 ? 'This bet wins all of it.' : `This bet wins ${share === 0.2 ? 'a fifth' : `${Math.round(share * 100)}%`} of it. 25 T wins all of it.`),
      h('div.dim', { 'data-potwin': '', style: { fontSize: '12px' } }, potWinText())) : null,
    slotReels(id, r),
    r?.dial ? dialView(r) : null,
    r ? slResultLine(r) : h('div.muted', { style: { margin: '8px 0' } }, 'Pick a bet and spin.'),
    stakeChips(m.stakes, stake, (s) => { L.stakes = { ...L.stakes, [id]: s }; saveSL(); }),
    h('div.acts', h('button.btn', { disabled: L.busy, onclick: slSpin }, L.busy ? 'Spinning…' : `Spin · ${T(stake)}`)),
    h('div.paytable',
      h('div.k', `Paytable · returns about ${(m.rtp * 100).toFixed(1)}% over time${id === 'vault' ? ', plus 3% into the jackpot' : ''}`),
      h('table', m.table.map(([what, pays]) => h('tr', h('td', what), h('td.num', pays)))),
      h('div.dim', { style: { fontSize: '12px', marginTop: '6px' } },
        `Spins here: ${st[`${id}Rounds`] || 0}. ${id === 'coral' ? 'Line wins pay 3, 4 or 5 in a row from the left, times the line bet (your bet split over 20 lines). Free spins can start again.' : 'Wins are times your bet, on the middle line.'}`)));
}

/** Keeps a spin's result off the balance until its reels have stopped. */
function slHide(v) { S.hidden = num2((S.hidden || 0) + v - sHid) || 0; sHid = v; changed('me'); } // cents, so no float dust is left

/** Where the reels rest: this machine's last result, or a spot on each strip that shows no win. */
function slRest(id) {
  const r = L.result?.id === id ? L.result : null;
  if (r) return r.free?.length ? r.free[r.free.length - 1].grid : r.grid;
  return SL.MACHINES[id].reels.map((strip, reel) => [0, 1, 2].map((k) => strip[(k + [2, 9, 15, 5, 12][reel]) % strip.length]));
}

/** Coral Coast lines as the cabinet draws them: numbered from 1, with the symbol's name. */
const slLines = (ls) => ls.map((l) => ({ line: l.line + 1, rows: l.rows, sym: SL.MACHINES.coral.syms[l.sym] || l.sym, n: l.n }));

/** The middle-row cells that paid on a three-reel machine, so a lone cherry lights alone. */
function slLit(r) {
  const [a, b, c] = r.line;
  if (r.dial) return [2];
  const three = a === b && b === c;
  if (r.id === 'vault' && !three) return r.line.flatMap((s, i) => (s === 'VA' ? [i] : []));
  if (r.id === 'fruit' && !three && !r.line.every((s) => s === 'B' || s === 'BB')) return a === 'CH' && b === 'CH' ? [0, 1] : [0];
  return [0, 1, 2];
}

function slWhat(r) {
  if (r.id === 'coral') {
    const parts = [];
    if (r.lines.length) parts.push(`${r.lines.length} line${r.lines.length > 1 ? 's' : ''} paid`);
    if (r.scatters >= 3) parts.push(`${r.scatters} Pearl Chests`);
    if (r.free.length) parts.push(`${r.free.length} free spins won ${T2(r.free.reduce((s, f) => s + f.win, 0))}`);
    return parts.join(', ');
  }
  return r.dial ? `Prize Dial ${r.dial.mult}x` : `${winName(r.id, r.line)} · ${r.mult}x`;
}

function slShowResult(r) {
  const back = num2(r.payout + (r.won || 0)), net = num2(back - r.stake);
  if (r.won) sui.showJackpotWin(r.won);
  else if (r.jackpot) sui.showMessage('Three Vaults!', 'win');
  else if (net > 0) sui.showWin(net, slWhat(r), r.id === 'coral' ? undefined : slLit(r));
  else if (net === 0 && back > 0) sui.showMessage(r.id === 'coral' ? 'Your bet came back.' : `${winName(r.id, r.line)}. Your bet came back.`, 'info');
  else sui.showLoss(back > 0 ? `${slWhat(r)} · ${T2(back)} back` : '');
  const lines = r.id === 'coral' ? (r.free.length ? r.free[r.free.length - 1].lines : r.lines) : [];
  if (lines.length) sui.showLines(slLines(lines));
}

/** Brings part of the cabinet into view if a spin starts with it off screen. */
function slSee(sel) {
  const el = shost?.querySelector(sel), box = el?.getBoundingClientRect?.();
  if (box && (box.top < 60 || box.bottom > (window.innerHeight || 800) - 70)) el.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
}

/** Coral Coast free spins, played back one by one from the engine's list. */
async function slFree(r) {
  const { spins, mult } = SL.FREE;
  sui.showMessage(`${r.scatters} Pearl Chests! ${spins} free spins at ${mult}x.`, 'win');
  if (r.lines.length) sui.showLines(slLines(r.lines));
  await wait(1600);
  // A long run of retriggers plays faster, so it never takes minutes.
  const quick = r.free.length > 20;
  const pace = quick ? { duration: 260, stagger: 60 } : { duration: 520, stagger: 140 };
  let total = Math.min(spins, r.free.length);
  for (let i = 0; i < r.free.length; i++) {
    const f = r.free[i];
    sui.setFreeSpins({ left: total - i, total, mult });
    await sui.spinTo(f.grid, pace);
    const more = f.scatters >= 3;
    if (more) total = Math.min(total + spins, r.free.length);
    sui.setFreeSpins({ left: total - i - 1, total, mult });
    const tag = `Free spin ${i + 1} of ${total}${more ? ` · ${spins} more free spins` : ''}`;
    if (f.win > 0) sui.showWin(f.win, tag); else sui.showMessage(tag, 'info');
    if (f.lines.length) sui.showLines(slLines(f.lines));
    await wait(f.win > 0 || more ? (quick ? 450 : 1000) : (quick ? 120 : 320));
  }
  sui.setFreeSpins(null);
}

async function slTableSpin() {
  if (sspinning || L.busy || !sui) return;
  const id = smachine, stake = slStake(id);
  if (!canStake(stake)) { sui.showMessage('Not enough balance for that bet.', 'warn'); return; }
  sspinning = true; L.busy = true; L.result = null;
  slHide(stake); // the stake leaves the balance right away
  slControls();
  slSee('.slt-window-wrap');
  const r = SL.spin(id, stake);
  let won = 0, saved = false;
  try {
    // Saved before the reels turn, so closing the app mid-spin changes nothing.
    if (id === 'vault') won = await db().vault({ stake, payout: r.payout, contribution: r.contribution, share: r.share, hit: r.jackpot });
    else await db().casino(id, { stake, payout: r.payout, round: true });
    saved = true;
    slHide(num2(r.payout + won)); // the balance holds the result now; it shows once the reels stop
  } catch { slHide(0); toast('That spin didn\'t go through. Check your connection.'); }
  if (saved) {
    L.result = { ...r, won };
    try {
      await sui.spinTo(r.grid);
      if (r.dial) { slSee('.slt-dial-panel'); await sui.spinDial(r.dial.seg); }
      if (r.free?.length) await slFree(r);
      slShowResult(L.result);
      if (won > 0) jackpotMoment({ amount: won, stake, payout: r.payout });
      winMoment({ stake, payout: num2(r.payout + won), what: r.payout > stake ? slWhat(r) : '' });
    } catch (e) { console.error(e); }
    slHide(0);
  } else sui.showMessage('That spin didn\'t go through.', 'warn');
  sspinning = false; L.busy = false; saveSL();
  refreshPot(); slControls(); show();
}

function slControls() {
  if (!sui) return;
  const id = smachine, m = SL.MACHINES[id], w = liveWallet(), st = S.me?.stats || {};
  if (w) sui.setBalance(Math.round(w.b * 10) / 10);
  sui.setStakeMax(w ? maxStake(w) : 0);
  sui.setActions({ spin: !sspinning, stake: !sspinning });
  for (const b of stabs.children) { b.classList.toggle('on', b.dataset.machine === id); b.disabled = sspinning; }
  spotLine.hidden = id !== 'vault';
  if (id === 'vault') {
    const share = Math.min(1, slStake(id) / SL.JACKPOT.fullStake);
    spotLine.firstChild.textContent = share >= 1 ? 'This bet wins all of the jackpot. '
      : `This bet wins ${share === 0.2 ? 'a fifth' : `${Math.round(share * 100)}%`} of the jackpot. 25 T wins all of it. `;
  }
  snote.textContent = `Spins here: ${st[`${id}Rounds`] || 0}. Returns about ${(m.rtp * 100).toFixed(1)}% over time${id === 'vault' ? ', plus 3% of each bet into the jackpot' : ''}. `
    + (id === 'coral' ? 'Line wins pay 3, 4 or 5 in a row from the left, times the line bet (your bet split over 20 lines). Free spins can start again.'
      : 'Wins are times your bet, on the middle line.');
}

/** One cabinet at a time: switching machines takes the old one down and puts the new one up. */
function slMount(id) {
  const m = SL.MACHINES[id];
  if (sui) { sui.destroy(); sui = null; }
  smachine = id;
  sui = mountSlots(sbox, {
    onSpin: slTableSpin,
    onStake: (v) => {
      if (sspinning || L.busy || !m.stakes.includes(v)) return;
      L.stakes = { ...L.stakes, [id]: v }; saveSL();
      sui.setStake(v); slControls();
    },
  }, { machine: id, currency: 'T', stakes: m.stakes, initialStake: slStake(id), initialGrid: slRest(id) });
  sui.setPaytable(m.table);
  if (id === 'vault') { db().watchJackpot?.(); sui.setJackpot(S.jackpot?.pot ?? SL.JACKPOT.seed); }
}

function slotTable() {
  if (!shost) {
    stabs = h('div.tabs.sm', { style: { margin: '0 0 8px' } }, Object.entries(SL.MACHINES).map(([k, mm]) =>
      h('button', { 'data-machine': k, onclick: () => { if (sspinning || L.busy || k === smachine) return; L.machine = k; saveSL(); show(); } }, mm.name)));
    sbox = h('div');
    spotLine = h('div.dim', { style: { fontSize: '12px', margin: '8px 2px 0' } }, h('span'), h('span', { 'data-potwin': '' }, potWinText()));
    snote = h('div.dim', { style: { fontSize: '12px', margin: '6px 2px 0' } });
    shost = h('div.card.slotm.sltm', stabs, sbox, spotLine, snote);
  }
  if (!sui || smachine !== L.machine) slMount(L.machine);
  // After the redraw has put the cabinet back on the page.
  Promise.resolve().then(() => { if (sui) slControls(); });
  return shost;
}

function slotCard() {
  try { return slotTable(); } catch (e) {
    console.error(e);
    try { sui?.destroy(); } catch { /* already gone */ }
    sui = null; shost = null; smachine = null;
    return plainSlots();
  }
}

// ---------- Games on Play (the lobby and strip are in lobby.js) ----------
export const GAMES = [['plinko', 'Plinko'], ['bj', 'Blackjack'], ['roulette', 'Roulette'], ['baccarat', 'Baccarat'], ['slots', 'Slots']];

export function casinoView(game) {
  if (game === 'bj') return blackjackCard();
  if (game === 'roulette') return rouletteCard();
  if (game === 'baccarat') return baccaratCard();
  if (game === 'slots') return slotCard();
  return null;
}

/** True while a hand is in play, so the app doesn't reload itself mid-hand. */
export function casinoBusy() { return B.busy || playing || B.round?.phase === 'player' || R.busy || rspinning || C.busy || cdealing || L.busy; }
