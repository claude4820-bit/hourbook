// The opening "daily pulse": once a day, a race of your balance against the other
// player's over the last few days, the balance counting up to now, and tonight's
// Game of the Day. The pulse button in the header plays it again.
import { h } from './dom.js';
import { S, changed, tz, liveWallet } from './state.js';
import { summary, mySource, peerSource, DAYS } from './days.js';
import { bestGame, todaysGames } from './today.js';
import { logo } from './logos.js';
import { steady } from '../core/wallet.js';
import { startOfLocalDay, localDateKey, localParts } from '../core/time.js';
import { T, T1, signedT, clock } from './format.js';
import { race, countUp, flash, reduced } from './fx.js';

const KEY = 'hourbook-pulse-day';
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let shownThisVisit = false;

/** Open the pulse on the first visit of the day, once the balance history is in. */
export function maybeIntro() {
  if (shownThisVisit || S.ui.intro || S.auth !== 'in' || !S.me?.wallet || !S.ledger.length) return false;
  shownThisVisit = true;
  const today = localDateKey(Date.now(), tz());
  let last = null;
  try { last = localStorage.getItem(KEY); localStorage.setItem(KEY, today); } catch { /* private mode */ }
  if (last === today) return false;
  S.ui.intro = true;
  return true;
}

/** A summary's day columns as [x 0..1, balance] points, thinned to about `max`. */
function points(sum, max = 140) {
  const n = sum.cols.length;
  const pts = sum.cols.flatMap((c, i) => c.line.map((p) => [(i + (p.t - c.start) / c.len) / n, p.b]));
  const step = Math.max(1, Math.ceil(pts.length / max));
  return pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
}

const fmtNet = (x) => (x == null ? '–' : signedT(x));

/** The five days added up, or null with nothing to add. */
function total(sum) {
  const nets = (sum?.cols || []).map((c) => c.net).filter((x) => x != null);
  return nets.length ? nets.reduce((a, b) => a + b, 0) : null;
}

/** One calm line under the race once it finishes (Gemini's idea): who's ahead over the five days. */
function pace(mine, them, peerName) {
  const a = total(mine), b = total(them);
  let text, color;
  if (a != null && b != null) {
    const d = Math.round(a - b);
    if (d > 5) { text = `5-day pace: you're ahead of ${peerName} by ${T(d)}`; color = 'var(--volt)'; }
    else if (d < -5) { text = `5-day pace: ${peerName} is ahead by ${T(-d)}`; color = 'var(--cyan)'; }
    else { text = `5-day pace: dead even with ${peerName}`; color = 'var(--tx2)'; }
  } else if (a != null) {
    text = `Your 5 days: ${signedT(a)}`; color = a >= 0 ? 'var(--volt)' : 'var(--tx2)';
  } else return null;
  const pill = h('div.pace', h('i', { style: { background: color, boxShadow: `0 0 8px ${color}` } }), h('span', text));
  if (reduced()) pill.classList.add('show');
  else setTimeout(() => pill.classList.add('show'), 1650);
  return pill;
}

export function introView() {
  const now = Date.now();
  const z = tz();
  const me = S.me;
  const w = liveWallet();
  const mine = summary(mySource(), now, DAYS, w?.b ?? null);
  const ps = peerSource();
  const them = ps ? summary(ps, now) : null;
  const peerName = ps?.name || (S.role === 'host' ? 'Your friend' : 'Ram');
  const p = localParts(now, z);
  const hello = p.h < 12 ? 'Good morning' : p.h < 17 ? 'Good afternoon' : 'Good evening';
  const myPts = mine ? points(mine) : [];
  const fromB = myPts.length ? myPts[0][1] : 0;
  const nowB = w?.b ?? 0;
  const paid = steady(Math.max(startOfLocalDay(now, z), me.createdAt || 0), now, z).earned;
  const best = bestGame(todaysGames(now), now);
  const open = S.bets.filter((b) => b.status === 'open').length;

  const count = h('div.count', { class: nowB < 0 ? 'neg' : '' }, T1(reduced() ? nowB : fromB));
  const canvas = h('canvas');
  const node = h('div.intro', { role: 'dialog', 'aria-label': 'Your daily pulse' },
    h('div.inner',
      h('div.date', `${WD[p.wd]} · ${MO[p.m - 1]} ${p.d}`),
      h('h2', `${hello}, ${me.name || 'you'}.`, h('br'), h('span.muted', { style: { fontWeight: 600, fontSize: '19px' } }, `Here's your last ${DAYS} days.`)),
      count,
      h('div.sub', mine?.today != null ? h('span', h('b', { class: mine.today >= 0 ? 'pos' : 'neg' }, fmtNet(mine.today)), ' today') : null),
      h('div.race', canvas,
        mine ? h('div.days', { style: { gridTemplateColumns: `repeat(${mine.cols.length}, 1fr)` } }, mine.cols.map((c) => h('span', c.label))) : null,
        h('div.legend', h('span', h('i', { style: { background: 'var(--volt)' } }), 'You'),
          them ? h('span', h('i', { style: { background: 'var(--cyan)' } }), peerName) : h('span.dim', `${peerName} shows up once they open the app`)),
        pace(mine, them, peerName)),
      h('div.tiles',
        h('div.tile', h('div.k', 'Today'), h('div.v', { class: (mine?.today ?? 0) < 0 ? 'neg' : '' }, fmtNet(mine?.today))),
        h('div.tile', h('div.k', 'Pay today'), h('div.v', `+${T(paid)}`)),
        h('div.tile', h('div.k', `${peerName} today`), h('div.v', { style: { color: 'var(--cyan)' } }, them ? fmtNet(them.today) : '–')),
        h('div.tile', h('div.k', 'Open bets'), h('div.v.plain', String(open)))),
      best ? h('div.tonight',
        logo(best.home ? best.away : { ...best.a, color: '#e0253f' }, best.sport, 30),
        h('div.sp', h('div.k', '★ Game of the day'), h('div', { style: { fontWeight: 800, marginTop: '3px' } },
          best.home ? `${best.away.abbr} @ ${best.home.abbr}` : `${best.a.name} vs ${best.b.name}`,
          h('span.dim.num', { style: { fontWeight: 500, fontSize: '12px' } }, best.status === 'pre' && best.start > now ? `  ${clock(best.start, z)}` : '  live'))),
        logo(best.home ? best.home : { ...best.b, color: '#1f6fe0' }, best.sport, 30)) : null,
      h('button.btn', { onclick: close }, 'Let\'s go →')));

  function close() {
    node.classList.add('out');
    setTimeout(() => { S.ui.intro = false; changed('intro'); }, reduced() ? 0 : 320);
  }

  const lines = [];
  if (them) lines.push({ pts: points(them), color: '#00e5ff', dash: [6, 5], fill: false });
  if (myPts.length) lines.push({ pts: myPts, color: '#b8ff2c' });
  requestAnimationFrame(() => {
    race(canvas, lines, { ms: 1600 });
    countUp(count, fromB, nowB, { ms: 1600, fmt: T1, done: () => flash(count, 'land') });
  });
  return node;
}
