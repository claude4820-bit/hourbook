// Hourbook app shell: sign-in gate, header, tabs, bet slip sheet, toasts.
import config from './config.js';
import { h, mount, icon } from './ui/dom.js';
import { S, setStore, db, onRender, changed, tz, liveWallet, toast, getToasts, dropToast, balanceTick, playsOpen } from './ui/state.js';
import { todayView } from './ui/today.js';
import { slipView, slipBar } from './ui/slip.js';
import { betsView } from './ui/bets.js';
import { playView } from './ui/play.js';
import { walletView, payTick } from './ui/wallet.js';
import { keptView } from './ui/kept.js';
import { introView, maybeIntro } from './ui/intro.js';
import { orbs, confetti, flash } from './ui/fx.js';
import { peerPayload } from './ui/days.js';
import { syncNav, sheetDrag } from './ui/motion.js';
import { startUpdates } from './ui/update.js';
import { startPicks } from './data/picks.js';
import { signInPlace, signInError } from './ui/signin.js';
import { casinoBusy, refreshPot } from './ui/casino.js';
import { onPlay as winsOnPlay } from './ui/wins.js';
import { onPlay as lobbyOnPlay } from './ui/lobby.js';
import { ambient, startVfx, payFlight, markWin, forgetWin, stampTicket, faceOff } from './ui/vfx.js';
import { payRate, steady, START_BALANCE } from './core/wallet.js';
import { startOfLocalDay, nextLocalMidnight, localDateKey, HOUR } from './core/time.js';
import { T, T1, hours } from './ui/format.js';

const ET = 'America/New_York';
const TABS = [['today', 'Today'], ['play', 'Play'], ['bets', 'My Bets'], ['wallet', 'Wallet'], ['kept', 'Kept it']];
const WELCOME_KEY = 'hourbook-welcome-v1';
const root = document.getElementById('app');

let shell = null;

// ---------- boot ----------

async function boot() {
  let store;
  // ?demo opens the local demo (made-up games, nothing saved online), even on the real site.
  const demo = /[?&]demo\b/.test(globalThis.location?.search || '');
  document.body.prepend(orbs());
  const motes = ambient();
  if (motes) document.body.prepend(motes);
  startVfx();
  if (config?.firebase?.apiKey && !demo) {
    const { createFirebaseStore } = await import('./data/firebase.js');
    store = createFirebaseStore(config.firebase);
  } else {
    const { createDemoStore } = await import('./data/demo.js');
    store = createDemoStore();
    S.demo = true;
  }
  setStore(store);
  onRender(render);
  store.start(S, changed);
  setInterval(tick, 1000);
  setInterval(slowTick, 30e3);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('input', (e) => { if (e.target?.dataset) e.target.dataset.dirty = '1'; }, true);
  holdPresses();
  startUpdates({ isBusy });
  // Real games only: the demo's made-up games have no calls to match.
  if (!S.demo) startPicks(S, changed);
  changed('auth');
}

// A finger on a button holds back redraws of the page (see render), so the button it pressed is
// still the one under it when the tap lands. The click lets go before its own handler runs, and
// whatever waited is drawn in the same frame as the tap's own change.
let pressing = false, missed = false, pressT = 0;
function letGo() {
  clearTimeout(pressT);
  pressing = false;
  if (missed) { missed = false; changed('clock'); }
}
function holdPresses() {
  document.addEventListener('pointerdown', (e) => {
    if (!e.target?.closest?.('button, a, [role=button]')) return;
    pressing = true;
    clearTimeout(pressT);
    pressT = setTimeout(letGo, 4000); // a lost pointerup never freezes the page
  }, true);
  const up = () => { if (!pressing) return; clearTimeout(pressT); pressT = setTimeout(letGo, 200); };
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener('click', () => { if (pressing) letGo(); }, true);
}

/** Something the player is in the middle of, which a reload would throw away or interrupt. */
function isBusy() {
  const a = document.activeElement;
  const typing = !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  return !!(S.ui.sheet || S.ui.slip.length || S.hidden || playsOpen() || S.ui.intro || typing || casinoBusy());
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
      if (d.status === 'done' && d.winner === S.uid) { markWin(); toast(`You won the 1v1 · +${T(d.stake * 2)}`); }
      else if (d.status === 'void') toast('You two tapped different winners, so both stakes came back.');
    }).catch((e) => { console.warn(e); collecting.delete(d.id); });
  }
}

// A 1v1 of mine just went live (the other player accepted): a short face-off before you play.
const duelWas = new Map();
function duelIntro() {
  const first = !duelWas.size;
  for (const d of S.duels) {
    const was = duelWas.get(d.id);
    duelWas.set(d.id, d.status);
    const mine = d.by?.uid === S.uid || d.to?.uid === S.uid;
    if (first || !mine || was !== 'open' || d.status !== 'live') continue;
    const them = d.by?.uid === S.uid ? (d.to?.name || S.friend?.name || 'Ram') : (d.by?.name || 'Ram');
    faceOff({ them, title: d.kind === 'prop' ? d.label : 'Clash Royale 1v1', line: `${T(d.stake)} each · ${T(d.stake * 2)} pot` });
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
  setTimeout(function show() {
    if (pressing) { setTimeout(show, 300); return; } // don't slide the page under a finger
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
    ['Your pay is in T', '8 T an hour on weekdays and 16 T on weekends, even while the app is closed.'],
    ['1 T is 7½ minutes', 'So 8 T is an hour of work, and a 60 T bet is 7½ hours.'],
    ['Saving grows', 'Whatever you keep earns 5% a week.'],
    ['You can borrow', `Down to −1,800 T. Below zero it grows 3% a day until your pay clears it.`],
    ['Today\'s games', 'Every game is open until it starts. Plinko and 1v1s with Ram are under Play.'],
  ];
  return h('div',
    h('div.grab'),
    h('h3', 'Welcome to Hourbook'),
    rows.map(([k, v]) => h('div', { style: { padding: '8px 0', borderTop: '1px solid var(--line)' } }, h('b', k), h('div.muted', { style: { fontSize: '14px' } }, v))),
    h('div.muted', { style: { fontSize: '14px', margin: '10px 0 14px' } }, `You start with ${T(START_BALANCE)}. That's ${hours(START_BALANCE)} of pay.`),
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
      markWin();
      confetti();
      stampTicket({ kind: 'won', title, line: `Paid ${T(b.payout)}` });
      toast(`Winner. ${title} paid ${T(b.payout)}.`, null, 4200, 'win');
    } else if (b.status === 'lost') {
      // Quiet and plain: no sound, no shake, no red.
      toast(`${title} didn't land this time.`, null, 3600, 'calm');
    } else {
      toast(`${title}: your ${T(b.payout)} came back.`, null, 3600, 'calm');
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
let painted = null; // the number the header balance last showed
function rollUp(from, ms = 900) {
  const el = document.getElementById('hb-bal');
  if (!el || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) { rolling = 0; return; }
  const t0 = performance.now();
  rolling = t0 + ms;
  const step = (t) => {
    const to = liveWallet()?.b ?? from;
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    const node = document.getElementById('hb-bal');
    if (node) node.textContent = T1(from + (to - from) * e);
    painted = from + (to - from) * e;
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

let shownB = null;
let tableB = null; // the number the game tables were last handed

/** Money from a win the player just had flies into the balance, which then pops and counts up
 *  from the number already on screen. Looks only: the count ends at whatever the wallet says. */
function noticeGain(settled = false) {
  const w = liveWallet();
  if (!w || painted == null || rolling) return;
  // Nothing new on screen to add (a blackjack hand pays as it's played): that win gets no flight later.
  if (w.b - painted <= 1.5) { if (settled) forgetWin(); return; }
  const from = painted;
  // The number on screen holds still until the light arrives.
  rolling = performance.now() + 3000;
  if (payFlight(w.b - from, () => { flash(document.querySelector('.top .bal'), 'up'); rollUp(from, 650); })) shownB = w.b;
  else rolling = 0;
}

/** What the header shows: the wallet, or the number mid-count while it rolls. */
function balText(w) {
  const on = rolling && document.getElementById('hb-bal')?.textContent;
  if (on) return on;
  if (!w) return '…';
  painted = w.b;
  return T1(w.b);
}

function tick() {
  if (S.auth !== 'in' || !S.me?.wallet) return;
  const now = Date.now();
  const w = liveWallet();
  // A count that never got going lets the balance show again.
  if (rolling && performance.now() > rolling + 500) rolling = 0;
  noticeGain(true);
  const bal = document.getElementById('hb-bal');
  if (bal && !rolling) {
    bal.textContent = T1(w.b);
    painted = w.b;
    // The open game table shows the same number, not the one from the last redraw.
    const tenths = Math.round(w.b * 10) / 10;
    if (tenths !== tableB) { tableB = tenths; balanceTick(tenths); }
    bal.parentElement.classList.toggle('neg', w.b < 0);
    // A bet, a drop or a payout moves the balance by more than pay does in a second.
    if (shownB != null && Math.abs(w.b - shownB) > 1.5) flash(bal.parentElement, w.b > shownB ? 'up' : 'down');
  }
  shownB = w.b;
  const rate = document.getElementById('hb-rate');
  if (rate) rate.textContent = `+${payRate(now, tz())} T/HR`;
  const hero = document.getElementById('hero-bal');
  if (hero) hero.textContent = T1(w.b);
  payTick(S.me, w, now);
  checkIn(now);
}

function slowTick() {
  watchDay();
  const el = document.activeElement;
  if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return; // don't disturb typing
  changed('clock');
}

// ---------- rendering ----------

function gate() {
  const a = S.auth;
  const brand = h('div.boot-brand', h('span.mark', icon('mark')), h('h1', 'HOUR', h('span', 'BOOK')));
  if (a === 'loading' || a === 'checking') return h('div.gate.boot', brand, h('div.boot-bar', h('i')), h('p', 'Loading…'));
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
  const place = signInPlace(navigator.userAgent, navigator.standalone === true);
  const link = location.origin + location.pathname;
  return h('div.gate', brand,
    h('p', 'Bet the clock. Your pay comes in T, earned by the hour, and every game on today\'s board is fair game.'),
    place ? h('p.dim', { style: { fontSize: '14px' } },
      place === 'home'
        ? 'Google sign-in can\'t open from a home-screen icon. Open this link in Safari and sign in there:'
        : 'Google sign-in can\'t open inside another app. Open this link in Safari or Chrome and sign in there:',
      h('br'), h('b', link)) : null,
    place ? h('button.btn.ghost', {
      onclick: () => navigator.clipboard?.writeText(link).then(() => toast('Link copied. Paste it into Safari or Chrome.'), () => toast(link)),
    }, 'Copy link') : null,
    h('button.btn', {
      onclick: (e) => {
        e.currentTarget.disabled = true;
        db().signIn().catch((err) => {
          console.warn(err);
          toast(signInError(err?.code));
        }).finally(() => changed('auth'));
      },
    }, 'Sign in with Google'));
}

function header() {
  const w = liveWallet();
  const now = Date.now();
  return h('header.top',
    h('div.brand',
      h('span.mark', icon('mark')),
      h('div', h('div.wordmark', 'HOUR', h('b', 'BOOK')),
        h('div.rate', h('span.pulse'), h('span', { id: 'hb-rate' }, `+${payRate(now, tz())} T/HR`), S.demo ? h('span.demo', 'DEMO') : null))),
    h('div.sp'),
    h('button.replay', { 'aria-label': 'Replay your daily pulse', onclick: () => { S.ui.intro = true; changed('intro'); } }, icon('pulse')),
    h('button.bal', { class: w && w.b < 0 ? 'neg' : '', onclick: () => go('wallet') },
      h('span.v.num', { id: 'hb-bal' }, balText(w))));
}

function navCounts() {
  return {
    open: S.bets.filter((b) => b.status === 'open').length,
    duelsWaiting: S.duels.filter((d) => d.status === 'open' && d.by?.uid !== S.uid).length,
  };
}
const navState = () => { const { open, duelsWaiting } = navCounts(); return `${S.ui.tab}|${open}|${duelsWaiting}`; };

function nav() {
  const { open, duelsWaiting } = navCounts();
  return h('nav.bot', TABS.map(([k, label]) => h(`button${S.ui.tab === k ? '.on' : ''}`, { 'data-tab': k, onclick: () => go(k) },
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
  const close = () => {
    if (kind === 'welcome') { try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* ignore */ } }
    S.ui.sheet = null; changed('sheet');
  };
  const enter = entering ? 'enter' : '';
  return [h('div.scrim', { class: enter, onclick: close }), h('div.sheet', { class: enter }, kind === 'welcome' ? welcomeView() : slipView())];
}

function toastsView() {
  return getToasts().map((t) => h('div.toast', { class: t.kind || '' }, h('span', t.text),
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
  if (S.auth !== 'in') {
    shell = null;
    mount(root, gate(), h('div.toasts', toastsView()));
    return;
  }
  if (!S.me?.wallet) {
    shell = null;
    mount(root, h('div.gate.boot', h('div.boot-brand', h('span.mark', icon('mark')), h('h1', 'HOUR', h('span', 'BOOK'))), h('div.boot-bar', h('i')), h('p', 'Loading your wallet…')));
    return;
  }

  watchDay();
  maybeAway();
  maybeWelcome();
  if (maybeIntro()) keys.add('intro');
  if (keys.has('duels') || keys.has('auth')) { collectDuels(); duelIntro(); }
  if (keys.has('bets')) cheerWins();
  if (keys.has('ledger') || keys.has('me')) sharePeer();

  if (!shell) {
    shell = { top: h('div.topwrap'), main: h('main'), slip: h('div'), nav: h('div'), sheet: h('div'), toasts: h('div.toasts'), intro: h('div') };
    mount(root, shell.top, shell.main, shell.slip, shell.nav, shell.sheet, shell.intro, shell.toasts);
    keys = new Set(['all']);
  }
  if (keys.has('all') || keys.has('intro')) mount(shell.intro, S.ui.intro ? introView() : null);
  const only = (...k) => [...keys].every((x) => k.includes(x));
  const snap = snapshotInputs();

  if (only('toast')) { mount(shell.toasts, toastsView()); return; }
  if (only('intro')) return;
  // Play shows nothing from game scores, the clock or the AI calls, so those leave it alone and a tap is never lost to a redraw.
  // The shared jackpot is updated in place for the same reason.
  const quiet = !keys.has('all') && only('games', 'clock', 'jackpot', 'picks');
  const atTable = S.ui.tab === 'play' && quiet;
  // While a finger is on a button, nothing redraws the page under it (a score, a settled bet, the other player),
  // so the button is still there when the tap lands. The tap itself lets go first, so its own change shows at once.
  const held = pressing && !keys.has('all');
  if (held) missed = true;
  if (keys.has('jackpot')) refreshPot();
  if (!only('sheet', 'toast', 'tips', 'intro')) {
    noticeGain();
    if (!held) mount(shell.top, header());
    if (!atTable && !held) { mount(shell.main, mainView()); missed = false; }
    // The dock is redrawn only when it changes, so a live score can't swallow a tap on a tab.
    const navKey = navState();
    if (navKey !== shell.navKey) { shell.navKey = navKey; mount(shell.nav, nav()); syncNav(shell.nav, shell.main); }
    winsOnPlay(S.ui.tab === 'play');
    lobbyOnPlay(S.ui.tab === 'play');
  } else if (keys.has('tips')) {
    mount(shell.main, mainView());
  }
  mount(shell.slip, slipBar());
  // The slip redraws only for its own changes, so typing a stake is never interrupted.
  if (keys.has('all') || keys.has('sheet') || keys.has('slip') || keys.has('tips') || S.ui.sheet !== shell.sheetKind) {
    const entering = !!S.ui.sheet && S.ui.sheet !== shell.sheetKind;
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
  mount(root, h('div.gate', h('h1', 'HOURBOOK'), h('p', 'The app couldn\'t start. Reload to try again.'), h('p.dim', String(e.message || e))));
});
