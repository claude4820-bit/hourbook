// One shared state object and a batched re-render.
import { accrue } from '../core/wallet.js';
import config from '../config.js';

/** True when this copy runs as the demo: no Firebase config (a preview copy) or ?demo in the address.
 *  Worked out the same way app.js picks the store, before anything is loaded. */
export const isDemo = (search = globalThis.location?.search || '', cfg = config) => !cfg?.firebase?.apiKey || /[?&]demo\b/.test(search);
/** Where a table keeps its saved state on this phone. The demo uses its own keys, so a demo hand
 *  left half played can never be picked up and paid by the real game on the same phone. */
export const saveKey = (key, demo = isDemo()) => (demo ? `${key}-demo` : key);

export const S = {
  auth: 'loading', uid: null, role: null, me: null,
  games: new Map(), picks: new Map(), bets: [], ledger: [], duels: [], priv: [], free5: null,
  friend: null, friendLedger: [], friendBets: [],
  prevSeen: null, hidden: 0,
  ui: { tab: 'today', sport: 'all', slip: [], betsTab: 'open', open: {}, tips: {}, sheet: null, away: null, playStart: Date.now(), lastCheck: Date.now(), chartRange: 'week', intro: false },
  peer: null, jackpot: null,
};

let store = null;
export function setStore(s) { store = s; }
export function db() { return store; }

const subs = new Set();
let pending = new Set();
let raf = 0;
export function onRender(fn) { subs.add(fn); }
export function changed(key = 'ui') {
  pending.add(key);
  if (raf) return;
  raf = (globalThis.requestAnimationFrame || ((f) => setTimeout(f, 16)))(() => {
    raf = 0;
    const keys = pending; pending = new Set();
    for (const fn of subs) fn(keys);
  });
}

/** Player's time zone. */
export const tz = () => S.me?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';

/** Live wallet, brought up to this instant. */
export function liveWallet(me = S.me, now = Date.now()) {
  if (!me?.wallet) return null;
  const w = accrue(me.wallet, now, me.tz || tz());
  if (me !== S.me) return w;
  // A ball still falling or a hand still being dealt: its stake is gone but its result isn't shown yet.
  const h = S.held, landed = h && (h.change <= 0.05 || w.b >= h.from + h.change - 0.05);
  const hide = (S.hidden || 0) + playsHeld() + (h ? (landed ? h.amount : h.amount - h.change) : 0);
  return hide ? { ...w, b: w.b - hide } : w;
}

/** A spin, a hand or a Plinko ball: saved at once, shown when it lands. On the signed-in site the
 *  save's answer and the wallet's new copy reach this phone in either order, so each play knows its
 *  save has reached the wallet by a stat that the save counts up by one (`key`, like 'drops').
 *  Until the play is revealed the balance shows only its stake gone; after, its result; whichever
 *  of the two has arrived. Looks only: the wallet itself is never touched here. */
const plays = new Set();
const counted = (key) => Number(S.me?.stats?.[key]) || 0;
const cents = (x) => Math.round(x * 100) / 100;

export function playStarted(key, stake, payout) {
  let target = counted(key) + 1;
  for (const q of plays) if (q.key === key) target = Math.max(target, q.target + 1);
  const p = { key, stake, payout, target, saved: false, shown: false };
  plays.add(p);
  // Once saved and shown, a save that never reaches this phone lets go after a while,
  // so the balance falls back to the wallet as it stands.
  const settle = () => { if (p.saved && p.shown) p.timer = setTimeout(() => { if (plays.delete(p)) changed('me'); }, 10e3); };
  changed('me');
  return {
    /** The save went through. `extra` is any jackpot it paid on top. */
    saved(extra = 0) { p.payout = cents(p.payout + extra); p.saved = true; settle(); changed('me'); },
    /** The ball is down, the cards are up or the reels have stopped. */
    reveal() { if (p.shown) return; p.shown = true; settle(); changed('me'); },
    /** The save didn't go through: nothing moved, so nothing is held. */
    failed() {
      if (!plays.delete(p)) return;
      for (const q of plays) if (q.key === key && q.target > p.target) q.target -= 1;
      changed('me');
    },
  };
}

/** How much of the wallet the plays in progress keep off the balance right now. */
export function playsHeld() {
  let hide = 0;
  for (const p of plays) {
    const inWallet = counted(p.key) >= p.target, shown = p.shown && p.saved;
    if (inWallet && shown) { plays.delete(p); clearTimeout(p.timer); continue; }
    hide += inWallet ? p.payout : shown ? p.stake - p.payout : p.stake;
  }
  return cents(hide);
}
export const playsOpen = () => plays.size > 0;

/** Holds a blackjack payout off the balance until the dealer's cards show it. `change` is what the
 *  hand's save moves the wallet by. Until that reaches the wallet only the rest is held, so the
 *  balance never dips while the payment is on its way, and never shows the result early once it lands.
 *  Looks only: the wallet itself is never touched here. */
export function holdPay(amount, change = amount) {
  const w = amount > 0 && S.me?.wallet ? accrue(S.me.wallet, Date.now(), tz()) : null;
  S.held = w ? { amount, change, from: w.b } : null;
  changed('me');
}

/** Game tables that show the balance. Pay comes in every second but the page only redraws every
 *  half minute, so the header's tick hands each table the same number it shows. */
const balanceViews = new Set();
export function showsBalance(fn) { balanceViews.add(fn); }
export function balanceTick(b) {
  for (const fn of balanceViews) { try { fn(b); } catch { /* a table that has gone keeps the rest going */ } }
}

/** Toasts. */
const toasts = [];
export function toast(text, action, ms = 3200, kind = '') {
  const t = { id: Math.random(), text, action, kind };
  toasts.push(t);
  changed('toast');
  setTimeout(() => { const i = toasts.indexOf(t); if (i >= 0) { toasts.splice(i, 1); changed('toast'); } }, ms);
}
export function getToasts() { return toasts; }
export function dropToast(t) { const i = toasts.indexOf(t); if (i >= 0) { toasts.splice(i, 1); changed('toast'); } }
