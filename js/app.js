// Hourbook app shell: sign-in gate, header, tabs, bet slip sheet, toasts.
import config from './config.js';
import { h, mount, icon } from './ui/dom.js';
import { S, setStore, db, onRender, changed, tz, liveWallet, toast, getToasts, dropToast } from './ui/state.js';
import { todayView, todaysGames } from './ui/today.js';
import { slipView, slipBar, stampedView } from './ui/slip.js';
import { betsView, heartTick } from './ui/bets.js';
import { playView } from './ui/play.js';
import { walletView, payTick } from './ui/wallet.js';
import { keptView } from './ui/kept.js';
import { introView, maybeIntro } from './ui/intro.js';
import { roll } from './ui/fx.js';
import { inkCheck } from './ui/ink.js';
import { sfx, buzz, HAPTIC } from './ui/sound.js';
import { peerPayload } from './ui/days.js';
import { syncNav, sheetDrag } from './ui/motion.js';
import { payRate, steady, PAY_WEEKDAY, PAY_WEEKEND, T_MINUTES } from './core/wallet.js';
import { startOfLocalDay, nextLocalMidnight, localDateKey, localParts, HOUR } from './core/time.js';
import { T, tNum, hours } from './ui/format.js';

const ET = 'America/New_York';
const TABS = [['today', 'Today'], ['play', 'Play'], ['bets', 'My Bets'], ['wallet', 'Wallet'], ['kept', 'Kept it']];
const TITLES = { today: 'Today', play: 'Play', bets: 'My Bets', wallet: 'Wallet', kept: 'Kept it' };
const WELCOME_KEY = 'hourbook-welcome-v1';
const root = document.getElementById('app');

let shell = null;

// ---------- boot ----------

async function boot() {
  let store;
  // ?demo opens the local demo (made-up games, nothing saved online), even on the real site.
  const demo = /[?&]demo\b/.test(globalThis.location?.search || '');
  if (config?.firebase?.apiKey && !demo) {
    const { createFirebaseStore } = await import('./data/firebase.js');
    store = createFirebaseStore(config.firebase);
  } else {
    const { createDemoStore } = await import('./data/demo.js');
    store = createDemoStore();
    S.demo = true;
  }
  setStore(store);
  S.refreshFeed = () => watchDay(true);
  onRender(render);
  store.start(S, changed);
  setInterval(tick, 1000);
  // The board: placeholders until the first games arrive, or 12 seconds at most.
  setTimeout(() => { if (!S.ui.gamesIn) { S.ui.gamesIn = true; changed('ui'); } }, 12e3);
  S.ui.offline = globalThis.navigator?.onLine === false;
  globalThis.addEventListener?.('offline', () => { S.ui.offline = true; changed('ui'); });
  globalThis.addEventListener?.('online', () => { S.ui.offline = false; watchDay(true); changed('ui'); });
  setInterval(slowTick, 30e3);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('input', (e) => { if (e.target?.dataset) e.target.dataset.dirty = '1'; }, true);
  changed('auth');
}

// ---------- watching games, Free 5, duels ----------

let watchedDay = null;
function watchDay(force = false) {
  if (S.auth !== 'in' || !S.me) return;
  const now = Date.now();
  const z = tz();
  const key = `${localDateKey(now, z)}|${localDateKey(now, ET)}`;
  if (!force && key === watchedDay) return;
  watchedDay = key;
  // A little before today (late games still going) to a little after (Free 5 runs on New York's day).
  db().watchGames(startOfLocalDay(now, z) - 22 * HOUR, nextLocalMidnight(now, z) + 12 * HOUR);
  db().watchFree5(localDateKey(now, ET));
}

const collecting = new Set();
function collectDuels() {
  if (S.auth !== 'in') return;
  for (const d of S.duels) {
    const mine = d.by?.uid === S.uid || d.to?.uid === S.uid;
    if (!mine || d.paid?.[S.uid] || collecting.has(d.id)) continue;
    if (!['done', 'void', 'canceled', 'declined'].includes(d.status)) continue;
    collecting.add(d.id);
    db().collectDuel(d.id).then(() => {
      if (d.status === 'done' && d.winner === S.uid) toast(`You won the 1v1 · +${T(d.stake * 2)}`);
      else if (d.status === 'void') toast('You two tapped different winners, so both stakes came back.');
    }).catch((e) => { console.warn(e); collecting.delete(d.id); });
  }
}

// ---------- the "while you were away" note and first-run welcome ----------

let awayDone = false;
function maybeAway() {
  if (awayDone || S.auth !== 'in' || !S.me?.wallet) return;
  awayDone = true;
  const now = Date.now();
  const since = S.prevSeen;
  if (!since || now - since < 2 * HOUR) return;
  setTimeout(() => {
    const earned = steady(since, now, tz()).earned;
    const settled = S.bets.filter((b) => b.status !== 'open' && (b.settledAt || 0) > since);
    S.ui.away = { earned, settled: settled.length, won: settled.filter((b) => b.status === 'won').length };
    changed('ui');
  }, 1500);
}

function maybeWelcome() {
  if (S.auth !== 'in' || !S.me?.wallet) return;
  let seen = true;
  try { seen = !!localStorage.getItem(WELCOME_KEY); } catch { /* private mode */ }
  if (seen || S.ui.sheet) return;
  S.ui.sheet = 'welcome';
}

function welcomeView() {
  const close = () => {
    try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* ignore */ }
    S.ui.sheet = null; changed('sheet');
  };
  const rows = [
    ['Your pay is in T', `${PAY_WEEKDAY} T an hour on weekdays and ${PAY_WEEKEND} T on weekends, even while the app is closed.`],
    [`1 T is ${String(T_MINUTES).replace('.5', '½')} minutes`, `So ${PAY_WEEKDAY} T is an hour of work, and a 60 T bet is ${hours(60)}.`],
    ['Saving grows', 'Whatever you keep earns 5% a week.'],
    ['You can borrow', `Down to −1,800 T. Below zero it grows 3% a day until your pay clears it.`],
    ['Today\'s games', 'Every game is open until it starts. Plinko and 1v1s with Ram are under Play.'],
  ];
  return h('div',
    h('div.grab'),
    h('h3', 'Welcome to Hourbook'),
    rows.map(([k, v]) => h('div', { style: { padding: '8px 0', borderTop: '1px solid var(--line)' } }, h('b', k), h('div.muted', { style: { fontSize: '14px' } }, v))),
    h('div.muted', { style: { fontSize: '14px', margin: '10px 0 14px' } }, `You start with ${T(360)}. That's ${hours(360)} of pay.`),
    h('button.btn', { onclick: close }, 'Let\'s go'));
}

// ---------- a bet settling while the app is open ----------

const lastStatus = new Map();
function cheerWins() {
  const first = !lastStatus.size;
  for (const b of S.bets) {
    const was = lastStatus.get(b.id);
    lastStatus.set(b.id, b.status);
    if (first || was !== 'open' || b.status === 'open') continue;
    const title = b.title || 'Your bet';
    if (b.status === 'won') {
      sfx.win();
      buzz(HAPTIC.win);
      toast(b.dec >= 3 ? `Called that one early. ${title} paid ${T(b.payout)}.` : `Clean call. ${title} paid ${T(b.payout)}.`, null, 4200, 'win');
    } else if (b.status === 'lost') {
      // Quiet and plain: no sound, no buzz, no shake.
      const settled = S.bets.filter((x) => x.status !== 'open').sort((x, y) => (y.settledAt || 0) - (x.settledAt || 0));
      let cold = 0;
      for (const x of settled) { if (x.status !== 'lost') break; cold += 1; }
      toast(cold >= 3 ? 'Cold night on the board. Your pay keeps coming in.' : `${title} didn't land. Shake it off.`, null, 3600, 'calm');
    } else {
      toast(`Call it even. Your ${T(b.payout)} is back.`, null, 3600, 'calm');
    }
  }
}

// ---------- the other player's day graph ----------

let sharedAt = 0;
function sharePeer() {
  const put = db()?.sharePeer;
  if (!put || !S.me?.wallet || !S.ledger.length) return;
  const now = Date.now();
  if (now - sharedAt < 2 * 60e3) return;
  sharedAt = now;
  const retry = (e) => { console.warn(e); sharedAt = now - 60e3; };
  try { Promise.resolve(put(peerPayload(S.me, S.ledger, now))).catch(retry); } catch (e) { retry(e); }
}

// ---------- gentle half-hour check-in ----------

const CHECK_EVERY = 30 * 60e3;
let hiddenAt = 0;
let shownAtHide = null;
function onVisibility() {
  if (S.auth !== 'in') return;
  if (document.hidden) {
    hiddenAt = Date.now();
    shownAtHide = liveWallet()?.b ?? null;
    db().touch?.().catch(() => {});
    return;
  }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  if (away > 10 * 60e3) { S.ui.lastCheck = Date.now(); watchDay(); }
  // Payday: the balance counts up through what was earned while the app was closed.
  if (away > 20 * 60e3 && shownAtHide != null) rollUp(shownAtHide);
  if (away > 2 * HOUR) {
    const since = hiddenAt, now = Date.now();
    const settled = S.bets.filter((b) => b.status !== 'open' && (b.settledAt || 0) > since);
    S.ui.away = { earned: steady(since, now, tz()).earned, settled: settled.length, won: settled.filter((b) => b.status === 'won').length };
    changed('ui');
  }
}

let rolling = 0;
function rollUp(from) {
  const el = document.getElementById('hb-bal');
  if (!el || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  const t0 = performance.now(), ms = 900;
  rolling = t0 + ms;
  const step = (t) => {
    const to = liveWallet()?.b ?? from;
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    const node = document.querySelector('#hb-bal .n');
    if (node) { node.textContent = tNum(from + (to - from) * e); node.dataset.v = node.textContent; shownBal = node.textContent; }
    if (k < 1) requestAnimationFrame(step); else rolling = 0;
  };
  requestAnimationFrame(step);
}

function checkIn(now) {
  if (document.hidden || S.auth !== 'in' || !S.me?.wallet) return;
  if (now - S.ui.lastCheck < CHECK_EVERY) return;
  S.ui.lastCheck = now;
  const w = liveWallet();
  const st = steady(S.me.createdAt, now, tz());
  toast(`Half an hour in. You're at ${T(w.b)}, Steady You is at ${T(st.b)}.`, { label: 'OK', run: () => {} }, 9000);
}

// ---------- ticks ----------

let shownBal = null;

/** The balance in the top bar and on the time card, rolled digit by digit. */
function syncBal(w) {
  if (!w) return;
  const text = tNum(w.b);
  const top = document.querySelector('#hb-bal .n');
  if (top && !rolling) {
    roll(top, text);
    top.closest('.bal')?.classList.toggle('neg', w.b < 0);
    shownBal = text;
  }
  const hero = document.querySelector('#hero-bal .n');
  if (hero) { roll(hero, text); hero.parentElement.classList.toggle('neg', w.b < 0); }
}

function tick() {
  if (S.auth !== 'in' || !S.me?.wallet) return;
  const now = Date.now();
  const w = liveWallet();
  syncBal(w);
  const rate = document.getElementById('hb-rate');
  if (rate) rate.textContent = `Earning ${payRate(now, tz())} T an hour`;
  payTick(S.me, w, now);
  heartTick(now);
  checkIn(now);
}

function slowTick() {
  watchDay();
  const el = document.activeElement;
  if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return; // don't disturb typing
  changed('clock');
}

// ---------- rendering ----------

function wordmark() {
  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, h('h1', 'HOUR', h('b', 'BOOK')), h('div.rule'));
}

function bootScreen() {
  return h('div.boot', h('h1', 'HOURBOOK'), h('div.base', h('i')), h('p', 'Setting the board.'));
}

function gate() {
  const a = S.auth;
  const brand = wordmark();
  if (a === 'loading' || a === 'checking') return bootScreen();
  if (a === 'denied') {
    return h('div.gate', brand,
      h('p', `${S.email || 'This account'} isn't on the list yet.`),
      h('p', 'Ask Ram to add this Google account, then sign in again.'),
      h('button.btn.ghost', { onclick: () => db().signOut() }, 'Use another account'));
  }
  if (a === 'error') {
    return h('div.gate', brand,
      h('p', 'Something went wrong while signing in.'),
      S.error ? h('p.dim', { style: { fontSize: '13px' } }, S.error) : null,
      h('button.btn', { onclick: () => location.reload() }, 'Try again'));
  }
  return h('div.gate', brand,
    h('p.tagl', 'Your time. On the board.'),
    h('p', 'Your pay comes in T, earned by the hour. Every game on today\'s board is fair game.'),
    h('button.btn', {
      onclick: (e) => {
        e.currentTarget.disabled = true;
        db().signIn().catch((err) => {
          console.warn(err);
          toast(err?.code === 'auth/unauthorized-domain' ? 'Sign-in isn\'t allowed on this web address yet.' : 'Sign-in didn\'t finish. Try again.');
          changed('auth');
        });
      },
    }, 'Sign in with Google'));
}

/** The line under the screen's name. */
function subline(now) {
  switch (S.ui.tab) {
    case 'wallet': return h('span', { id: 'hb-rate' }, `Earning ${payRate(now, tz())} T an hour`);
    case 'bets': {
      const n = S.bets.filter((b) => b.status === 'open').length;
      return h('span', n ? `${n} ticket${n === 1 ? '' : 's'} out` : 'No tickets out');
    }
    case 'play': return h('span', 'Plinko and 1v1s');
    case 'kept': return h('span', 'Off the board, all yours');
    default: {
      const hr = localParts(now, tz()).h;
      const games = todaysGames(now).filter((g) => g.status !== 'final');
      if (S.ui.gamesIn && !games.length) return h('span', 'Quiet night.');
      if (hr >= 17 && games.some((g) => g.sport === 'ufc' || g.sport === 'boxing')) return h('span', 'Fight night.');
      return h('span', hr < 12 ? 'Early board.' : hr < 17 ? 'Afternoon board.' : hr < 21 ? 'Prime time.' : 'Late slate.');
    }
  }
}

function header() {
  const w = liveWallet();
  const now = Date.now();
  // Start from what was on screen, so the next tick rolls the digits that changed.
  const shown = shownBal ?? (w ? tNum(w.b) : '…');
  const n = h('span.n', shown);
  n.dataset.v = shown;
  return h('header.top',
    h('div.ttl',
      h('h1.scr', TITLES[S.ui.tab] || 'Today'),
      h('div.subl', subline(now), S.demo ? h('span.demo', 'DEMO') : null)),
    h('button.replay', { 'aria-label': 'Replay your daily pulse', onclick: () => { S.ui.intro = true; changed('intro'); } }, icon('pulse')),
    h('button.bal', { class: w && w.b < 0 ? 'neg' : '', 'aria-label': 'Balance, open Wallet', onclick: () => go('wallet') },
      h('span.v.num', { id: 'hb-bal' }, n, h('span.u', 'T'))));
}

function nav() {
  const open = S.bets.filter((b) => b.status === 'open').length;
  const duelsWaiting = S.duels.filter((d) => d.status === 'open' && d.by?.uid !== S.uid).length;
  return h('nav.bot', TABS.map(([k, label]) => h(`button${S.ui.tab === k ? '.on' : ''}`, { onclick: () => go(k) },
    icon(k),
    k === 'bets' && open ? h('span.badge', String(open)) : null,
    k === 'play' && duelsWaiting ? h('span.badge', String(duelsWaiting)) : null,
    h('span', label))));
}

function go(tab) {
  if (S.ui.tab === tab) { scrollTo({ top: 0, behavior: 'smooth' }); return; }
  S.ui.tab = tab;
  changed('ui');
  requestAnimationFrame(() => scrollTo({ top: 0 }));
}

function mainView() {
  switch (S.ui.tab) {
    case 'play': return playView();
    case 'bets': return betsView();
    case 'wallet': return walletView();
    case 'kept': return keptView();
    default: return todayView();
  }
}

function sheetView(entering = false) {
  const kind = S.ui.sheet;
  if (!kind) return [];
  if (kind === 'slip' && !S.ui.slip.length) { S.ui.sheet = null; return []; }
  if (kind === 'stamped' && !S.ui.stamped) { S.ui.sheet = null; return []; }
  const close = () => {
    if (kind === 'welcome') { try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* ignore */ } }
    S.ui.sheet = null; S.ui.stamped = null; changed('sheet');
  };
  const enter = entering ? 'enter' : '';
  const body = kind === 'welcome' ? welcomeView() : kind === 'stamped' ? stampedView() : slipView();
  return [h('div.scrim', { class: enter, onclick: close }), h('div.sheet', { class: enter }, body)];
}

function toastsView() {
  return getToasts().map((t) => h('div.toast', { class: t.kind || '' }, t.kind === 'win' ? inkCheck(!t.drawn && (t.drawn = true)) : null, h('span', t.text),
    t.action ? h('button', { onclick: () => { dropToast(t); t.action.run?.(); } }, t.action.label) : null));
}

/** Remember what the person is typing so a re-render doesn't eat it. */
function snapshotInputs() {
  const out = { focus: null, keep: new Map() };
  const a = document.activeElement;
  if (a && a.id && /INPUT|TEXTAREA/.test(a.tagName)) {
    let sel = null;
    try { sel = [a.selectionStart, a.selectionEnd]; } catch { /* number inputs */ }
    out.focus = { id: a.id, value: a.value, sel };
  }
  for (const el of document.querySelectorAll('input[id][data-dirty]')) out.keep.set(el.id, el.value);
  return out;
}

function restoreInputs(snap) {
  for (const [id, v] of snap.keep) {
    const el = document.getElementById(id);
    if (el && !el.dataset.dirty && el.dataset.keep != null) { el.value = v; el.dataset.dirty = '1'; }
  }
  const f = snap.focus;
  if (!f) return;
  const el = document.getElementById(f.id);
  if (!el) return;
  if (el !== document.activeElement) {
    if (el.value !== f.value) { el.value = f.value; el.dispatchEvent(new Event('input', { bubbles: true })); }
    el.focus({ preventScroll: true });
    if (f.sel && f.sel[0] != null) { try { el.setSelectionRange(f.sel[0], f.sel[1]); } catch { /* ignore */ } }
  }
}

function render(keys) {
  if (keys.has('games')) S.ui.gamesIn = true;
  if (S.auth !== 'in') {
    shell = null;
    mount(root, gate(), h('div.toasts', toastsView()));
    return;
  }
  if (!S.me?.wallet) { shell = null; mount(root, bootScreen()); return; }

  watchDay();
  maybeAway();
  maybeWelcome();
  if (maybeIntro()) keys.add('intro');
  if (keys.has('duels') || keys.has('auth')) collectDuels();
  if (keys.has('bets')) cheerWins();
  if (keys.has('ledger') || keys.has('me')) sharePeer();

  if (!shell) {
    shell = { top: h('div'), main: h('main'), slip: h('div'), nav: h('div'), sheet: h('div'), toasts: h('div.toasts'), intro: h('div') };
    mount(root, shell.top, shell.main, shell.slip, shell.nav, shell.sheet, shell.intro, shell.toasts);
    keys = new Set(['all']);
  }
  if (keys.has('all') || keys.has('intro')) mount(shell.intro, S.ui.intro ? introView() : null);
  const only = (...k) => [...keys].every((x) => k.includes(x));
  const snap = snapshotInputs();

  if (only('toast')) { mount(shell.toasts, toastsView()); return; }
  if (only('intro')) return;
  if (!only('sheet', 'toast', 'tips', 'intro')) {
    mount(shell.top, header());
    syncBal(liveWallet());
    mount(shell.main, mainView());
    mount(shell.nav, nav());
    syncNav(shell.nav, shell.main);
  } else if (keys.has('tips')) {
    mount(shell.main, mainView());
  }
  mount(shell.slip, slipBar());
  // The slip redraws only for its own changes, so typing a stake is never interrupted.
  if (keys.has('all') || keys.has('sheet') || keys.has('slip') || keys.has('tips') || S.ui.sheet !== shell.sheetKind) {
    // Slides up only when a sheet opens over nothing (the slip turning into its stamp doesn't).
    const entering = !!S.ui.sheet && !shell.sheetKind;
    mount(shell.sheet, sheetView(entering));
    sheetDrag(shell.sheet);
    shell.sheetKind = S.ui.sheet;
  }
  mount(shell.toasts, toastsView());
  document.body.classList.toggle('locked', !!S.ui.sheet || !!S.ui.intro);
  restoreInputs(snap);
}

boot().catch((e) => {
  console.error(e);
  mount(root, h('div.gate', wordmark(), h('p', 'The app couldn\'t start. Reload to try again.'), h('p.dim', String(e.message || e))));
});
